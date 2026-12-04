import { z } from 'zod';

import { PaymentServiceState } from './payment-service.js';

// ---------------------------------------------------------------------------------------------------------------
// Tài khoản nhận tiền (FR-5, AD-6, AD-7, AD-9, Story 2.6): BTC dùng tài khoản merchant Tingee của chính mình
// ---------------------------------------------------------------------------------------------------------------

/**
 * Ngân hàng không được chọn làm tài khoản nhận tiền (AD-6): VietinBank không trả nội dung chuyển khoản. Tài khoản của
 * các ngân hàng này vẫn hiện trong danh sách (mờ, "Chưa hỗ trợ VietinBank"); server từ chối với `BANK_NOT_SUPPORTED`.
 */
export const BLOCKED_BANK_BINS = ['970415'] as const;

export function isBlockedBankBin(bin: string): boolean {
  return (BLOCKED_BANK_BINS as readonly string[]).includes(bin);
}

/**
 * Đường dẫn nhận IPN của Tingee trên api (AD-7, Story 3.5). URL IPN của một BTC là
 * `{API_PUBLIC_URL}{TINGEE_IPN_PATH}/{ipnKey}`; `ipnKey` ngẫu nhiên 128 bit (base64url), không phải secret. Parser JSON
 * toàn cục của api bỏ qua mọi đường dẫn có tiền tố này: handler IPN tự đọc byte thô để kiểm chữ ký.
 */
export const TINGEE_IPN_PATH = '/v1/payments/tingee/ipn';

/** URL IPN riêng của BTC để dán vào "Đường dẫn IPN" trên portal Tingee. */
export function tingeeIpnUrl(apiPublicUrl: string, ipnKey: string): string {
  return `${apiPublicUrl}${TINGEE_IPN_PATH}/${encodeURIComponent(ipnKey)}`;
}

/**
 * Đường dẫn webhook liên kết ngân hàng (Bank Link) của nhà cung cấp trên api: một URL chung cho mọi BTC, `@Public`, ký
 * bằng secret Master. Parser JSON toàn cục bỏ qua đường dẫn này (handler tự đọc byte thô để kiểm chữ ký).
 */
export const TINGEE_BANK_LINK_WEBHOOK_PATH = '/v1/payments/tingee/bank-link';

/** Client ID ngắn hơn chừng này ký tự thì không lộ ký tự nào. */
const CLIENT_ID_MASK_MIN_LENGTH = 8;

/** Client ID hiển thị dạng che: `••••` + 4 ký tự cuối (`••••` khi Client ID quá ngắn để che). */
export function maskTingeeClientId(clientId: string): string {
  const chars = Array.from(clientId);
  return chars.length >= CLIENT_ID_MASK_MIN_LENGTH ? `••••${chars.slice(-4).join('')}` : '••••';
}

/** Độ dài tối đa của Client ID và Secret Token nhận từ form (sau khi bỏ khoảng trắng hai đầu). */
export const TINGEE_KEY_MAX_LENGTH = 512;

/**
 * `POST /v1/orgs/:orgId/payout-account/credential` (chỉ Owner): kết nối tài khoản merchant Tingee của BTC bằng API key
 * lấy trên portal Tingee. Bỏ khoảng trắng hai đầu (hay dính khi dán).
 */
export const ConnectTingeeRequest = z.object({
  clientId: z.string().trim().min(1).max(TINGEE_KEY_MAX_LENGTH),
  secretToken: z.string().trim().min(1).max(TINGEE_KEY_MAX_LENGTH),
});
export type ConnectTingeeRequest = z.input<typeof ConnectTingeeRequest>;

/**
 * `POST /v1/orgs/:orgId/payout-account` (chỉ Owner): thêm một tài khoản trong danh sách làm tài khoản nhận tiền. Tài
 * khoản đầu tiên của BTC tự thành mặc định. VA đang liên kết rồi → `PAYOUT_ACCOUNT_ALREADY_LINKED`.
 */
export const SelectPayoutAccountRequest = z.object({
  vaAccountNumber: z.string().trim().min(1).max(64),
});
export type SelectPayoutAccountRequest = z.input<typeof SelectPayoutAccountRequest>;

