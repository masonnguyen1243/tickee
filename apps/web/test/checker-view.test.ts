import { ErrorCode, type CheckerListItem } from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { GENERIC_ERROR } from '@/lib/api/message-of';
import {
  CHECKER_LEFT_BADGE,
  CHECKER_STATUS_BADGE,
  checkerDialogView,
  checkerName,
  checkerRowView,
  DELETED_ACCOUNT,
  EVENT_CANCELLED_NOTE,
  EVENT_ENDED_NOTE,
  ALL_ACCOUNTS_ASSIGNED,
  ASSIGN_CANCELLED_MESSAGE,
  ASSIGN_ENDED_MESSAGE,
  assignableViewOf,
  assignEventStaleMessage,
  CHECKER_ASSIGN_ENDED,
  isAssignableStale,
  isCheckerGone,
  NO_MEMBER_ACCOUNTS_ASK,
  isNoAccessError,
  isRestoreForbidden,
  NO_ACCESS_CODES,
  NO_CHECKERS,
  NO_LONGER_CHECKER,
  noAccessView,
  RESTORE_CANCELLED_MESSAGE,
  RESTORE_DISABLED_CANCELLED,
  RESTORE_DISABLED_ENDED,
  RESTORE_DISABLED_LEFT,
  RESTORE_ENDED_MESSAGE,
  restoreStaleMessage,
  type CheckerEventState,
} from '@/lib/checkin/checker-view';

/*
 * Khối "CTV soát vé" của tab Check-in và màn hết quyền của Màn quét (Story 5.6): nhãn hàng, nút và lý do tắt, hộp xác
 * nhận, phân loại lỗi.
 */

const checker = (overrides: Partial<CheckerListItem> = {}): CheckerListItem => ({
  id: '019a3b2c-0d00-7abc-8def-000000000001',
  name: 'Trần Thị Bình',
  email: 'binh@vidu.vn',
  phone: '0901234567',
  username: null,
  displayName: null,
  accountStatus: null,
  acceptedAt: '2026-11-22T10:04:00+07:00',
  status: 'active',
  revokedAt: null,
  left: false,
  accessEndsAt: '2026-11-30T22:00:00+07:00',
  expired: false,
  ...overrides,
});

const apiError = (code: ErrorCode, message = 'Câu của api.') => new ApiError(code, message, null, 403);

/** Sự kiện đang mở bán, chưa kết thúc. */
const OPEN: CheckerEventState = { cancelled: false, ended: false };
const ENDED: CheckerEventState = { cancelled: false, ended: true };
const CANCELLED: CheckerEventState = { cancelled: true, ended: false };

