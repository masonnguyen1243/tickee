import { ErrorCode } from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import {
  acceptScope,
  cancelTransferDialog,
  CONTACT_PHONE_REMINDER,
  nameConfirmHint,
  pendingTransferView,
  SIGN_UP_HINT,
  TRANSFER_EMAIL_INVALID,
  transferConsequence,
  transferCreatedToast,
  transferInviteFailure,
  transferLinkProblem,
  transferLinkProblemOf,
} from '@/lib/organizer/ownership-transfer-view';

const apiError = (code: ErrorCode, message = 'Câu của api.', details: unknown = null, status = 409) =>
  new ApiError(code, message, details, status);

const ORG = 'CLB Cờ Vua Quận 3';
const transfer = {
  id: '019a3b2c-0000-7abc-8def-0123456789ab',
  email: 'binh@vidu.vn',
  expiresAt: '2026-12-14T10:00:00+07:00',
  createdAt: '2026-12-07T10:00:00+07:00',
  emailSentAt: '2026-12-07T10:00:04+07:00' as string | null,
};
const NOW = new Date('2026-12-08T10:00:00+07:00');

describe('khối "Chuyển quyền Owner"', () => {
  it('Dialog nêu hậu quả với email và tên BTC', () => {
    expect(transferConsequence('binh@vidu.vn', ORG)).toBe(`Sau khi binh@vidu.vn nhận, bạn không còn quyền gì ở ${ORG}.`);
  });

  it('dòng dưới ô gõ tên: chưa khớp thì nêu tên cần gõ; khớp sau trim + NFC, phân biệt hoa thường', () => {
    expect(nameConfirmHint('', ORG)).toBe(`Gõ đúng "${ORG}" để bật nút Chuyển quyền.`);
    expect(nameConfirmHint(ORG.toLowerCase(), ORG)).toBe(`Gõ đúng "${ORG}" để bật nút Chuyển quyền.`);
    expect(nameConfirmHint(`  ${ORG.normalize('NFD')} `, ORG)).toBe('Tên BTC đã khớp.');
  });

  it('lời mời đang chờ: email và hạn theo giờ Việt Nam; hộp "Hủy" nêu email và việc Owner vẫn là Owner', () => {
    expect(pendingTransferView(transfer, NOW)).toEqual({
      status: 'Đang chờ nhận',
      email: 'binh@vidu.vn',
      expires: 'Hết hạn lúc 10:00 14/12/2026 (giờ Việt Nam)',
      emailStatus: { state: 'sent', note: null, canResend: false },
    });
    // Mốc UTC vẫn hiện theo giờ Việt Nam.
    expect(pendingTransferView({ ...transfer, expiresAt: '2026-12-14T20:30:00Z' }, NOW).expires).toBe(
      'Hết hạn lúc 03:30 15/12/2026 (giờ Việt Nam)',
    );
    // Story 10.5-c: email chưa gửi được. Trong 2 phút đầu là đang gửi; sau đó có "Gửi lại".
    const unsent = { ...transfer, emailSentAt: null };
    expect(pendingTransferView(unsent, new Date('2026-12-07T10:01:59+07:00'))).toMatchObject({
      status: 'Đang gửi email…',
      emailStatus: { state: 'sending', canResend: false },
    });
    expect(pendingTransferView(unsent, NOW)).toMatchObject({
      status: 'Chưa gửi được email.',
      emailStatus: { state: 'failed', canResend: true },
    });
    expect(pendingTransferView(unsent, NOW, NOW.getTime() - 30_000).emailStatus.state).toBe('sending');
    expect(transferCreatedToast('binh@vidu.vn')).toBe(
      'Đã tạo lời mời nhận quyền Owner cho binh@vidu.vn. Email đang được gửi.',
    );
    expect(cancelTransferDialog(transfer)).toEqual({
      title: 'Hủy lời mời chuyển quyền?',
      description: 'Link đã gửi tới binh@vidu.vn sẽ hết dùng. Bạn vẫn là Owner.',
    });
  });

  it('lỗi mời: email sai dạng và email của chính mình hiện tại ô email', () => {
    const invalid = apiError(ErrorCode.VALIDATION_FAILED, 'x', { issues: [{ path: 'email', message: 'Invalid' }] }, 400);
    expect(transferInviteFailure(invalid)).toEqual({ at: 'email', message: TRANSFER_EMAIL_INVALID });
    expect(transferInviteFailure(apiError(ErrorCode.OWNERSHIP_TRANSFER_SELF))).toEqual({
      at: 'email',
      message: 'Đây là email của bạn. Bạn đang là Owner của BTC.',
    });
  });

  it('lỗi mời: tên BTC không khớp hiện tại ô gõ tên; hạn mức là banner cảnh báo với câu của api; còn lại banner lỗi', () => {
    expect(transferInviteFailure(apiError(ErrorCode.OWNERSHIP_TRANSFER_NAME_MISMATCH, 'x', null, 422)).at).toBe('name');
    expect(transferInviteFailure(apiError(ErrorCode.OWNERSHIP_TRANSFER_LIMIT_REACHED, 'Tối đa 5 lời mời.', null, 429))).toEqual({
      at: 'banner',
      tone: 'warning',
      title: 'Đã đạt giới hạn lời mời',
      message: 'Tối đa 5 lời mời.',
    });
    // Lỗi kiểm dữ liệu không thuộc ô email (vd. `organizationName`) không bị gán nhầm vào ô email.
    const other = apiError(ErrorCode.VALIDATION_FAILED, 'Dữ liệu không hợp lệ.', { issues: [{ path: 'organizationName' }] }, 400);
    expect(transferInviteFailure(other)).toEqual({
      at: 'banner',
      tone: 'danger',
      title: 'Chưa gửi được lời mời',
      message: 'Dữ liệu không hợp lệ.',
    });
    expect(transferInviteFailure(new Error('mạng'))).toMatchObject({ at: 'banner', tone: 'danger' });
  });
});

