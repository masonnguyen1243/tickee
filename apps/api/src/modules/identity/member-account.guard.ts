import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccountKind, ErrorCode, isEventPermission, memberAccountRouteAllowed } from '@tickee/contracts';
import { eq } from 'drizzle-orm';
import {
  EVENT_ID_PARAM,
  ORG_ID_PARAM,
  REQUIRE_PERMISSION_KEY,
  requiredPermissionsOf,
  type RequiredPermission,
} from '../../platform/access/index.js';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { AppError, PUBLIC_ROUTE_KEY } from '../../platform/http/index.js';
import { sessions } from './schema.js';
import type { RequestWithSession } from './session.guard.js';

/** Request tối thiểu guard đọc: route Express đã khớp (mẫu đường dẫn), method, tham số. */
type GuardRequest = RequestWithSession & {
  route?: { path?: unknown };
  params?: Record<string, string | undefined>;
};

/**
 * Guard toàn cục số 2 (Story 11.1, AD-26), sau `SessionGuard`, trước `ConsentGuard`: giữ Tài khoản Thành viên
 * (`member_account`) trong danh sách route cho phép. Chỉ đọc dòng `users` (qua session: Better Auth đọc lại dòng ở mỗi
 * request) và mẫu route, không đọc mô-đun nào khác:
 * - ẩn danh, route công khai, tài khoản loại khác → qua;
 * - tài khoản đã khóa (`disabled_at`) → xóa session vừa dùng, `403 ACCOUNT_DISABLED`;
 * - tài khoản đã xóa (`deleted_at`; lệnh xóa đã xóa mọi session, đây là lớp phòng thủ) → xóa session, `401
 *   UNAUTHENTICATED`;
 * - route ngoài `MEMBER_ACCOUNT_ROUTES` (`memberAccountRouteAllowed`), hoặc `:orgId` khác BTC của tài khoản → `403
 *   FORBIDDEN_ROLE`.
 * Sự kiện có thuộc BTC hay không do `PermissionGuard` kiểm (một mã `NOT_A_MEMBER`).
 */
@Injectable()
export class MemberAccountGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE_KEY, targets)) return true;

    const req = context.switchToHttp().getRequest<GuardRequest>();
    const session = req.session;
    if (!session || session.user.kind !== AccountKind.MEMBER_ACCOUNT) return true;

    if (session.user.disabledAt || session.user.deletedAt) {
      await this.db.orm.delete(sessions).where(eq(sessions.id, session.session.id));
      if (session.user.deletedAt) throw new AppError(ErrorCode.UNAUTHENTICATED, 'Bạn cần đăng nhập để tiếp tục.');
      throw new AppError(ErrorCode.ACCOUNT_DISABLED, 'Tài khoản đã bị khóa. Liên hệ BTC.');
    }

    const declared = this.reflector.getAllAndOverride<RequiredPermission | undefined>(REQUIRE_PERMISSION_KEY, targets);
    const required = declared ? requiredPermissionsOf(declared) : [];
    const params = req.params ?? {};
    const allowed = memberAccountRouteAllowed({
      method: req.method,
      path: typeof req.route?.path === 'string' ? req.route.path : '',
      hasEventId: EVENT_ID_PARAM in params,
      hasOrganizationId: ORG_ID_PARAM in params,
      eventLevelPermission: required.length > 0 && required.every(isEventPermission),
    });
    if (!allowed) throw forbidden();
    const organizationId = params[ORG_ID_PARAM];
    if (organizationId !== undefined && organizationId.toLowerCase() !== session.user.organizationId) throw forbidden();
    return true;
  }
}

const forbidden = () =>
  new AppError(ErrorCode.FORBIDDEN_ROLE, 'Tài khoản do BTC cấp không dùng được chức năng này.');
