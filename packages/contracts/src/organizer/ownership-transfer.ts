import { z } from 'zod';

import { EmailAddress } from '../identity.js';

// ---------------------------------------------------------------------------------------------------------------
// Chuyển quyền Owner theo email người nhận (Story 10.5-a, FR-4, AD-26)
// ---------------------------------------------------------------------------------------------------------------

/*
 * Owner mời một email nhận quyền Owner của BTC, sau khi xác nhận lại bằng mật khẩu (`REAUTH_HEADER`) và gõ lại tên BTC.
 * Link trong email là `{WEB_ORIGIN}/nhan-quyen-owner#<token>`: token 128 bit (base64url 22 ký tự) sinh trong worker lúc
 * gửi email, DB chỉ lưu SHA-256 hex; token không có trong response, payload job, audit hay log. Người nhận phải đăng
 * nhập bằng tài khoản có đúng email được mời rồi bấm "Nhận quyền Owner". Mỗi BTC tối đa một lời mời đang chờ: mời lại thì
 * lời mời trước bị thu hồi. Trong lúc chờ, Owner vẫn là Owner và hủy được. Ba route của Owner đòi `members.manage`;
 * response của handler mang `cache-control: no-store` (lỗi của guard trả trước đó nên không mang header này).
 */

/** Trang nhận quyền Owner của web; token sau `#` nên không tới server web. */
export const OWNERSHIP_TRANSFER_PATH = '/nhan-quyen-owner';

/** Lời mời hết hạn sau chừng này ngày kể từ lúc mời (đồng hồ DB). */
export const OWNERSHIP_TRANSFER_TTL_DAYS = 7;

/** Mỗi BTC gửi tối đa chừng này lời mời trong 24 giờ; lời mời tiếp theo → `429 OWNERSHIP_TRANSFER_LIMIT_REACHED`. */
export const OWNERSHIP_TRANSFER_DAILY_LIMIT = 5;

/** Link nhận quyền: `{webOrigin}/nhan-quyen-owner#<token>` (bỏ `/` thừa ở cuối origin). */
export const ownershipTransferUrl = (webOrigin: string, token: string): string =>
  `${webOrigin.replace(/\/+$/, '')}${OWNERSHIP_TRANSFER_PATH}#${token}`;

/**
 * Đường API (sau `/v1`) lời mời chuyển quyền của BTC: `GET` (`OwnershipTransferResponse`), `POST`
 * (`InviteOwnershipTransferRequest`, cần `REAUTH_HEADER`, `201`).
 */
export const ownershipTransferApiPath = (organizationId: string): string =>
  `/orgs/${encodeURIComponent(organizationId)}/ownership-transfer`;

/** Đường API (sau `/v1`) hủy lời mời đang chờ: `POST`, không body, `204`. */
export const ownershipTransferCancelApiPath = (organizationId: string): string =>
  `${ownershipTransferApiPath(organizationId)}/cancel`;

/**
 * Đường API (sau `/v1`) "Gửi lại" email của lời mời đang chờ `transferId` mà email chưa gửi được (Story 10.5-c): `POST`,
 * không body, `204`, không cần xác nhận lại (không đổi người nhận, chỉ gửi lại email của lời mời đã được xác nhận).
 * Không tạo lời mời mới, không tính vào hạn mức; mỗi lời mời chỉ có một job gửi còn sống. Email đã gửi →
 * `409 INVITATION_EMAIL_ALREADY_SENT`; `transferId` không phải lời mời đang chờ còn hạn của BTC (đã nhận, đã hủy, bị lời
 * mời mới thay, hết hạn, lạ) → `404 NOT_FOUND`.
 */
export const ownershipTransferResendApiPath = (organizationId: string, transferId: string): string =>
  `${ownershipTransferApiPath(organizationId)}/${encodeURIComponent(transferId)}/resend`;

/** Đường API (sau `/v1`) xem trước lời mời: `POST`, token trong body, không bắt buộc đăng nhập. */
export const OWNERSHIP_TRANSFER_PREVIEW_API_PATH = '/ownership-transfers/preview';

/** Đường API (sau `/v1`) nhận quyền Owner: `POST`, token trong body, cần đăng nhập. */
export const OWNERSHIP_TRANSFER_ACCEPT_API_PATH = '/ownership-transfers/accept';

/** Mốc thời gian ISO 8601 có offset (api trả theo giờ Việt Nam, như `EventDateTime`). */
const DateTime = z.iso.datetime({ offset: true });

/** Dạng so sánh của tên BTC gõ lại: bỏ khoảng trắng hai đầu, chuẩn hóa Unicode NFC (tiếng Việt gõ tổ hợp hay dựng sẵn). */
export const normalizeOrganizationNameForConfirm = (name: string): string => name.trim().normalize('NFC');

/** Tên gõ lại có khớp tên BTC hiện tại không (so sau `trim` + NFC, phân biệt hoa thường). */
export const organizationNameConfirmed = (typed: string, organizationName: string): boolean =>
  normalizeOrganizationNameForConfirm(typed) === normalizeOrganizationNameForConfirm(organizationName);

/**
 * `POST /v1/orgs/:orgId/ownership-transfer` (`members.manage`, cần `REAUTH_HEADER`, `201`). `email` chuẩn hóa chữ thường.
 * `organizationName`: tên BTC gõ lại, phải khớp tên hiện tại (`organizationNameConfirmed`), không thì
 * `422 OWNERSHIP_TRANSFER_NAME_MISMATCH` (lần xác nhận lại chưa bị tiêu). Email của chính Owner →
 * `409 OWNERSHIP_TRANSFER_SELF`; quá `OWNERSHIP_TRANSFER_DAILY_LIMIT` lời mời trong 24 giờ →
 * `429 OWNERSHIP_TRANSFER_LIMIT_REACHED`; thiếu hay hết lần xác nhận lại → `403 REAUTH_REQUIRED`.
 */
