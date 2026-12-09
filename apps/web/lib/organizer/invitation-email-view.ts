import { ErrorCode, InvitationEmailState, invitationEmailStateOf } from '@tickee/contracts';

import { ApiError } from '@/lib/api/errors';

/*
 * Trạng thái gửi email của một lời mời đang chờ và "Gửi lại" (Story 10.5-c), dùng chung cho hàng lời mời ở tab Thành viên
 * của Sự kiện và thẻ lời mời chuyển quyền Owner ở Cài đặt BTC. Hàm thuần, kiểm bằng Vitest; mốc 2 phút và cách tính
 * trạng thái lấy từ contracts.
 */

export const INVITATION_EMAIL_SENDING = 'Đang gửi email…';
export const INVITATION_EMAIL_FAILED = 'Chưa gửi được email.';
export const INVITATION_RESEND_LABEL = 'Gửi lại';
export const INVITATION_RESENT_TOAST = 'Đang gửi lại email mời.';
export const INVITATION_ALREADY_SENT_MESSAGE = 'Email mời đã được gửi. Đã tải lại.';
export const INVITATION_RESEND_GONE_MESSAGE = 'Lời mời này đã được nhận hoặc không còn. Đã tải lại.';
export const INVITATION_RESEND_FAILED_TITLE = 'Chưa gửi lại được email mời';

/** Chu kỳ tải lại và đọc lại đồng hồ khi còn lời mời "Đang gửi email…" (ms). */
export const INVITATION_EMAIL_POLL_MS = 5000;

export type InvitationEmailView = {
  state: InvitationEmailState;
  /** Dòng trạng thái gửi email; `null` khi email đã gửi (hàng hiện như trước). */
  note: string | null;
  /** Chỉ lời mời chưa gửi được email mới có "Gửi lại". */
  canResend: boolean;
};

/**
 * Trạng thái gửi email của một lời mời tại `now`. `resentAt` (ms): lần gần nhất người dùng bấm "Gửi lại" ở trang này mà
 * api nhận; trong 2 phút sau đó hàng hiện "Đang gửi email…" thay vì mời bấm lại.
 */
export function invitationEmailView(
  invitation: { createdAt: string; emailSentAt: string | null },
  now: Date,
  resentAt: number | null = null,
): InvitationEmailView {
  const since =
    resentAt !== null && resentAt > new Date(invitation.createdAt).getTime()
      ? new Date(resentAt).toISOString()
      : invitation.createdAt;
  const state = invitationEmailStateOf({ createdAt: since, emailSentAt: invitation.emailSentAt }, now);
  if (state === InvitationEmailState.SENT) return { state, note: null, canResend: false };
  if (state === InvitationEmailState.SENDING) return { state, note: INVITATION_EMAIL_SENDING, canResend: false };
  return { state, note: INVITATION_EMAIL_FAILED, canResend: true };
}

/** Có lời mời nào còn "Đang gửi email…" (trang cần tự tải lại để thấy kết quả). */
export const anyInvitationSending = (views: readonly InvitationEmailView[]): boolean =>
  views.some((view) => view.state === InvitationEmailState.SENDING);

export type ResendFailure =
  /** Email đã gửi (job chạy xong giữa chừng) hoặc lời mời không còn chờ: dữ liệu trên trang đã cũ, tải lại. */
  | { kind: 'stale'; message: string }
  | { kind: 'error'; message: string };

/** Phân loại lỗi api của "Gửi lại". */
export function resendFailure(error: unknown): ResendFailure {
  if (error instanceof ApiError) {
    if (error.code === ErrorCode.INVITATION_EMAIL_ALREADY_SENT) {
      return { kind: 'stale', message: INVITATION_ALREADY_SENT_MESSAGE };
    }
    if (error.code === ErrorCode.NOT_FOUND || error.code === ErrorCode.EVENT_NOT_FOUND) {
      return { kind: 'stale', message: INVITATION_RESEND_GONE_MESSAGE };
    }
    return { kind: 'error', message: error.message };
  }
  return { kind: 'error', message: 'Đã có lỗi xảy ra. Vui lòng thử lại.' };
}
