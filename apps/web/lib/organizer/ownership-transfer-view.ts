import {
  ErrorCode,
  formatVnDateTime,
  organizationNameConfirmed,
  OWNERSHIP_TRANSFER_TTL_DAYS,
  type PendingOwnershipTransfer,
} from '@tickee/contracts';

import { ApiError } from '@/lib/api/errors';

import { invitationEmailView } from './invitation-email-view';

/*
 * Câu chữ và luật hiển thị của chuyển quyền Owner (Story 10.5-a), tách khỏi component để test bằng vitest: khối "Chuyển
 * quyền Owner" ở Cài đặt BTC và trang nhận `/nhan-quyen-owner`.
 */

export const TRANSFER_EMAIL_REQUIRED = 'Nhập email người nhận quyền Owner.';
export const TRANSFER_EMAIL_INVALID = 'Email chưa đúng định dạng.';

/** Mô tả của khối: việc gì xảy ra, và Owner còn quyền tới khi nào. */
export const TRANSFER_SECTION_DESCRIPTION = `Người nhận quyền nhận email kèm link, hạn ${OWNERSHIP_TRANSFER_TTL_DAYS} ngày, và cần tài khoản Tickee có đúng email đó. Bạn vẫn là Owner cho tới khi họ nhận; Sự kiện, Đơn, tài khoản nhận tiền và Token vẫn thuộc BTC.`;

/** Hậu quả nêu trong `Dialog` "Chuyển quyền Owner?". */
export const transferConsequence = (email: string, organizationName: string): string =>
  `Sau khi ${email} nhận, bạn không còn quyền gì ở ${organizationName}.`;

/** Dòng dưới ô gõ tên BTC: đã khớp, hoặc cần gõ gì. */
export const nameConfirmHint = (typed: string, organizationName: string): string =>
  organizationNameConfirmed(typed, organizationName)
    ? 'Tên BTC đã khớp.'
    : `Gõ đúng "${organizationName}" để bật nút Chuyển quyền.`;

export const TRANSFER_PENDING_LABEL = 'Đang chờ nhận';

/**
 * Thẻ lời mời đang chờ tại `now`: nhãn trạng thái ("Đang chờ nhận" khi email đã gửi; "Đang gửi email…" hoặc "Chưa gửi
 * được email." khi chưa, Story 10.5-c), email người nhận, hạn theo giờ Việt Nam, và có hiện "Gửi lại" không. `resentAt`
 * (ms): lần "Gửi lại" gần nhất ở trang này, nếu có.
 */
export const pendingTransferView = (transfer: PendingOwnershipTransfer, now: Date, resentAt: number | null = null) => {
  const emailStatus = invitationEmailView(transfer, now, resentAt);
  return {
    status: emailStatus.note ?? TRANSFER_PENDING_LABEL,
    email: transfer.email,
    expires: `Hết hạn lúc ${formatVnDateTime(transfer.expiresAt)} (giờ Việt Nam)`,
    emailStatus,
  };
};

/** Toast sau khi mời thành công: lời mời đã tạo, email do job gửi sau (chưa chắc đã tới). */
export const transferCreatedToast = (email: string): string =>
  `Đã tạo lời mời nhận quyền Owner cho ${email}. Email đang được gửi.`;

/** `Dialog` xác nhận "Hủy" lời mời đang chờ. */
export const cancelTransferDialog = (transfer: PendingOwnershipTransfer) => ({
  title: 'Hủy lời mời chuyển quyền?',
  description: `Link đã gửi tới ${transfer.email} sẽ hết dùng. Bạn vẫn là Owner.`,
});

const isCode = (error: unknown, ...codes: ErrorCode[]): error is ApiError =>
  error instanceof ApiError && codes.includes(error.code);

/** Lỗi `400 VALIDATION_FAILED` có issue ở ô `email` (đọc `details.issues[].path` của api). */
function emailRejected(error: unknown): boolean {
  if (!isCode(error, ErrorCode.VALIDATION_FAILED)) return false;
  const issues = (error.details as { issues?: unknown } | null)?.issues;
  return (
    Array.isArray(issues) &&
    issues.some((issue) => {
      const path = (issue as { path?: unknown } | null)?.path;
      return typeof path === 'string' && (path === 'email' || path.startsWith('email.'));
    })
  );
}

export type TransferInviteFailure =
  | { at: 'email'; message: string }
  | { at: 'name'; message: string }
  | { at: 'banner'; tone: 'warning' | 'danger'; title: string; message: string };