/**
 * Đổi key Tingee (Story 2.13-b, chỉ Owner, BTC đã từng liên kết tài khoản nhận tiền; chưa từng →
 * `PAYOUT_ACCOUNT_NOT_LINKED_YET`). Mọi route đòi lần xác nhận lại trong header `REAUTH_HEADER`:
 * - `POST …/payout-account/credential/replacement/begin` → 204: chỉ kiểm lần xác nhận còn hiệu lực (không tiêu).
 * - `POST …/payout-account/credential/replacement/preview` (`ConnectTingeeRequest`) → `TingeeKeyPreview`: đọc danh
 *   sách tài khoản bằng key mới, không lưu gì, không tiêu lần xác nhận.
 * - `POST …/payout-account/credential/replacement` (`ReplaceTingeeKeyRequest`) → `PayoutAccountOverview`: đọc lại danh
 *   sách bằng key mới rồi lưu trong một transaction (tiêu lần xác nhận): credential mới hiện hành, credential cũ
 *   `retired_at`, mọi tài khoản hiện hành bị hủy liên kết, tài khoản `vaAccountNumber` thành mặc định. `ipnKey` không
 *   đổi.
 */
export const ReplaceTingeeKeyRequest = ConnectTingeeRequest.extend({
  vaAccountNumber: SelectPayoutAccountRequest.shape.vaAccountNumber,
});
export type ReplaceTingeeKeyRequest = z.input<typeof ReplaceTingeeKeyRequest>;

/** Credential Tingee hiện hành của BTC. Không bao giờ có Client ID đầy đủ hay Secret Token. */
export const TingeeCredentialSummary = z.object({
  id: z.uuid(),
  /** `maskTingeeClientId(clientId)`. */
  clientIdMasked: z.string(),
  connectedAt: z.iso.datetime(),
});
export type TingeeCredentialSummary = z.infer<typeof TingeeCredentialSummary>;

/**
 * Một tài khoản `active` (không phải chỉ-chi) của BTC trên Tingee. Không có số tài khoản đầy đủ: chỉ 4 số cuối.
 * `vaAccountNumber` là số Tingee dùng để nhận tiền (gửi lại khi chọn).
 */
export const PayoutAccountOption = z.object({
  vaAccountNumber: z.string(),
  bankBin: z.string(),
  bankName: z.string(),
  accountType: z.string(),
  accountLast4: z.string(),
  accountName: z.string(),
  /** `false` với ngân hàng trong `BLOCKED_BANK_BINS` (hiện mờ, không chọn được). */
  selectable: z.boolean(),
  /** VA này đang là tài khoản nhận tiền hiện hành của BTC (web hiện "Đã liên kết" thay cho nút). */
  linked: z.boolean(),
});
export type PayoutAccountOption = z.infer<typeof PayoutAccountOption>;

/**
 * Kết quả `POST …/payout-account/credential` và `GET …/payout-account/options`: danh sách tài khoản đọc từ Tingee bằng
 * credential hiện hành (rỗng khi BTC chưa liên kết tài khoản ngân hàng nào trên Tingee).
 */
export const PayoutAccountOptions = z.object({
  credential: TingeeCredentialSummary,
  accounts: z.array(PayoutAccountOption),
});
export type PayoutAccountOptions = z.infer<typeof PayoutAccountOptions>;

/**
 * Kết quả `POST …/payout-account/credential/replacement/preview`: danh sách tài khoản đọc từ Tingee bằng key mới (chưa
 * lưu nên không có id credential). Mọi dòng `linked: false`: đổi key xong, các tài khoản hiện hành đều bị hủy liên kết.
 */
export const TingeeKeyPreview = z.object({
  /** `maskTingeeClientId` của Client ID mới. */
  clientIdMasked: z.string(),
  accounts: z.array(PayoutAccountOption),
});
export type TingeeKeyPreview = z.infer<typeof TingeeKeyPreview>;

