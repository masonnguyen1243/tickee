/**
 * Cột chứa thông tin cá nhân, theo mô-đun sở hữu (AD-24). Story thêm bảng có cột cá nhân
 * thì khai báo cột ở đây; log tự che theo danh sách này.
 */
export const PII_COLUMNS = {
  // `display_name`, `username`: tên hiển thị và tên đăng nhập của Tài khoản Thành viên (Story 11.1, AD-19).
  identity: ['email', 'name', 'ip_address', 'user_agent', 'display_name', 'username'],
  // `email`: email người được mời nhận quyền Owner (`ownership_transfers.email`).
  // `account_name`, `account_last4`: tên chủ và 4 số cuối tài khoản nhận tiền (`payout_accounts`).
  organizer: ['contact_phone', 'contact_email', 'contact_address', 'email', 'account_name', 'account_last4'],
  // Bản chụp Người mua của Đơn (`orders.buyer_*`) và câu trả lời form (`order_answers.answer`).
  // `buyer_gender`, `buyer_age`: khai ở Checkout. `access_token`: mã truy cập Đơn (ai có là xem được Đơn và Vé).
  ordering: ['buyer_name', 'buyer_phone', 'buyer_email', 'buyer_gender', 'buyer_age', 'access_token', 'answer'],
  // Tên Người mua chụp lên Vé lúc phát (`tickets.holder_name`, Story 3.3).
  ticketing: ['holder_name'],
  // Mô tả tự do của báo cáo Sự kiện (`event_reports.description`, Story 7.3): có thể chứa thông tin cá nhân. Log che
  // mọi khóa `description` (kể cả mô tả Sự kiện).
  admin: ['description'],
} as const satisfies Record<string, readonly string[]>;

const snakeToCamel = (s: string): string => s.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/**
 * Khóa luôn che trong log dù chưa có cột nào dùng: email, SĐT, số tài khoản đầy đủ, CCCD; số VA nhận tiền và API key
 * Tingee của BTC (`client_id`, `secret_token`; Secret Token chỉ lưu dạng mã hóa, không bao giờ được log); token OAuth
 * Google Sheets và `code_verifier` PKCE (Story 6.4, NFR-6: refresh token chỉ lưu dạng mã hóa, không bao giờ được log);
 * mật khẩu (`password`, `current_password`, `new_password`), `identifier` đăng nhập (số điện thoại hoặc email người dùng
 * gõ) và `reauth_token` (token xác nhận lại, dùng được 5 phút).
 */
const ALWAYS_REDACTED = [
  'email',
  'phone',
  'phone_number',
  'account_number',
  'identity_number',
  'va_account_number',
  'secret_token',
  'client_id',
  'refresh_token',
  'access_token',
  'code_verifier',
  'password',
  'current_password',
  'new_password',
  'identifier',
  'reauth_token',
] as const;

/** Khóa cần che trong log: dạng snake_case và camelCase của mọi cột PII. */
export const PII_KEYS: readonly string[] = Array.from(
  new Set(
    [...ALWAYS_REDACTED, ...Object.values(PII_COLUMNS).flat()].flatMap((col) => [col, snakeToCamel(col)]),
  ),
).sort();
