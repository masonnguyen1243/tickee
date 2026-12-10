import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  CHECKIN_EVENT_PERMISSIONS,
  ErrorCode,
  EventPermission,
  isEventPermission,
  type Permission,
} from '@tickee/contracts';
import { AppError, PUBLIC_ROUTE_KEY } from '../http/index.js';
import { assignLogContext } from '../logging/index.js';
import {
  ACCESS_RESOLVER,
  EVENT_ACCESS_RESOLVER,
  type AccessResolver,
  type EventAccessResolver,
  type OrganizationEventPermissions,
} from './access-resolver.js';
import type { RequestWithAccess } from './org-scope.js';
import {
  EVENT_ID_PARAM,
  ORG_ID_PARAM,
  REQUIRE_PERMISSION_KEY,
  requiredPermissionsOf,
  type RequiredPermission,
} from './require-permission.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Kiểu request tối thiểu guard cần (`platform` không import kiểu của `identity`). */
type GuardRequest = RequestWithAccess & {
  user?: { id: string } | null;
  params?: Record<string, string | undefined>;
};

const NO_EVENT_PERMISSIONS: OrganizationEventPermissions = new Map();
const ALL_EVENT_PERMISSIONS: readonly EventPermission[] = Object.values(EventPermission);

/**
 * Guard toàn cục số 5 (sau bốn guard của `identity`: `SessionGuard`, `MemberAccountGuard`, `ConsentGuard`, `PlatformAdminGuard`): chỉ chạy ở
 * route `@RequirePermission`. Hai nguồn quyền: cổng `ACCESS_RESOLVER` (ai là Owner của BTC) và `EVENT_ACCESS_RESOLVER`
 * (tập quyền của người không phải Owner ở từng Sự kiện). Chọn nhánh theo nhóm quyền route khai báo và tham số đường dẫn
 * (AD-26):
 * - Quyền cấp Sự kiện, có `:eventId` (`/v1/orgs/:orgId/events/:eventId/…`, `/v1/checkin/events/:eventId/…`): Owner của
 *   BTC sở hữu Sự kiện qua, kể cả khi Sự kiện đã hủy hay đã kết thúc. Người khác theo dòng thành viên của họ ở đúng Sự
 *   kiện này: `revoked` → 403 `EVENT_ACCESS_REVOKED`; `active` mà thiếu mọi quyền route yêu cầu → 403 `FORBIDDEN_ROLE`;
 *   `active` mà chỉ qua được nhờ quyền Soát vé (`checkin.*`) khi Sự kiện đã hủy → 403 `CHECKIN_EVENT_CANCELLED`, đã kết
 *   thúc → 403 `EVENT_ENDED` (AD-14). Story 11.4: ctx chỉ chứa quyền còn hạn; quyền route cần mà người gọi từng có nhưng
 *   đã hết → mã hết hạn của quyền đó (`checkin.*` như trên; quyền khác sau ân hạn → 403 `EVENT_ACCESS_EXPIRED` kèm
 *   `details.permission`). Sự kiện không tồn tại, không thuộc `:orgId`,
 *   `eventId` hay `orgId` sai dạng, hoặc không có dòng nào → 403 `NOT_A_MEMBER`, cùng một câu (không lộ Sự kiện có thật).
 * - Quyền cấp BTC, có `:orgId` (kể cả khi đường dẫn có `:eventId`): chỉ Owner. Người khác: có dòng `active` ở ít nhất
 *   một Sự kiện của BTC → 403 `FORBIDDEN_ROLE`; không thì (kể cả BTC không tồn tại, `orgId` sai dạng) → 403
 *   `NOT_A_MEMBER`.
 * - Quyền cấp Sự kiện, chỉ có `:orgId` (danh sách gộp): Owner qua; người khác qua khi có một trong các quyền đó ở ít
 *   nhất một Sự kiện của BTC (`AccessContext.eventPermissions` mang tập quyền theo Sự kiện, service lọc bằng
 *   `eventScope`; Sự kiện đã hết mọi quyền không có); quyền đó chỉ còn ở dạng đã hết → 403 `EVENT_ACCESS_EXPIRED`; có
 *   dòng `active` mà không Sự kiện nào có quyền đó → 403 `FORBIDDEN_ROLE`; không có dòng nào → 403 `NOT_A_MEMBER`.
 * - Còn lại (không có tham số nào, quyền cấp BTC mà thiếu `:orgId`, mảng quyền trộn hai nhóm): lỗi cấu hình (500).
 * Quyền đọc lại ở mỗi request, không cache. `organizationId` gắn vào mọi log còn lại của request.
 */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(ACCESS_RESOLVER) private readonly owners: AccessResolver,
    @Inject(EVENT_ACCESS_RESOLVER) private readonly events: EventAccessResolver,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const targets = [context.getHandler(), context.getClass()];
    const declared = this.reflector.getAllAndOverride<RequiredPermission | undefined>(REQUIRE_PERMISSION_KEY, targets);
    if (!declared) return true;
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE_KEY, targets)) {
      throw new Error('Route vừa @Public() vừa @RequirePermission(): cấu hình sai');
    }
    const required = requiredPermissionsOf(declared);
    const eventLevel = required.length > 0 && required.every(isEventPermission);
    const organizationLevel = required.length > 0 && !required.some(isEventPermission);
    if (!eventLevel && !organizationLevel) {
      throw new Error('@RequirePermission() rỗng hoặc trộn quyền cấp BTC với quyền cấp Sự kiện: cấu hình sai');
    }

    const req = context.switchToHttp().getRequest<GuardRequest>();
    const userId = req.user?.id;
    if (!userId) throw new AppError(ErrorCode.UNAUTHENTICATED, 'Bạn cần đăng nhập để tiếp tục.');

    const params = req.params ?? {};
    const hasOrganization = ORG_ID_PARAM in params;
    if (eventLevel && EVENT_ID_PARAM in params) {
      await this.eventRoute(req, userId, hasOrganization ? { id: params[ORG_ID_PARAM] } : null, params[EVENT_ID_PARAM], required);
    } else if (hasOrganization) {
      await this.organizationRoute(req, userId, params[ORG_ID_PARAM], required, eventLevel);
    } else {
      throw new Error(`Route @RequirePermission() thiếu tham số :${ORG_ID_PARAM} (hoặc :${EVENT_ID_PARAM} với quyền cấp Sự kiện): cấu hình sai`);
    }
    return true;
  }

  /**
   * Route chỉ xét theo BTC trên đường dẫn: quyền cấp BTC (chỉ Owner), hoặc quyền cấp Sự kiện trên route không có
   * `:eventId` (`aggregate`: người không phải Owner qua khi có quyền đó ở ít nhất một Sự kiện của BTC).
   */
  private async organizationRoute(
    req: GuardRequest,
    userId: string,
    rawOrganizationId: string | undefined,
    required: readonly Permission[],
    aggregate: boolean,
  ): Promise<void> {
    if (!rawOrganizationId || !UUID.test(rawOrganizationId)) throw notAMember();
    const organizationId = rawOrganizationId.toLowerCase();
    if (await this.owners.isOwner(userId, organizationId)) {
      req.accessContext = { userId, organizationId, isOwner: true, eventPermissions: NO_EVENT_PERMISSIONS };
    } else {
      // Story 11.4: chỉ quyền còn hạn; Sự kiện đã hết mọi quyền không có trong `permissions`.
      const access = await this.events.resolveOrganization(userId, organizationId);
      const eventPermissions = access.permissions;
      const allowed =
        aggregate && [...eventPermissions.values()].some((held) => required.some((p) => (held as readonly Permission[]).includes(p)));
      if (!allowed) {
        // Quyền route cần mà người gọi từng có ở một Sự kiện nhưng đã hết → mã hết hạn của quyền đó.
        if (aggregate) {
          const expired = [...access.expired.values()].flat() as readonly Permission[];
          const lapsed = required.filter((p) => expired.includes(p));
          // Quyền Soát vé đã hết chỉ ở Sự kiện đã hủy → `CHECKIN_EVENT_CANCELLED` như route có `:eventId`.
          const checkinEvents = [...access.expired].filter(([, held]) =>
            (held as readonly Permission[]).some((p) => lapsed.includes(p) && isCheckinPermission(p)),
          );
          const cancelled = checkinEvents.length > 0 && checkinEvents.every(([id]) => access.cancelled.has(id));
          if (lapsed.length > 0) throw expiredError(lapsed, { cancelled });
        }
        if (eventPermissions.size === 0 && access.expired.size === 0) throw notAMember();
        throw forbidden(required);
      }
      req.accessContext = {
        userId,
        organizationId,
        isOwner: false,
        eventPermissions,
        eventAccessEndsAt: access.accessEndsAt,
      };
    }
    // Mọi log còn lại của request (kể cả dòng kết thúc request) mang BTC (Story 4.6-a).
    assignLogContext({ organizationId });
  }

  /**
   * Route có `:eventId` khai báo quyền cấp Sự kiện. `organization`: `:orgId` của đường dẫn (`null` ở route
   * `/v1/checkin/events/:eventId/…`); có thì Sự kiện phải thuộc đúng BTC đó.
   */
  private async eventRoute(
    req: GuardRequest,
    userId: string,
    organization: { id: string | undefined } | null,
    rawEventId: string | undefined,
    required: readonly Permission[],
  ): Promise<void> {
    if (organization && (!organization.id || !UUID.test(organization.id))) throw noEventAccess();
    if (!rawEventId || !UUID.test(rawEventId)) throw noEventAccess();
    const eventId = rawEventId.toLowerCase();
    const event = await this.events.resolveEvent(userId, eventId);
    if (!event) throw noEventAccess();
    const { organizationId } = event;
    if (organization && organization.id!.toLowerCase() !== organizationId) throw noEventAccess();

    if (await this.owners.isOwner(userId, organizationId)) {
      req.accessContext = { userId, organizationId, isOwner: true, eventPermissions: NO_EVENT_PERMISSIONS };
      req.eventAccessContext = {
        userId,
        organizationId,
        eventId,
        isOwner: true,
        permissions: ALL_EVENT_PERMISSIONS,
        accessEndsAt: null,
      };
    } else {
      if (event.status === 'revoked') {
        throw new AppError(ErrorCode.EVENT_ACCESS_REVOKED, 'Bạn không còn quyền ở Sự kiện này.');
      }
      if (event.status !== 'active') throw noEventAccess();
      const held = required.filter((p) => (event.permissions as readonly Permission[]).includes(p));
      if (held.length === 0) {
        // Story 11.4: route cần quyền mà người gọi từng có nhưng đã hết theo thời gian → mã hết hạn của quyền đó.
        const lapsed = required.filter((p) => (event.expired as readonly Permission[]).includes(p));
        if (lapsed.length > 0) throw expiredError(lapsed, event);
        throw forbidden(required);
      }
      // Chỉ qua được nhờ quyền Soát vé: quyền đó hết khi Sự kiện đã hủy (xét trước) hoặc đã kết thúc (AD-14; resolver đã
      // bỏ `checkin.*` khỏi `permissions` từ mốc này, nhánh này giữ luật theo đồng hồ DB của cổng check-in).
      if (held.every(isCheckinPermission)) {
        if (event.cancelled) throw checkinCancelled();
        if (event.ended) throw checkinEnded();
      }
      const { permissions } = event;
      req.accessContext = {
        userId,
        organizationId,
        isOwner: false,
        eventPermissions: new Map([[eventId, permissions]]),
        eventAccessEndsAt: new Map([[eventId, event.accessEndsAt]]),
      };
      req.eventAccessContext = {
        userId,
        organizationId,
        eventId,
        isOwner: false,
        permissions,
        accessEndsAt: event.accessEndsAt,
      };
    }
    assignLogContext({ organizationId });
  }
}

