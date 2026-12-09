import { ErrorCode, INVITATION_EMAIL_GRACE_SECONDS } from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import {
  anyInvitationSending,
  INVITATION_ALREADY_SENT_MESSAGE,
  INVITATION_RESEND_GONE_MESSAGE,
  INVITATION_RESENT_TOAST,
  invitationEmailView,
  resendFailure,
} from '@/lib/organizer/invitation-email-view';

/* Story 10.5-c: trạng thái gửi email của lời mời đang chờ và phân loại lỗi của "Gửi lại". */

const CREATED = '2026-12-08T09:00:00+07:00';
const after = (seconds: number) => new Date(new Date(CREATED).getTime() + seconds * 1000);
const apiError = (code: ErrorCode, status = 409) => new ApiError(code, 'Câu của api.', null, status);

describe('invitationEmailView', () => {
  it('mốc 2 phút lấy từ contracts', () => {
    expect(INVITATION_EMAIL_GRACE_SECONDS).toBe(120);
  });

  it('đã gửi: không dòng trạng thái, không "Gửi lại", dù lời mời tạo đã lâu', () => {
    const sent = { createdAt: CREATED, emailSentAt: '2026-12-08T09:00:03+07:00' };
    expect(invitationEmailView(sent, after(10))).toEqual({ state: 'sent', note: null, canResend: false });
    expect(invitationEmailView(sent, after(86_400))).toEqual({ state: 'sent', note: null, canResend: false });
  });

  it('chưa gửi: tới đúng 2 phút là "Đang gửi email…", quá 2 phút là "Chưa gửi được email." kèm "Gửi lại"', () => {
    const unsent = { createdAt: CREATED, emailSentAt: null };
    for (const seconds of [0, 1, 119, 120]) {
      expect(invitationEmailView(unsent, after(seconds)), String(seconds)).toEqual({
        state: 'sending',
        note: 'Đang gửi email…',
        canResend: false,
      });
    }
    for (const seconds of [121, 3600]) {
      expect(invitationEmailView(unsent, after(seconds)), String(seconds)).toEqual({
        state: 'failed',
        note: 'Chưa gửi được email.',
        canResend: true,
      });
    }
    // Đồng hồ máy chậm hơn máy chủ (now trước createdAt): vẫn là đang gửi, không mời bấm "Gửi lại".
    expect(invitationEmailView(unsent, after(-30)).state).toBe('sending');
  });

  it('vừa "Gửi lại" ở trang này: tính 2 phút từ lúc bấm; lần bấm cũ hơn lúc tạo thì bỏ qua', () => {
    const unsent = { createdAt: CREATED, emailSentAt: null };
    const resentAt = after(600).getTime();
    expect(invitationEmailView(unsent, after(660), resentAt).state).toBe('sending');
    expect(invitationEmailView(unsent, after(721), resentAt).state).toBe('failed');
    expect(invitationEmailView(unsent, after(10), after(-600).getTime()).state).toBe('sending');
    // Email đã gửi thì lần bấm không còn ý nghĩa.
    expect(invitationEmailView({ ...unsent, emailSentAt: CREATED }, after(660), resentAt).state).toBe('sent');
  });

  it('anyInvitationSending: chỉ đúng khi còn lời mời đang gửi', () => {
    const unsent = { createdAt: CREATED, emailSentAt: null };
    expect(anyInvitationSending([])).toBe(false);
    expect(anyInvitationSending([invitationEmailView(unsent, after(300))])).toBe(false);
    expect(anyInvitationSending([invitationEmailView(unsent, after(300)), invitationEmailView(unsent, after(5))])).toBe(true);
  });
});

describe('resendFailure', () => {
  it('email đã gửi hoặc lời mời không còn chờ: dữ liệu cũ, tải lại; lỗi khác: báo lỗi kèm câu của api', () => {
    expect(resendFailure(apiError(ErrorCode.INVITATION_EMAIL_ALREADY_SENT))).toEqual({
      kind: 'stale',
      message: INVITATION_ALREADY_SENT_MESSAGE,
    });
    for (const code of [ErrorCode.NOT_FOUND, ErrorCode.EVENT_NOT_FOUND]) {
      expect(resendFailure(apiError(code, 404))).toEqual({ kind: 'stale', message: INVITATION_RESEND_GONE_MESSAGE });
    }
    expect(resendFailure(apiError(ErrorCode.INTERNAL_ERROR, 500))).toEqual({ kind: 'error', message: 'Câu của api.' });
    expect(resendFailure(new Error('mạng'))).toEqual({ kind: 'error', message: 'Đã có lỗi xảy ra. Vui lòng thử lại.' });
    expect(INVITATION_RESENT_TOAST).toBe('Đang gửi lại email mời.');
  });
});