describe('checkerRowView', () => {
  it('CTV active có tên: tên, email ở dòng phụ, "Nhận lúc" giờ Việt Nam, "Đang hoạt động" success, "Thu hồi" bấm được', () => {
    expect(checkerRowView(checker(), OPEN, true)).toEqual({
      label: 'Trần Thị Bình',
      username: null,
      contact: 'binh@vidu.vn',
      accepted: 'Nhận lúc 10:04 22/11/2026',
      badge: { label: 'Đang hoạt động', tone: 'success' },
      action: 'revoke',
      actionLabel: 'Thu hồi',
      disabledReason: null,
    });
  });

  it('Tài khoản Thành viên (Story 11.3): tên hiển thị, tên đăng nhập, "Gán lúc", không email', () => {
    const view = checkerRowView(
      checker({ name: null, email: null, phone: null, username: 'an.nguyen', displayName: 'An Nguyễn' }),
      OPEN,
      false,
    );
    expect(view).toMatchObject({
      label: 'An Nguyễn',
      username: 'an.nguyen',
      contact: null,
      accepted: 'Gán lúc 10:04 22/11/2026',
    });
    expect(checkerName({ displayName: 'An Nguyễn', name: null, email: null, phone: null })).toBe('An Nguyễn');
  });

  it('Tài khoản Thành viên đang khóa: dòng active → "Tài khoản đã khóa" neutral; dòng revoked vẫn "Đã thu hồi"', () => {
    const locked = checker({ username: 'an.nguyen', displayName: 'An Nguyễn', accountStatus: 'disabled' });
    expect(checkerRowView(locked, OPEN, false).badge).toEqual({ label: 'Tài khoản đã khóa', tone: 'neutral' });
    expect(checkerRowView({ ...locked, status: 'revoked', revokedAt: '2026-11-23T08:00:00+07:00' }, OPEN, false).badge).toEqual(
      CHECKER_STATUS_BADGE.revoked,
    );
    expect(checkerRowView({ ...locked, accountStatus: 'active' }, OPEN, false).badge).toEqual(CHECKER_STATUS_BADGE.active);
  });

  it('ô gán người soát vé: BTC chưa có tài khoản (Owner / người quản lý CTV), đã gán hết, còn để chọn', () => {
    expect(assignableViewOf({ accounts: [], organizationHasAccounts: false }, true)).toEqual({ kind: 'no-accounts', owner: true });
    expect(assignableViewOf({ accounts: [], organizationHasAccounts: false }, false)).toEqual({
      kind: 'no-accounts',
      owner: false,
    });
    expect(assignableViewOf({ accounts: [], organizationHasAccounts: true }, false)).toEqual({ kind: 'all-assigned' });
    expect(assignableViewOf({ accounts: [{}], organizationHasAccounts: true }, false)).toEqual({ kind: 'pick' });
    expect(NO_MEMBER_ACCOUNTS_ASK).toBe('Nhờ BTC tạo tài khoản.');
    expect(ALL_ACCOUNTS_ASSIGNED).toBe('Mọi tài khoản của BTC đã có trong Sự kiện này.');
    expect(isAssignableStale(apiError(ErrorCode.EVENT_MEMBER_ASSIGNED))).toBe(true);
    expect(isAssignableStale(apiError(ErrorCode.MEMBER_ACCOUNT_NOT_FOUND))).toBe(true);
    expect(isAssignableStale(apiError(ErrorCode.EVENT_ALREADY_ENDED))).toBe(false);
    expect(assignEventStaleMessage(apiError(ErrorCode.EVENT_CANCELLED))).toBe(ASSIGN_CANCELLED_MESSAGE);
    expect(assignEventStaleMessage(apiError(ErrorCode.EVENT_ALREADY_ENDED))).toBe(ASSIGN_ENDED_MESSAGE);
    expect(assignEventStaleMessage(apiError(ErrorCode.EVENT_MEMBER_ASSIGNED))).toBeNull();
    expect(assignEventStaleMessage(new Error('x'))).toBeNull();
  });

  it('giờ nhận theo giờ Việt Nam dù api trả offset khác', () => {
    expect(checkerRowView(checker({ acceptedAt: '2026-11-22T03:04:00Z' }), OPEN, true).accepted).toBe(
      'Nhận lúc 10:04 22/11/2026',
    );
  });

  it('không có tên (tài khoản OTP): dòng chính là email, không lặp email ở dòng phụ', () => {
    const view = checkerRowView(checker({ name: null }), OPEN, true);
    expect(view.label).toBe('binh@vidu.vn');
    expect(view.contact).toBeNull();
  });

  it('không có email: tên ở dòng chính, số điện thoại ở dòng phụ; không tên không email: số điện thoại ở dòng chính', () => {
    const named = checkerRowView(checker({ email: null }), OPEN, true);
    expect(named.label).toBe('Trần Thị Bình');
    expect(named.contact).toBe('0901234567');
    const bare = checkerRowView(checker({ name: null, email: null }), OPEN, true);
    expect(bare.label).toBe('0901234567');
    expect(bare.contact).toBeNull();
  });

  it('tài khoản không còn: "Tài khoản đã xóa", không email', () => {
    const view = checkerRowView(checker({ name: null, email: null, phone: null }), OPEN, true);
    expect(view.label).toBe(DELETED_ACCOUNT);
    expect(DELETED_ACCOUNT).toBe('Tài khoản đã xóa');
    expect(view.contact).toBeNull();
  });

  it('CTV đã thu hồi: "Đã thu hồi" neutral, "Khôi phục"; Sự kiện đã kết thúc → tắt kèm lý do', () => {
    const revoked = checker({ status: 'revoked', revokedAt: '2026-11-23T08:00:00+07:00' });
    expect(checkerRowView(revoked, OPEN, true)).toMatchObject({
      badge: { label: 'Đã thu hồi', tone: 'neutral' },
      action: 'restore',
      actionLabel: 'Khôi phục',
      disabledReason: null,
    });
    expect(checkerRowView(revoked, ENDED, true).disabledReason).toBe(RESTORE_DISABLED_ENDED);
    expect(RESTORE_DISABLED_ENDED).toBe('Sự kiện đã kết thúc');
  });

  it('Story 11.4: dòng đang hoạt động đã hết quyền → badge neutral "Hết quyền"', () => {
    expect(checkerRowView(checker({ expired: true }), ENDED, true).badge).toEqual({ label: 'Hết quyền', tone: 'neutral' });
    expect(checkerRowView(checker({ status: 'revoked', expired: true }), ENDED, true).badge.label).toBe('Đã thu hồi');
    expect(CHECKER_ASSIGN_ENDED).toBe('Sự kiện đã kết thúc — không gán thêm người soát vé.');
  });

  it('EVENT_ACCESS_EXPIRED: màn hết quyền như Sự kiện đã kết thúc', () => {
    expect(noAccessView(apiError(ErrorCode.EVENT_ACCESS_EXPIRED))).toEqual({
      title: 'Bạn không còn quyền soát vé cho Sự kiện này.',
      description: 'Sự kiện đã kết thúc.',
    });
  });

  it('Sự kiện đã kết thúc: "Thu hồi" vẫn bấm được', () => {
    expect(checkerRowView(checker(), ENDED, true)).toMatchObject({ action: 'revoke', disabledReason: null });
  });

  it('Sự kiện đã hủy (Story 7.1): "Khôi phục" tắt với lý do "Sự kiện đã hủy", thắng "đã kết thúc"; "Thu hồi" vẫn bấm được', () => {
    const revoked = checker({ status: 'revoked', revokedAt: '2026-11-23T08:00:00+07:00' });
    expect(checkerRowView(revoked, CANCELLED, true)).toMatchObject({ action: 'restore', disabledReason: 'Sự kiện đã hủy' });
    expect(RESTORE_DISABLED_CANCELLED).toBe('Sự kiện đã hủy');
    expect(checkerRowView(revoked, { cancelled: true, ended: true }, true).disabledReason).toBe(RESTORE_DISABLED_CANCELLED);
    expect(checkerRowView(checker(), CANCELLED, true)).toMatchObject({ action: 'revoke', disabledReason: null });
  });

  it('CTV tự rời (left): "Đã rời" neutral; người không phải Owner → "Khôi phục" tắt kèm lý do; Owner bấm được', () => {
    const left = checker({ status: 'revoked', revokedAt: '2026-11-23T08:00:00+07:00', left: true });
    expect(checkerRowView(left, OPEN, false)).toMatchObject({
      badge: { label: 'Đã rời', tone: 'neutral' },
      action: 'restore',
      actionLabel: 'Khôi phục',
      disabledReason: 'Người này đã tự rời. Chỉ Owner khôi phục được.',
    });
    expect(RESTORE_DISABLED_LEFT).toBe('Người này đã tự rời. Chỉ Owner khôi phục được.');
    expect(CHECKER_LEFT_BADGE).toEqual({ label: 'Đã rời', tone: 'neutral' });
    expect(checkerRowView(left, OPEN, true)).toMatchObject({
      badge: { label: 'Đã rời', tone: 'neutral' },
      action: 'restore',
      disabledReason: null,
    });
  });

  it('CTV tự rời, Sự kiện đã hủy hoặc đã kết thúc: lý do của Sự kiện thắng, với cả Owner', () => {
    const left = checker({ status: 'revoked', revokedAt: '2026-11-23T08:00:00+07:00', left: true });
    for (const owner of [true, false]) {
      expect(checkerRowView(left, ENDED, owner).disabledReason).toBe(RESTORE_DISABLED_ENDED);
      expect(checkerRowView(left, CANCELLED, owner).disabledReason).toBe(RESTORE_DISABLED_CANCELLED);
      expect(checkerRowView(left, ENDED, owner).badge.label).toBe('Đã rời');
    }
  });

  it('dòng do người khác thu hồi (left false): người không phải Owner vẫn khôi phục được', () => {
    const revoked = checker({ status: 'revoked', revokedAt: '2026-11-23T08:00:00+07:00' });
    expect(checkerRowView(revoked, OPEN, false)).toMatchObject({
      badge: { label: 'Đã thu hồi', tone: 'neutral' },
      disabledReason: null,
    });
    expect(checkerRowView(checker(), OPEN, false)).toMatchObject({ action: 'revoke', disabledReason: null });
  });

  it('isRestoreForbidden: chỉ 403 FORBIDDEN_ROLE của "Khôi phục"', () => {
    expect(isRestoreForbidden('restore', apiError(ErrorCode.FORBIDDEN_ROLE))).toBe(true);
    expect(isRestoreForbidden('revoke', apiError(ErrorCode.FORBIDDEN_ROLE))).toBe(false);
    expect(isRestoreForbidden('restore', apiError(ErrorCode.NOT_FOUND))).toBe(false);
    expect(isRestoreForbidden('restore', new Error('mạng'))).toBe(false);
  });

  it('nhãn trạng thái và câu danh sách trống', () => {
    expect(CHECKER_STATUS_BADGE).toEqual({
      active: { label: 'Đang hoạt động', tone: 'success' },
      revoked: { label: 'Đã thu hồi', tone: 'neutral' },
    });
    expect(NO_CHECKERS).toBe('Chưa có người soát vé nào.');
  });
});