const isCheckinPermission = (permission: Permission): boolean =>
  (CHECKIN_EVENT_PERMISSIONS as readonly Permission[]).includes(permission);

const checkinCancelled = () =>
  new AppError(ErrorCode.CHECKIN_EVENT_CANCELLED, 'Sự kiện đã hủy. Bạn không còn quyền soát vé cho Sự kiện này.');
const checkinEnded = () => new AppError(ErrorCode.EVENT_ENDED, 'Bạn không còn quyền soát vé cho Sự kiện này.');

/**
 * Mã hết hạn của quyền route cần mà người gọi đã có nhưng đã hết (Story 11.4, AD-14): có quyền ngoài Soát vé → `403
 * EVENT_ACCESS_EXPIRED` kèm `details.permission` (quyền đầu tiên đã hết); chỉ `checkin.*` → giữ mã cũ:
 * `CHECKIN_EVENT_CANCELLED` khi Sự kiện đã hủy, còn lại `EVENT_ENDED`.
 */
function expiredError(lapsed: readonly Permission[], event: { cancelled: boolean } | null): AppError {
  const other = lapsed.find((p) => !isCheckinPermission(p));
  if (other) {
    return new AppError(ErrorCode.EVENT_ACCESS_EXPIRED, 'Quyền của bạn ở Sự kiện này đã hết hạn.', {
      details: { permission: other },
    });
  }
  return event?.cancelled ? checkinCancelled() : checkinEnded();
}

const notAMember = () => new AppError(ErrorCode.NOT_A_MEMBER, 'Bạn không phải thành viên của BTC này.');

/**
 * Route có `:eventId`: một mã, một câu cho mọi trường hợp "không có gì ở Sự kiện này" (Sự kiện không tồn tại, không thuộc
 * `:orgId`, id sai dạng, không có dòng nào), để không lộ Sự kiện nào có thật.
 */
const noEventAccess = () => new AppError(ErrorCode.NOT_A_MEMBER, 'Bạn không có quyền ở Sự kiện này.');

/** Thiếu quyền: `details.permission` là quyền route yêu cầu (quyền đầu tiên khi route nhận một trong nhiều quyền). */
const forbidden = (required: readonly Permission[]) =>
  new AppError(ErrorCode.FORBIDDEN_ROLE, 'Bạn không có quyền thực hiện thao tác này.', {
    details: required.length === 1 ? { permission: required[0] } : { permission: required[0], anyOf: required },
  });