/**
 * Lỗi api của lệnh mời: lỗi email (sai dạng, email của chính Owner) hiện tại ô email; tên BTC gõ lại không khớp (tên vừa
 * đổi ở nơi khác) hiện tại ô gõ tên; còn lại ở banner (hạn mức là cảnh báo, không có "Thử lại").
 */
export function transferInviteFailure(error: unknown): TransferInviteFailure {
  if (emailRejected(error)) return { at: 'email', message: TRANSFER_EMAIL_INVALID };
  if (isCode(error, ErrorCode.OWNERSHIP_TRANSFER_SELF)) {
    return { at: 'email', message: 'Đây là email của bạn. Bạn đang là Owner của BTC.' };
  }
  if (isCode(error, ErrorCode.OWNERSHIP_TRANSFER_NAME_MISMATCH)) {
    return { at: 'name', message: 'Tên BTC gõ lại chưa đúng. Tên BTC có thể vừa đổi: tải lại trang rồi thử lại.' };
  }
  if (isCode(error, ErrorCode.OWNERSHIP_TRANSFER_LIMIT_REACHED)) {
    return { at: 'banner', tone: 'warning', title: 'Đã đạt giới hạn lời mời', message: error.message };
  }
  return {
    at: 'banner',
    tone: 'danger',
    title: 'Chưa gửi được lời mời',
    message: error instanceof ApiError ? error.message : 'Đã có lỗi xảy ra. Vui lòng thử lại.',
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Trang nhận quyền Owner
// ---------------------------------------------------------------------------------------------------------------

/** Việc Owner mới quản lý, nêu ở màn xem trước. */
export const acceptScope = (organizationName: string): string =>
  `Bạn sẽ quản lý tài khoản nhận tiền, Token và mọi Sự kiện của ${organizationName}.`;

/** Số điện thoại liên hệ của BTC giữ nguyên khi chuyển quyền: nhắc Owner mới cập nhật. */
export const CONTACT_PHONE_REMINDER =
  'Số điện thoại liên hệ của BTC vẫn là số của Owner cũ. Sau khi nhận, hãy cập nhật số của bạn ở trang "Tài khoản nhận tiền".';

export const SIGN_UP_HINT = 'Chưa có tài khoản? Đăng ký rồi mở lại link trong email.';

/** Một màn lỗi về link: tiêu đề và một dòng hướng dẫn. Không nêu tên BTC hay email. */
export type TransferLinkProblem = { kind: 'invalid' | 'expired' | 'used' | 'cancelled'; title: string; description: string };

const LINK_PROBLEMS: Record<TransferLinkProblem['kind'], Omit<TransferLinkProblem, 'kind'>> = {
  invalid: {
    title: 'Link nhận quyền Owner không đúng.',
    description: 'Mở lại link trong email mời, hoặc liên hệ người mời.',
  },
  expired: {
    title: 'Lời mời nhận quyền Owner đã hết hạn.',
    description: 'Liên hệ người mời để nhận lời mời mới.',
  },
  used: {
    title: 'Lời mời nhận quyền Owner này đã được dùng.',
    description: 'Nếu bạn là người đã nhận, mở BTC từ menu tài khoản.',
  },
  cancelled: {
    title: 'Lời mời nhận quyền Owner này đã bị hủy.',
    description: 'Liên hệ người mời nếu bạn vẫn cần nhận quyền.',
  },
};

const LINK_CODES: Partial<Record<ErrorCode, TransferLinkProblem['kind']>> = {
  [ErrorCode.OWNERSHIP_TRANSFER_INVALID]: 'invalid',
  [ErrorCode.OWNERSHIP_TRANSFER_EXPIRED]: 'expired',
  [ErrorCode.OWNERSHIP_TRANSFER_USED]: 'used',
  [ErrorCode.OWNERSHIP_TRANSFER_CANCELLED]: 'cancelled',
};

/** Màn của một trạng thái link (sai, hết hạn, đã dùng, đã hủy), mỗi trạng thái một câu riêng. */
export const transferLinkProblem = (kind: TransferLinkProblem['kind']): TransferLinkProblem => ({
  kind,
  ...LINK_PROBLEMS[kind],
});

/** Lỗi api là lỗi về link → màn tương ứng; lỗi khác (mạng, sai email, 401…) → `null`. */
export function transferLinkProblemOf(error: unknown): TransferLinkProblem | null {
  if (!(error instanceof ApiError)) return null;
  const kind = LINK_CODES[error.code];
  return kind ? transferLinkProblem(kind) : null;
}
