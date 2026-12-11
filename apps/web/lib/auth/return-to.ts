import { CONSENT_PATH, DEFAULT_RETURN_TO, FORGOT_PASSWORD_PATH, LOGIN_PATH, safeReturnTo } from '@tickee/contracts';

import { NOTICE_PARAM, type NoticeCode } from '@/lib/notices';

// `safeReturnTo` dùng chung với api.
export {
  CONSENT_PATH,
  DEFAULT_RETURN_TO,
  FORGOT_PASSWORD_PATH,
  LOGIN_PATH,
  ORGANIZATIONS_PATH,
  REGISTER_PATH,
  safeReturnTo,
} from '@tickee/contracts';

/** `?ly-do=khoa` của màn đăng nhập: Tài khoản Thành viên vừa bị BTC khóa giữa phiên (Story 11.1). */
export const SIGN_IN_REASON_PARAM = 'ly-do';
export const SIGN_IN_REASON_DISABLED = 'khoa';
/** Đường về màn đăng nhập khi gặp `ACCOUNT_DISABLED`. */
export const ACCOUNT_DISABLED_LOGIN_PATH = `${LOGIN_PATH}?${SIGN_IN_REASON_PARAM}=${SIGN_IN_REASON_DISABLED}`;
/**
 * `?ly-do=phien-ket-thuc`: phiên của Tài khoản Thành viên vừa bị xóa giữa phiên (BTC đặt lại mật khẩu hoặc xóa tài
 * khoản, Story 11.2).
 */
export const SIGN_IN_REASON_SESSION_ENDED = 'phien-ket-thuc';
export const SESSION_ENDED_LOGIN_PATH = `${LOGIN_PATH}?${SIGN_IN_REASON_PARAM}=${SIGN_IN_REASON_SESSION_ENDED}`;

/** `/dang-nhap?ly-do=phien-ket-thuc&returnTo=…`: phiên kết thúc, đăng nhập lại thì quay về `returnTo`. */
export function sessionEndedLoginPath(returnTo: string): string {
  const url = new URL(withReturnTo(LOGIN_PATH, returnTo), PROBE_ORIGIN);
  url.searchParams.set(SIGN_IN_REASON_PARAM, SIGN_IN_REASON_SESSION_ENDED);
  return `${url.pathname}${url.search}`;
}

const PROBE_ORIGIN = 'http://tickee.invalid';

/** Các màn trong luồng tài khoản nhận `?returnTo=`. */
export type FlowPath = typeof LOGIN_PATH | typeof CONSENT_PATH | typeof FORGOT_PASSWORD_PATH;

/** `/dang-nhap?returnTo=…`, `/dong-y?returnTo=…` hoặc `/quen-mat-khau?returnTo=…` (bỏ tham số khi đích là trang chủ). */
export function withReturnTo(path: FlowPath, returnTo: string): string {
  const target = safeReturnTo(returnTo);
  return target === DEFAULT_RETURN_TO ? path : `${path}?returnTo=${encodeURIComponent(target)}`;
}

/** Thêm `?notice=<mã>` vào một đường dẫn nội bộ, giữ nguyên query sẵn có. */
export function withNotice(returnTo: string, notice: NoticeCode): string {
  const url = new URL(safeReturnTo(returnTo), PROBE_ORIGIN);
  url.searchParams.set(NOTICE_PARAM, notice);
  return `${url.pathname}${url.search}${url.hash}`;
}