describe('checkerName và checkerDialogView', () => {
  it('tên gọi: tên, không có thì email, rồi số điện thoại, tài khoản không còn thì "CTV này"', () => {
    expect(checkerName(checker())).toBe('Trần Thị Bình');
    expect(checkerName(checker({ name: null }))).toBe('binh@vidu.vn');
    expect(checkerName(checker({ name: null, email: null }))).toBe('0901234567');
    expect(checkerName(checker({ name: null, email: null, phone: null }))).toBe('CTV này');
  });

  it('thu hồi: tiêu đề, hậu quả, nút destructive "Thu hồi", toast', () => {
    expect(checkerDialogView('revoke', 'Bình')).toEqual({
      title: 'Thu hồi quyền soát vé của Bình?',
      description:
        'Bình không quét hay tra tay được nữa, có hiệu lực từ lượt quét kế tiếp. Bạn có thể khôi phục sau.',
      confirmLabel: 'Thu hồi',
      confirmVariant: 'destructive',
      failureTitle: 'Chưa thu hồi được',
      success: 'Đã thu hồi quyền soát vé của Bình.',
    });
  });

  it('khôi phục: tiêu đề, hậu quả, nút primary-on-light "Khôi phục", toast', () => {
    expect(checkerDialogView('restore', 'Bình')).toEqual({
      title: 'Khôi phục quyền soát vé cho Bình?',
      description: 'Bình quét và tra tay lại được cho Sự kiện này tới khi Sự kiện kết thúc.',
      confirmLabel: 'Khôi phục',
      confirmVariant: 'primary-on-light',
      failureTitle: 'Chưa khôi phục được',
      success: 'Đã khôi phục quyền soát vé cho Bình.',
    });
  });

  it('phân loại lỗi: 404 (CTV hay Sự kiện không còn); 409 EVENT_ALREADY_ENDED và EVENT_CANCELLED đi đường toast + tải lại', () => {
    expect(isCheckerGone(apiError(ErrorCode.NOT_FOUND))).toBe(true);
    expect(isCheckerGone(apiError(ErrorCode.EVENT_NOT_FOUND))).toBe(true);
    expect(isCheckerGone(apiError(ErrorCode.EVENT_MEMBER_NOT_SCANNER))).toBe(true);
    expect(isCheckerGone(apiError(ErrorCode.MEMBER_ACCOUNT_NOT_FOUND))).toBe(true);
    expect(isCheckerGone(apiError(ErrorCode.EVENT_ALREADY_ENDED))).toBe(false);
    expect(isCheckerGone(new Error('x'))).toBe(false);
    expect(restoreStaleMessage(apiError(ErrorCode.EVENT_ALREADY_ENDED))).toBe(RESTORE_ENDED_MESSAGE);
    expect(RESTORE_ENDED_MESSAGE).toBe('Sự kiện đã kết thúc, không khôi phục được CTV. Đã tải lại.');
    expect(restoreStaleMessage(apiError(ErrorCode.EVENT_CANCELLED))).toBe(RESTORE_CANCELLED_MESSAGE);
    expect(RESTORE_CANCELLED_MESSAGE).toBe('Sự kiện đã hủy, không khôi phục được CTV. Đã tải lại.');
    expect(restoreStaleMessage(apiError(ErrorCode.EVENT_ACCESS_WINDOW_CLOSED))).toBe(
      'Sự kiện đã quá thời hạn cấp quyền này. Đã tải lại.',
    );
    expect(assignEventStaleMessage(apiError(ErrorCode.EVENT_ACCESS_WINDOW_CLOSED))).toBe(
      'Sự kiện đã quá thời hạn cấp quyền này. Đã tải lại.',
    );
    expect(restoreStaleMessage(apiError(ErrorCode.NOT_FOUND))).toBeNull();
    expect(restoreStaleMessage(new Error('x'))).toBeNull();
  });
});

