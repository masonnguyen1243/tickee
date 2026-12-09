import { describe, expect, it } from 'vitest';
import { ErrorCode } from '../src/errors.js';
import {
  JobQueue,
  OwnershipTransferredPayload,
  OwnershipTransferStartedPayload,
  SendOwnershipTransferInvitationPayload,
} from '../src/jobs.js';
import {
  AcceptedOwnershipTransfer,
  InviteOwnershipTransferRequest,
  organizationNameConfirmed,
  OWNERSHIP_TRANSFER_ACCEPT_API_PATH,
  OWNERSHIP_TRANSFER_DAILY_LIMIT,
  OWNERSHIP_TRANSFER_PATH,
  OWNERSHIP_TRANSFER_PREVIEW_API_PATH,
  OWNERSHIP_TRANSFER_TTL_DAYS,
  ownershipTransferApiPath,
  ownershipTransferCancelApiPath,
  OwnershipTransferPreview,
  OwnershipTransferResponse,
  OwnershipTransferTokenRequest,
  ownershipTransferUrl,
} from '../src/organizer.js';

describe('chuyển quyền Owner (Story 10.5-a)', () => {
  it('hằng và đường dẫn', () => {
    expect(OWNERSHIP_TRANSFER_PATH).toBe('/nhan-quyen-owner');
    expect(OWNERSHIP_TRANSFER_TTL_DAYS).toBe(7);
    expect(OWNERSHIP_TRANSFER_DAILY_LIMIT).toBe(5);
    expect(ownershipTransferUrl('https://tickee.vn/', 'abc')).toBe('https://tickee.vn/nhan-quyen-owner#abc');
    expect(ownershipTransferApiPath('o 1')).toBe('/orgs/o%201/ownership-transfer');
    expect(ownershipTransferCancelApiPath('o1')).toBe('/orgs/o1/ownership-transfer/cancel');
    expect(OWNERSHIP_TRANSFER_PREVIEW_API_PATH).toBe('/ownership-transfers/preview');
    expect(OWNERSHIP_TRANSFER_ACCEPT_API_PATH).toBe('/ownership-transfers/accept');
  });

  it('InviteOwnershipTransferRequest chuẩn hóa email, đòi tên BTC gõ lại', () => {
    expect(InviteOwnershipTransferRequest.parse({ email: '  An@Vidu.VN ', organizationName: ' BTC ' })).toEqual({
      email: 'an@vidu.vn',
      organizationName: ' BTC ',
    });
    expect(InviteOwnershipTransferRequest.safeParse({ email: 'an@vidu.vn' }).success).toBe(false);
    expect(InviteOwnershipTransferRequest.safeParse({ email: 'an@vidu.vn', organizationName: '' }).success).toBe(false);
    expect(InviteOwnershipTransferRequest.safeParse({ email: 'khong-phai-email', organizationName: 'BTC' }).success).toBe(false);
  });

  it('organizationNameConfirmed so sau trim + NFC, phân biệt hoa thường', () => {
    const name = 'Đêm Nhạc Sài Gòn';
    expect(organizationNameConfirmed(name, name)).toBe(true);
    expect(organizationNameConfirmed(`  ${name}\n`, name)).toBe(true);
    expect(name.normalize('NFD')).not.toBe(name);
    expect(organizationNameConfirmed(name.normalize('NFD'), name)).toBe(true);
    expect(organizationNameConfirmed(name, name.normalize('NFD'))).toBe(true);
    expect(organizationNameConfirmed(name.toLowerCase(), name)).toBe(false);
    expect(organizationNameConfirmed('Đêm Nhạc Sài  Gòn', name)).toBe(false);
    expect(organizationNameConfirmed('', name)).toBe(false);
  });

  it('response: lời mời đang chờ hoặc null; xem trước có emailMatches null khi ẩn danh; nhận trả organizationId', () => {
    expect(OwnershipTransferResponse.parse({ transfer: null })).toEqual({ transfer: null });
    const transfer = {
      id: '019a3b2c-0000-7abc-8def-0123456789ab',
      email: 'an@vidu.vn',
      expiresAt: '2026-12-14T10:00:00+07:00',
      // Story 10.5-c: lúc mời và trạng thái gửi email.
      createdAt: '2026-12-07T10:00:00+07:00',
      emailSentAt: null as string | null,
    };
    expect(OwnershipTransferResponse.parse({ transfer })).toEqual({ transfer });
    const sent = { ...transfer, emailSentAt: '2026-12-07T10:00:03+07:00' };
    expect(OwnershipTransferResponse.parse({ transfer: sent })).toEqual({ transfer: sent });
    const { emailSentAt: _sent, ...withoutSent } = transfer;
    expect(OwnershipTransferResponse.safeParse({ transfer: withoutSent }).success).toBe(false);
    expect(OwnershipTransferResponse.safeParse({}).success).toBe(false);
    expect(
      OwnershipTransferPreview.parse({ organizationName: 'BTC', maskedEmail: 'a***@vidu.vn', emailMatches: null }).emailMatches,
    ).toBeNull();
    expect(AcceptedOwnershipTransfer.safeParse({ organizationId: 'x' }).success).toBe(false);
    expect(OwnershipTransferTokenRequest.safeParse({ token: '' }).success).toBe(false);
    expect(OwnershipTransferTokenRequest.safeParse({ token: 'A'.repeat(257) }).success).toBe(false);
    expect(OwnershipTransferTokenRequest.safeParse({ token: 'A'.repeat(22) }).success).toBe(true);
  });

  it('mã lỗi và queue mới; payload job không có email hay token', () => {
    for (const code of [
      'OWNERSHIP_TRANSFER_NAME_MISMATCH',
      'OWNERSHIP_TRANSFER_SELF',
      'OWNERSHIP_TRANSFER_LIMIT_REACHED',
      'OWNERSHIP_TRANSFER_INVALID',
      'OWNERSHIP_TRANSFER_EXPIRED',
      'OWNERSHIP_TRANSFER_USED',
      'OWNERSHIP_TRANSFER_CANCELLED',
      'OWNERSHIP_TRANSFER_EMAIL_MISMATCH',
    ]) {
      expect(Object.values(ErrorCode)).toContain(code);
    }
    expect(JobQueue.ORGANIZER_SEND_OWNERSHIP_TRANSFER_INVITATION).toBe('organizer.send-ownership-transfer-invitation');
    expect(JobQueue.ORGANIZER_SEND_OWNERSHIP_TRANSFER_INVITATION_DEAD_LETTER).toBe(
      'organizer.send-ownership-transfer-invitation.dead-letter',
    );
    expect(JobQueue.ORGANIZER_NOTIFY_OWNERSHIP_TRANSFERRED).toBe('organizer.notify-ownership-transferred');
    expect(JobQueue.ORGANIZER_NOTIFY_OWNERSHIP_TRANSFERRED_DEAD_LETTER).toBe(
      'organizer.notify-ownership-transferred.dead-letter',
    );
    expect(Object.keys(SendOwnershipTransferInvitationPayload.shape)).toEqual(['transferId']);
    expect(JobQueue.ORGANIZER_NOTIFY_OWNERSHIP_TRANSFER_STARTED).toBe('organizer.notify-ownership-transfer-started');
    expect(JobQueue.ORGANIZER_NOTIFY_OWNERSHIP_TRANSFER_STARTED_DEAD_LETTER).toBe(
      'organizer.notify-ownership-transfer-started.dead-letter',
    );
    expect(Object.keys(OwnershipTransferStartedPayload.shape)).toEqual(['transferId']);
    expect(Object.keys(OwnershipTransferredPayload.shape).sort()).toEqual([
      'newOwnerUserId',
      'organizationId',
      'previousOwnerUserId',
      'recipientUserId',
    ]);
  });
});
