import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode } from '@tickee/contracts';
import { eq } from 'drizzle-orm';
import {
  PLATFORM_ADMIN_ROUTE_PREFIX,
  REQUIRE_PLATFORM_ADMIN_KEY,
  type RequestWithPlatformAdmin,
} from '../../platform/access/index.js';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { AppError, PUBLIC_ROUTE_KEY } from '../../platform/http/index.js';
import { users } from './schema.js';
import type { RequestWithSession } from './session.guard.js';

/** `route.path`: mẫu route Express đã khớp (vd. `/v1/admin/organizations/:id/payment-service/resume`). */
type PlatformAdminRequest = RequestWithSession & RequestWithPlatformAdmin & { route?: { path?: unknown } };

/**
 * Guard toàn cục số 4 của `identity` (sau `SessionGuard`, `MemberAccountGuard`, `ConsentGuard`), chỉ chạy ở route
 * `@RequirePlatformAdmin()` (khu `/v1/admin/*`, AD-26). Đọc **mới từ DB** `users.platform_admin` ở mỗi request (không
 * qua session của Better Auth), nên thu cờ có hiệu lực ngay ở request kế tiếp. Không cờ → 403 `FORBIDDEN_ROLE`. Qua thì
 * gắn `req.platformAdminContext`. Route `@RequirePlatformAdmin()` có mẫu đường dẫn ngoài
 * `PLATFORM_ADMIN_ROUTE_PREFIX` → lỗi cấu hình (500), để route admin không thể nằm ngoài vùng giới hạn IP (Story 4.7-a).
 */
@Injectable()
export class PlatformAdminGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const targets = [context.getHandler(), context.getClass()];
    if (!this.reflector.getAllAndOverride<boolean>(REQUIRE_PLATFORM_ADMIN_KEY, targets)) return true;
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE_KEY, targets)) {
      throw new Error('Route vừa @Public() vừa @RequirePlatformAdmin(): cấu hình sai');
    }

    const req = context.switchToHttp().getRequest<PlatformAdminRequest>();
    const routePath = req.route?.path;
    if (typeof routePath !== 'string' || !routePath.startsWith(PLATFORM_ADMIN_ROUTE_PREFIX)) {
      throw new Error(`Route @RequirePlatformAdmin() nằm ngoài ${PLATFORM_ADMIN_ROUTE_PREFIX}: cấu hình sai`);
    }
    const session = req.session;
    if (!session) throw new AppError(ErrorCode.UNAUTHENTICATED, 'Bạn cần đăng nhập để tiếp tục.');

    const [user] = await this.db.orm
      .select({ platformAdmin: users.platformAdmin })
      .from(users)
      .where(eq(users.id, session.user.id));
    if (!user?.platformAdmin) {
      throw new AppError(ErrorCode.FORBIDDEN_ROLE, 'Bạn không có quyền vào trang này.');
    }

    req.platformAdminContext = { userId: session.user.id };
    return true;
  }
}