describe('màn hết quyền của Màn quét', () => {
  it('NOT_A_MEMBER, EVENT_ACCESS_REVOKED, EVENT_ENDED, CHECKIN_EVENT_CANCELLED, FORBIDDEN_ROLE là lỗi hết quyền; mã khác, lỗi không phải ApiError thì không', () => {
    const codes = [
      ErrorCode.NOT_A_MEMBER,
      ErrorCode.EVENT_ACCESS_REVOKED,
      ErrorCode.EVENT_ENDED,
      ErrorCode.CHECKIN_EVENT_CANCELLED,
      ErrorCode.FORBIDDEN_ROLE,
      ErrorCode.EVENT_ACCESS_EXPIRED,
    ];
    expect([...NO_ACCESS_CODES].sort()).toEqual([...codes].sort());
    for (const code of codes) {
      expect(isNoAccessError(apiError(code)), code).toBe(true);
    }
    for (const code of [ErrorCode.UNAUTHENTICATED, ErrorCode.INTERNAL_ERROR]) {
      expect(isNoAccessError(apiError(code)), code).toBe(false);
    }
    expect(isNoAccessError(new Error('x'))).toBe(false);
  });

  it('EVENT_ENDED: tiêu đề cố định kèm "Sự kiện đã kết thúc."', () => {
    expect(noAccessView(apiError(ErrorCode.EVENT_ENDED, 'Câu khác'))).toEqual({
      title: 'Bạn không còn quyền soát vé cho Sự kiện này.',
      description: 'Sự kiện đã kết thúc.',
    });
    expect(NO_LONGER_CHECKER).toBe('Bạn không còn quyền soát vé cho Sự kiện này.');
    expect(EVENT_ENDED_NOTE).toBe('Sự kiện đã kết thúc.');
  });

  it('CHECKIN_EVENT_CANCELLED (Story 7.1): tiêu đề cố định kèm "Sự kiện đã hủy."', () => {
    expect(noAccessView(apiError(ErrorCode.CHECKIN_EVENT_CANCELLED, 'Câu khác'))).toEqual({
      title: 'Bạn không còn quyền soát vé cho Sự kiện này.',
      description: 'Sự kiện đã hủy.',
    });
    expect(EVENT_CANCELLED_NOTE).toBe('Sự kiện đã hủy.');
  });

  it('FORBIDDEN_ROLE (Story 10.4): thành viên thiếu quyền Soát vé thấy câu cố định, không phải câu chung của api', () => {
    expect(noAccessView(apiError(ErrorCode.FORBIDDEN_ROLE, 'Bạn không có quyền thực hiện thao tác này.'))).toEqual({
      title: 'Bạn chưa có quyền Soát vé ở Sự kiện này.',
      description: 'Nhờ BTC cấp thêm quyền.',
    });
  });

  it('EVENT_ACCESS_REVOKED, NOT_A_MEMBER: câu của api, không dòng mô tả', () => {
    const revoked = 'Bạn không còn quyền ở Sự kiện này.';
    expect(noAccessView(apiError(ErrorCode.EVENT_ACCESS_REVOKED, revoked))).toEqual({ title: revoked, description: null });
    const notMember = 'Bạn không có quyền ở Sự kiện này.';
    expect(noAccessView(apiError(ErrorCode.NOT_A_MEMBER, notMember))).toEqual({ title: notMember, description: null });
    expect(noAccessView(new Error('x'))).toEqual({ title: GENERIC_ERROR, description: null });
  });
});
