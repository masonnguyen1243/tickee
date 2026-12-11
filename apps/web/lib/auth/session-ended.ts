import { LOGIN_PATH, sessionEndedLoginPath, withReturnTo } from './return-to';

/*
 * Phiên của Tài khoản Thành viên kết thúc giữa phiên (Story 11.2): BTC đặt lại mật khẩu hoặc xóa tài khoản nên api xóa
 * mọi session; request kế tiếp trả `401`. `Providers` thấy `401` khi `Me` đang cache là `member_account` thì đánh dấu ở
 * đây và về `/dang-nhap?ly-do=phien-ket-thuc&returnTo=<trang hiện tại>`. Những nơi khác tự chuyển sang đăng nhập khi gặp `401` (dashboard, Màn quét)
 * đi qua `loginPathAfter401` để không ghi đè đích đó bằng đăng nhập thường.
 */

/** Dấu chỉ có hiệu lực trong chừng này ms (đủ cho mọi nơi đang xử lý cùng loạt `401`). */
const WINDOW_MS = 10_000;
let endedAt: number | null = null;

export function markMemberSessionEnded(now: number = Date.now()): void {
  endedAt = now;
}

export function memberSessionEnded(now: number = Date.now()): boolean {
  return endedAt !== null && now - endedAt < WINDOW_MS;
}

/** Đích khi gặp `401`: đăng nhập rồi quay lại `returnTo`; kèm câu "phiên kết thúc" nếu vừa đánh dấu. */
export function loginPathAfter401(returnTo: string, now: number = Date.now()): string {
  return memberSessionEnded(now) ? sessionEndedLoginPath(returnTo) : withReturnTo(LOGIN_PATH, returnTo);
}
