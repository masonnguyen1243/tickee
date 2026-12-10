import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { permissionEndsAt, type EventPermission, type Permission } from '@tickee/contracts';
import { eq, sql, type Column, type SQL } from 'drizzle-orm';
import type { OrganizationEventPermissions } from './access-resolver.js';

/**
 * Ngữ cảnh truy cập do `PermissionGuard` dựng cho mỗi request có quyền (AD-26). `isOwner`: người gọi là Owner của BTC
 * (có mọi quyền ở mọi Sự kiện, `eventPermissions` rỗng). Không phải Owner: `eventPermissions` là tập quyền của họ theo
 * Sự kiện — mọi Sự kiện họ là thành viên `active` ở route chỉ có `:orgId`, hoặc đúng Sự kiện trên đường dẫn ở route có
 * `:eventId`. Mọi truy vấn của request lọc `orgScope(ctx)`; truy vấn trả dòng của nhiều Sự kiện, hay trỏ tới đối tượng
 * thuộc một Sự kiện mà đường dẫn không có `:eventId`, lọc thêm `eventScope(ctx, quyền)` (AD-13).
 */
export interface AccessContext {
  userId: string;
  organizationId: string;
  isOwner: boolean;
  eventPermissions: OrganizationEventPermissions;
  /**
   * Story 11.4 (người không phải Owner): `accessEndsAt` của từng Sự kiện trong `eventPermissions`, để stream SSE tính
   * `validUntil` (`streamValidUntil`). Owner: không có.
   */
  eventAccessEndsAt?: ReadonlyMap<string, Date>;
}

/**
 * Ngữ cảnh truy cập của route có `:eventId` (`/v1/orgs/:orgId/events/:eventId/…` và `/v1/checkin/events/:eventId/…`).
 * `organizationId`: BTC sở hữu Sự kiện (dùng với `orgScope`). `permissions`: tập quyền của người gọi ở đúng Sự kiện này
 * (Owner: mọi quyền cấp Sự kiện).
 */
export interface EventAccessContext {
  userId: string;
  organizationId: string;
  /** Sự kiện trong đường dẫn (UUID chữ thường). */
  eventId: string;
  isOwner: boolean;
  permissions: readonly EventPermission[];
  /**
   * Mốc hết quyền của người không phải Owner ở Sự kiện (AD-14): min(`effective_end_at`, `cancelled_at`); `null` với Owner.
   * Stream SSE dùng làm `validUntil` cho quyền hết ở mốc này (Soát vé).
   */
  accessEndsAt: Date | null;
}

/** Request sau `PermissionGuard` ở route `@RequirePermission`. */
export interface RequestWithAccess {
  accessContext?: AccessContext;
  eventAccessContext?: EventAccessContext;
}

/**
 * Điều kiện cách ly BTC: mọi truy vấn trong request BTC đi qua đây. `orgScope(ctx)(members)` →
 * `members.organization_id = ctx.organizationId`. Bảng mà khóa BTC là cột khác (vd. `organizations.id`) truyền
 * `{ organizationId: organizations.id }`.
 */
export const orgScope =
  (ctx: Pick<AccessContext, 'organizationId'>) =>
  (table: { organizationId: Column }): SQL =>
    eq(table.organizationId, ctx.organizationId);

/** Phần của `AccessContext` mà phép lọc theo Sự kiện cần. */
export type EventScopeContext = Pick<AccessContext, 'isOwner' | 'eventPermissions'>;

/** Một quyền cấp Sự kiện, hoặc nhiều quyền (đủ một trong số đó). */
export type EventPermissionSet = EventPermission | readonly EventPermission[];

const asList = (permission: EventPermissionSet): readonly EventPermission[] =>
  typeof permission === 'string' ? [permission] : permission;

/** Các Sự kiện mà người không phải Owner có ít nhất một trong các quyền `permission`. */
function scopedEventIds(ctx: EventScopeContext, permission: EventPermissionSet): string[] {
  const wanted = asList(permission);
  const ids: string[] = [];
  for (const [eventId, held] of ctx.eventPermissions) {
    if (wanted.some((p) => held.includes(p))) ids.push(eventId);
  }
  return ids;
}

/** Điều kiện SQL của `eventScope` trên một bảng (hoặc biểu thức) mang id Sự kiện. */
export type EventScopeFilter = (table: { eventId: Column | SQL }) => SQL;

/**
 * Điều kiện cách ly theo Sự kiện (AD-13): `eventScope(ctx, quyền)(orders)` → `orders.event_id IN (các Sự kiện người gọi
 * có quyền đó)`. Với Owner là điều kiện luôn đúng, nên service không tự rẽ nhánh theo `isOwner`. Người không phải Owner
 * không có Sự kiện nào với quyền đó → điều kiện luôn sai. Dòng có id Sự kiện `NULL` (không gắn Sự kiện nào) không khớp
 * `IN`, nên chỉ Owner thấy. Bảng không có cột `event_id` truyền biểu thức ra id Sự kiện, vd.
 * `{ eventId: eventIdOfOrder(reviewItems.orderId) }`; bảng `events` truyền `{ eventId: events.id }`.
 */