export const InviteOwnershipTransferRequest = z.object({
  email: EmailAddress,
  organizationName: z.string().min(1).max(500),
});
export type InviteOwnershipTransferRequest = z.infer<typeof InviteOwnershipTransferRequest>;

/**
 * Lời mời chuyển quyền đang chờ và còn hạn. `email`: email người nhận (chỉ Owner thấy). `createdAt`: lúc mời.
 * `emailSentAt`: lúc worker gửi xong email mời; `null` khi chưa gửi được (`invitationEmailStateOf`, Story 10.5-c).
 */
export const PendingOwnershipTransfer = z.object({
  id: z.uuid(),
  email: z.string(),
  expiresAt: DateTime,
  createdAt: DateTime,
  emailSentAt: DateTime.nullable(),
});
export type PendingOwnershipTransfer = z.infer<typeof PendingOwnershipTransfer>;

/**
 * `GET /v1/orgs/:orgId/ownership-transfer` và response của `POST` cùng đường: lời mời đang chờ còn hạn của BTC, không có
 * thì `transfer: null`.
 */
export const OwnershipTransferResponse = z.object({ transfer: PendingOwnershipTransfer.nullable() });
export type OwnershipTransferResponse = z.infer<typeof OwnershipTransferResponse>;

/**
 * Body `POST /v1/ownership-transfers/preview` và `POST /v1/ownership-transfers/accept`. Token chỉ đi trong body. Chuỗi
 * 1–256 ký tự; token sai dạng xử lý như token sai (`404 OWNERSHIP_TRANSFER_INVALID`).
 */
export const OwnershipTransferTokenRequest = z.object({ token: z.string().min(1).max(256) });
export type OwnershipTransferTokenRequest = z.input<typeof OwnershipTransferTokenRequest>;

/**
 * `POST /v1/ownership-transfers/preview`: lời mời còn hiệu lực. `maskedEmail`: email được mời đã che (`maskEmail`).
 * `emailMatches`: tài khoản đang đăng nhập có đúng email đó; `null` khi chưa đăng nhập. Link sai →
 * `404 OWNERSHIP_TRANSFER_INVALID`; hết hạn → `410 OWNERSHIP_TRANSFER_EXPIRED`; đã dùng → `409 OWNERSHIP_TRANSFER_USED`;
 * đã hủy, bị lời mời mới thay, hoặc người mời không còn là Owner → `409 OWNERSHIP_TRANSFER_CANCELLED`. Câu báo lỗi không
 * nêu tên BTC.
 */
export const OwnershipTransferPreview = z.object({
  organizationName: z.string(),
  maskedEmail: z.string(),
  emailMatches: z.boolean().nullable(),
});
export type OwnershipTransferPreview = z.infer<typeof OwnershipTransferPreview>;

/**
 * `POST /v1/ownership-transfers/accept` (cần đăng nhập): tài khoản đã là Owner của BTC `organizationId`. Email tài khoản
 * khác email được mời → `409 OWNERSHIP_TRANSFER_EMAIL_MISMATCH` (`OwnershipTransferEmailMismatchDetails`). Lỗi link như
 * xem trước.
 */
export const AcceptedOwnershipTransfer = z.object({ organizationId: z.uuid() });
export type AcceptedOwnershipTransfer = z.infer<typeof AcceptedOwnershipTransfer>;

/** `details` của lỗi `OWNERSHIP_TRANSFER_EMAIL_MISMATCH`: email được mời, đã che. */
export const OwnershipTransferEmailMismatchDetails = z.object({ maskedEmail: z.string() });
export type OwnershipTransferEmailMismatchDetails = z.infer<typeof OwnershipTransferEmailMismatchDetails>;

/**
 * Sau chừng này giây kể từ lúc tạo mà email của một lời mời chuyển quyền Owner vẫn chưa gửi được thì web
 * coi là "Chưa gửi được email." và hiện "Gửi lại" (Story 10.5-c). Job thường gửi trong vài giây.
 */
export const INVITATION_EMAIL_GRACE_SECONDS = 120;

/** Trạng thái gửi email của một lời mời đang chờ: đã gửi, đang gửi (mới tạo), hoặc chưa gửi được. */
export const InvitationEmailState = { SENT: 'sent', SENDING: 'sending', FAILED: 'failed' } as const;
export type InvitationEmailState = (typeof InvitationEmailState)[keyof typeof InvitationEmailState];

/**
 * Trạng thái gửi email của một lời mời đang chờ tại `now`: có `emailSentAt` → `sent`; chưa có và lời mời tạo chưa quá
 * `INVITATION_EMAIL_GRACE_SECONDS` → `sending`; còn lại → `failed` (chỉ lúc này mới "Gửi lại" được trên web; api chỉ xét
 * `emailSentAt`).
 */
export function invitationEmailStateOf(
  invitation: { createdAt: string; emailSentAt: string | null },
  now: Date,
): InvitationEmailState {
  if (invitation.emailSentAt !== null) return InvitationEmailState.SENT;
  const ageMs = now.getTime() - new Date(invitation.createdAt).getTime();
  return ageMs > INVITATION_EMAIL_GRACE_SECONDS * 1000 ? InvitationEmailState.FAILED : InvitationEmailState.SENDING;
}