/**
 * Một tài khoản nhận tiền hiện hành của BTC (một VA trong tài khoản Tingee của BTC). Chỉ 4 số cuối số tài khoản. BTC
 * còn ít nhất một tài khoản thì có đúng một tài khoản `isDefault`: Đơn mới nhận tiền vào VA của tài khoản này (AD-6).
 */
export const PayoutAccount = z.object({
  id: z.uuid(),
  vaAccountNumber: z.string(),
  bankBin: z.string(),
  bankName: z.string(),
  accountType: z.string(),
  accountLast4: z.string(),
  accountName: z.string(),
  isDefault: z.boolean(),
  /** Ngân hàng của tài khoản bị chặn (`BLOCKED_BANK_BINS`): không dùng làm nơi nhận tiền. */
  blocked: z.boolean(),
  linkedAt: z.iso.datetime(),
});
export type PayoutAccount = z.infer<typeof PayoutAccount>;

/** Trạng thái merchant con của BTC: `ready` mới liên kết được tài khoản. */
export const MerchantState = z.enum(['phone_required', 'pending', 'ready', 'conflict']);
export type MerchantState = z.infer<typeof MerchantState>;

/**
 * `GET /v1/orgs/:orgId/payout-account` (chỉ Owner); cũng là kết quả của hủy liên kết, đặt mặc định và đồng bộ sau liên kết.
 * `merchant` là trạng thái merchant con (server thử mở merchant trước khi trả, trong thời hạn ngắn; nhà cung cấp không
 * trả lời thì `pending`). `credential`, `canReplaceKey`, `ipnUrl`, `tingeePortalUrl` là phần của luồng key cũ, còn tới khi
 * luồng đó bị gỡ.
 */
export const PayoutAccountOverview = z.object({
  merchant: MerchantState,
  /** Tài khoản nhận tiền hiện hành, theo thứ tự liên kết (sớm nhất trước). */
  accounts: z.array(PayoutAccount),
  /** Dịch vụ thanh toán của BTC (Story 4.2): `suspended` thì mọi Hạng vé > 0đ "Tạm ngừng bán". */
  paymentService: PaymentServiceState,
  /** Nền tảng đang tạm ngừng nhận tiền vé có phí (luôn `false` cho tới khi có trạng thái cấp nền tảng). */
  platformPaused: z.boolean(),
  /** @deprecated Luồng key cũ. */
  credential: TingeeCredentialSummary.nullable().optional(),
  /** @deprecated Luồng key cũ. */
  canReplaceKey: z.boolean().optional(),
  /** @deprecated Luồng key cũ. */
  ipnUrl: z.string().nullable().optional(),
  /** @deprecated Luồng key cũ. */
  tingeePortalUrl: z.string().optional(),
});
export type PayoutAccountOverview = z.infer<typeof PayoutAccountOverview>;

/**
 * `POST /v1/orgs/:orgId/payout-account/link-session` (chỉ Owner): phiên liên kết ngân hàng. `url` mở bằng SDK ở
 * `scriptUrl` (`window.TingeeBankLink.Url.Open(url)`); dùng nguyên văn, không lưu.
 */
export const BankLinkSession = z.object({ url: z.string(), scriptUrl: z.string() });
export type BankLinkSession = z.infer<typeof BankLinkSession>;

/**
 * `POST /v1/orgs/:orgId/payout-account/sync` (chỉ Owner): sau khi SDK báo thành công, web gửi số VA nhận được. Server chỉ
 * dùng số này để biết VA nào cần kiểm; mọi thông tin tài khoản đọc lại từ nhà cung cấp theo merchant của BTC.
 */
export const SyncPayoutAccountRequest = z.object({
  /**
   * Bỏ trống khi cửa sổ liên kết đóng mà không trả số VA (người dùng đóng cửa sổ ở màn hình "thành công", hoặc kết quả
   * của SDK thiếu số): server tự tìm tài khoản BTC vừa liên kết ở nhà cung cấp và chưa từng có trong Tickee.
   */
  vaAccountNumber: z.string().trim().min(1).max(64).optional(),
});
export type SyncPayoutAccountRequest = z.input<typeof SyncPayoutAccountRequest>;