export const eventScope =
  (ctx: EventScopeContext, permission: EventPermissionSet): EventScopeFilter =>
  (table) => {
    if (ctx.isOwner) return sql`true`;
    const ids = scopedEventIds(ctx, permission);
    if (ids.length === 0) return sql`false`;
    return sql`${table.eventId} IN (${sql.join(
      ids.map((id) => sql`${id}`),
      sql`, `,
    )})`;
  };

/**
 * Không lọc theo Sự kiện: cho luồng không thuộc request của một người dùng BTC (Quản trị Tingee, job nền), nơi read
 * model đòi một `EventScopeFilter`. Không dùng trong handler của route `@RequirePermission`.
 */
export const everyEvent: EventScopeFilter = () => sql`true`;

/**
 * `eventScope` cho dữ liệu đã nằm trong bộ nhớ (vd. thông báo ghép từ nhiều read model): `eventId` thuộc phạm vi của
 * người gọi với quyền `permission`. Owner: luôn đúng. Người không phải Owner: `eventId` `null` (không gắn Sự kiện) luôn
 * sai.
 */
export function inEventScope(
  ctx: EventScopeContext,
  permission: EventPermissionSet,
  eventId: string | null | undefined,
): boolean {
  if (ctx.isOwner) return true;
  if (!eventId) return false;
  const held = ctx.eventPermissions.get(eventId.toLowerCase());
  return held !== undefined && asList(permission).some((p) => held.includes(p));
}

/**
 * Người gọi có quyền `permission` không. Owner có mọi quyền. Không phải Owner: quyền cấp BTC không bao giờ có; quyền cấp
 * Sự kiện có khi tập quyền của route có `:eventId` chứa nó (`EventAccessContext`), hoặc khi có nó ở ít nhất một Sự kiện
 * (`AccessContext`).
 */
export function can(ctx: AccessContext | EventAccessContext, permission: Permission): boolean {
  if (ctx.isOwner) return true;
  if ('permissions' in ctx) return (ctx.permissions as readonly Permission[]).includes(permission);
  for (const held of ctx.eventPermissions.values()) {
    if ((held as readonly Permission[]).includes(permission)) return true;
  }
  return false;
}

/**
 * `validUntil` của stream SSE (AD-17, Story 11.4): mốc hết sớm nhất của các quyền `permissions` mà bộ lọc của stream dùng
 * và người gọi đang có, trên mọi Sự kiện của ctx (`checkin.*` ở `accessEndsAt`, quyền khác ở `accessEndsAt +
 * MEMBER_GRACE_DAYS`). Owner, hay không có mốc nào → `null`. Kết nối lại qua guard nên mốc tính lại.
 */
export function streamValidUntil(
  ctx: AccessContext | EventAccessContext,
  permissions: readonly EventPermission[],
): Date | null {
  if (ctx.isOwner) return null;
  const windows: [readonly EventPermission[], Date | null | undefined][] =
    'permissions' in ctx
      ? [[ctx.permissions, ctx.accessEndsAt]]
      : [...ctx.eventPermissions].map(([eventId, held]) => [held, ctx.eventAccessEndsAt?.get(eventId)]);
  let earliest: Date | null = null;
  for (const [held, accessEndsAt] of windows) {
    if (!accessEndsAt) continue;
    for (const permission of permissions) {
      if (!held.includes(permission)) continue;
      const end = permissionEndsAt(permission, { effectiveEndAt: accessEndsAt, cancelledAt: null });
      if (!earliest || end.getTime() < earliest.getTime()) earliest = end;
    }
  }
  return earliest;
}

/** Lấy `AccessContext` trong handler của route `@RequirePermission` (mọi route có quyền đều có). */
export const Access = createParamDecorator((_data: unknown, context: ExecutionContext): AccessContext => {
  const ctx = context.switchToHttp().getRequest<RequestWithAccess>().accessContext;
  if (!ctx) throw new Error('AccessContext chưa được dựng: route thiếu @RequirePermission?');
  return ctx;
});

/** Lấy `EventAccessContext` trong handler của route `@RequirePermission` có `:eventId` và khai báo quyền cấp Sự kiện. */
export const EventAccess = createParamDecorator((_data: unknown, context: ExecutionContext): EventAccessContext => {
  const ctx = context.switchToHttp().getRequest<RequestWithAccess>().eventAccessContext;
  if (!ctx) {
    throw new Error('EventAccessContext chưa được dựng: route thiếu @RequirePermission cấp Sự kiện hoặc thiếu :eventId?');
  }
  return ctx;
});
