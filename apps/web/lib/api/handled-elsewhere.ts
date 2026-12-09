import { ErrorCode } from '@tickee/contracts';

import { hasErrorCode } from '@/lib/auth/api';

/**
 * Lỗi do nơi khác xử lý, trang gọi không báo lại: đồng ý NĐ 13 (`Providers` chuyển trang), 401 (sang đăng nhập), `NOT_A_MEMBER` (`DashboardShell` mở `Dialog` "BTC đã có Owner mới" giữa phiên).
 */
export const handledElsewhere = (error: unknown): boolean =>
  hasErrorCode(error, ErrorCode.CONSENT_REQUIRED) ||
  hasErrorCode(error, ErrorCode.UNAUTHENTICATED) ||
  hasErrorCode(error, ErrorCode.NOT_A_MEMBER);