describe('trang nhận quyền Owner', () => {
  it('màn xem trước: việc Owner quản lý, nhắc số điện thoại liên hệ, gợi ý đăng ký', () => {
    expect(acceptScope(ORG)).toBe(`Bạn sẽ quản lý tài khoản nhận tiền, Token và mọi Sự kiện của ${ORG}.`);
    expect(CONTACT_PHONE_REMINDER).toContain('Số điện thoại liên hệ của BTC');
    expect(SIGN_UP_HINT).toBe('Chưa có tài khoản? Đăng ký rồi mở lại link trong email.');
  });

  it('bốn trạng thái link, mỗi trạng thái một câu riêng', () => {
    const cases = [
      [ErrorCode.OWNERSHIP_TRANSFER_INVALID, 'invalid', 'Link nhận quyền Owner không đúng.'],
      [ErrorCode.OWNERSHIP_TRANSFER_EXPIRED, 'expired', 'Lời mời nhận quyền Owner đã hết hạn.'],
      [ErrorCode.OWNERSHIP_TRANSFER_USED, 'used', 'Lời mời nhận quyền Owner này đã được dùng.'],
      [ErrorCode.OWNERSHIP_TRANSFER_CANCELLED, 'cancelled', 'Lời mời nhận quyền Owner này đã bị hủy.'],
    ] as const;
    for (const [code, kind, title] of cases) {
      expect(transferLinkProblemOf(apiError(code))).toMatchObject({ kind, title });
      expect(transferLinkProblem(kind).title).toBe(title);
    }
    const titles = cases.map(([code]) => transferLinkProblemOf(apiError(code))!.title);
    expect(new Set(titles).size).toBe(4);
    const descriptions = cases.map(([code]) => transferLinkProblemOf(apiError(code))!.description);
    expect(new Set(descriptions).size).toBe(4);
  });

  it('lỗi không phải lỗi link → null (sai email, 401, mạng, lỗi lạ)', () => {
    for (const error of [
      apiError(ErrorCode.OWNERSHIP_TRANSFER_EMAIL_MISMATCH),
      apiError(ErrorCode.UNAUTHENTICATED, 'x', null, 401),
      apiError(ErrorCode.SERVICE_UNAVAILABLE, 'x', null, 503),
      new Error('mạng'),
      null,
    ]) {
      expect(transferLinkProblemOf(error)).toBeNull();
    }
  });
});
