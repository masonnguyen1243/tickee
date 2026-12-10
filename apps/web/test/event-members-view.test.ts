import { ErrorCode, EVENT_PERMISSION_PRESETS, type EventMember } from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { ACCESS_WINDOW_CLOSED_MESSAGE, ACCESS_WINDOW_CLOSED_NOTE, PERMISSION_LOCKED_REASON } from '@/lib/organizer/event-access-window';
import {
  ASSIGN_ACCOUNT_GONE,
  assignedMemberIdOf,
  assignedToast,
  assignFailure,
  assignOptionsOf,
  assignStateOf,
  DEFAULT_SELECTION,
  needsGroupReauth,
  validationFieldOf,
  isEventStale,
  isGone,
  losesEventEdit,
  MEMBER_GONE_MESSAGE,
  MEMBER_REVOKED_MESSAGE,
  memberDialogView,
  memberName,
  memberRowView,
  memberStaleMessage,
  NO_EVENT_MEMBERS,
  PERMISSIONS_REQUIRED,
  permissionsOf,
  permissionSummary,
  addsLockedPermission,
  defaultSelectionOf,
  permissionLockOf,
  WINDOW_CLOSED_STALE_MESSAGE,
  samePermissions,
  selectionOf,
  toggleOption,
  type MemberEventState,
} from '@/lib/organizer/event-members-view';

/* Tab "Thành viên" của Sự kiện (Story 10.2, 11.3): chọn quyền, form gán, hàng thành viên, hộp xác nhận, phân loại lỗi. */

const MANAGER = [...EVENT_PERMISSION_PRESETS.manager];
const SCANNER = [...EVENT_PERMISSION_PRESETS.scanner];

const member = (overrides: Partial<EventMember> = {}): EventMember => ({
  id: '019a3b2c-0d00-7abc-8def-000000000001',
  name: 'Trần Thị Bình',
  email: 'binh@vidu.vn',
  phone: '0901234567',
  username: null,
  displayName: null,
  accountStatus: null,
  permissions: MANAGER,
  invitedVia: 'email',
  joinedAt: '2026-12-06T10:04:00+07:00',
  status: 'active',
  left: false,
  accessEndsAt: '2027-01-05T22:00:00+07:00',
  expired: false,
  ...overrides,
});

const apiError = (code: ErrorCode, message = 'Câu của api.', status = 409) => new ApiError(code, message, null, status);
/** `400 VALIDATION_FAILED` của api với `details.issues` ở các `paths`. */
const validation = (...paths: string[]) =>
  new ApiError(ErrorCode.VALIDATION_FAILED, 'Yêu cầu không hợp lệ.', { issues: paths.map((path) => ({ path, code: 'custom' })) }, 400);

const OPEN: MemberEventState = { phase: 'open' };
const ENDED: MemberEventState = { phase: 'ended' };
const CLOSED: MemberEventState = { phase: 'closed' };

describe('chọn quyền', () => {
  it('mặc định bộ "Quản lý Sự kiện" → mọi quyền; "Soát vé" → hai quyền checkin', () => {
    expect(permissionsOf(DEFAULT_SELECTION)).toEqual(MANAGER);
    expect(permissionsOf({ bundle: 'scanner', custom: [] }).sort()).toEqual([...SCANNER].sort());
  });

  it('"Tùy chọn": chưa tích gì → rỗng; ô "Soát vé" cấp cả hai quyền checkin; thứ tự theo khai báo, không trùng', () => {
    const empty = { bundle: 'custom', custom: [] } as const;
    expect(permissionsOf(empty)).toEqual([]);
    const picked = toggleOption(toggleOption(toggleOption(empty, 'checkin', true), 'orders.view', true), 'checkin', true);
    expect(permissionsOf(picked)).toEqual(['orders.view', 'checkin.scan', 'checkin.lookup']);
    expect(permissionsOf(toggleOption(picked, 'checkin', false))).toEqual(['orders.view']);
  });

  it('các mục đã tích giữ nguyên khi chuyển sang bộ khác rồi quay lại', () => {
    const custom = toggleOption({ bundle: 'custom', custom: [] }, 'event.edit', true);
    const back = { ...{ ...custom, bundle: 'manager' as const }, bundle: 'custom' as const };
    expect(permissionsOf(back)).toEqual(['event.edit']);
  });

  it('selectionOf: suy bộ và các mục từ tập quyền đang có', () => {
    expect(selectionOf(MANAGER).bundle).toBe('manager');
    expect(selectionOf(SCANNER)).toEqual({ bundle: 'scanner', custom: ['checkin'] });
    expect(selectionOf(['orders.view', 'event.edit'])).toEqual({ bundle: 'custom', custom: ['event.edit', 'orders.view'] });
    // Vòng tròn: lựa chọn suy ra trả lại đúng tập quyền.
    expect(samePermissions(permissionsOf(selectionOf(['orders.view', 'checkin.lookup', 'checkin.scan'])), [
      'checkin.scan',
      'checkin.lookup',
      'orders.view',
    ])).toBe(true);
  });

  it('permissionSummary: đủ quyền → "Quản lý Sự kiện"; còn lại liệt kê nhãn, "Soát vé" là một nhãn', () => {
    expect(permissionSummary(MANAGER)).toEqual(['Quản lý Sự kiện']);
    expect(permissionSummary(SCANNER)).toEqual(['Soát vé']);
    expect(permissionSummary(['checkin.lookup', 'checkin.scan', 'orders.view'])).toEqual(['Xem Đơn', 'Soát vé']);
  });

  it('losesEventEdit chỉ đúng khi tập cũ có và tập mới không có "Sửa Sự kiện"', () => {
    expect(losesEventEdit(MANAGER, ['orders.view'])).toBe(true);
    expect(losesEventEdit(MANAGER, ['event.edit'])).toBe(false);
    expect(losesEventEdit(['orders.view'], SCANNER)).toBe(false);
  });
});

describe('memberRowView', () => {
  const assigned = (overrides: Partial<EventMember> = {}) =>
    member({
      name: null,
      email: null,
      phone: null,
      username: 'binh.tran',
      displayName: 'Bình Trần',
      accountStatus: 'active',
      invitedVia: 'assigned',
      ...overrides,
    });

  it('Tài khoản Thành viên active: tên hiển thị, tên đăng nhập, quyền, "Gán lúc", không badge, "Sửa quyền" và "Thu hồi"', () => {
    expect(memberRowView(assigned(), OPEN)).toEqual({
      label: 'Bình Trần',
      username: 'binh.tran',
      contact: null,
      permissions: ['Quản lý Sự kiện'],
      joined: 'Gán lúc 10:04 06/12/2026',
      badge: null,
      accessUntil: null,
      canEdit: true,
      action: 'revoke',
      actionLabel: 'Thu hồi',
      disabledReason: null,
    });
    expect(memberName(assigned())).toBe('Bình Trần');
  });

  it('tài khoản đã khóa: "Tài khoản đã khóa" neutral; dòng đã thu hồi vẫn hiện "Đã thu hồi"', () => {
    expect(memberRowView(assigned({ accountStatus: 'disabled' }), OPEN).badge).toEqual({
      label: 'Tài khoản đã khóa',
      tone: 'neutral',
    });
    expect(memberRowView(assigned({ accountStatus: 'disabled', status: 'revoked' }), OPEN).badge?.label).toBe('Đã thu hồi');
  });

  it('Tài khoản Tickee cũ: tên + email dòng phụ; không tên → email; không email → số điện thoại; không còn → "Tài khoản đã xóa"', () => {
    expect(memberRowView(member(), OPEN)).toMatchObject({
      label: 'Trần Thị Bình',
      username: null,
      contact: 'binh@vidu.vn',
      joined: 'Lời mời email · Nhận lúc 10:04 06/12/2026',
      badge: null,
    });
    expect(memberRowView(member({ name: null }), OPEN)).toMatchObject({ label: 'binh@vidu.vn', contact: null });
    expect(memberRowView(member({ name: null, email: null, invitedVia: 'link' }), OPEN)).toMatchObject({
      label: '0901234567',
      joined: 'Link soát vé · Nhận lúc 10:04 06/12/2026',
    });
    expect(memberRowView(member({ name: null, email: null, phone: null }), OPEN).label).toBe('Tài khoản đã xóa');
    expect(memberName(member({ name: null, email: null, phone: null }))).toBe('thành viên này');
  });

  it('revoked: không "Sửa quyền", "Khôi phục"; tắt khi dòng có quyền đã hết (Story 11.4)', () => {
    const revoked = member({ status: 'revoked' });
    expect(memberRowView(member({ status: 'revoked', left: true }), OPEN)).toMatchObject({
      badge: { label: 'Đã rời', tone: 'neutral' },
      canEdit: false,
      action: 'restore',
      actionLabel: 'Khôi phục',
      disabledReason: null,
    });
    expect(memberRowView(member({ status: 'active', left: true }), OPEN).badge).toBeNull();
    // Bộ "Quản lý Sự kiện" có quyền Soát vé, đã hết ở mốc kết thúc: khôi phục bị từ chối như api.
    expect(memberRowView(revoked, ENDED)).toMatchObject({
      badge: { label: 'Đã thu hồi', tone: 'neutral' },
      canEdit: false,
      action: 'restore',
      actionLabel: 'Khôi phục',
      disabledReason: ACCESS_WINDOW_CLOSED_MESSAGE,
    });
    const scanner = member({ status: 'revoked', permissions: SCANNER });
    expect(memberRowView(scanner, OPEN).disabledReason).toBeNull();
    expect(memberRowView(scanner, ENDED).disabledReason).toBe(ACCESS_WINDOW_CLOSED_MESSAGE);
    const viewer = member({ status: 'revoked', permissions: ['orders.view', 'checkers.manage'] });
    expect(memberRowView(viewer, ENDED).disabledReason).toBeNull();
    expect(memberRowView(viewer, CLOSED).disabledReason).toBe(ACCESS_WINDOW_CLOSED_MESSAGE);
    expect(memberRowView(member({ permissions: SCANNER }), ENDED).disabledReason).toBeNull();
  });

  it('Story 11.4: "Còn quyền tới {ngày}" khi Sự kiện đã kết thúc; dòng hết mọi quyền → badge neutral "Hết quyền"', () => {
    expect(memberRowView(member(), OPEN).accessUntil).toBeNull();
    expect(memberRowView(member(), ENDED).accessUntil).toBe('Còn quyền tới 05/01/2027');
    const expired = memberRowView(member({ permissions: SCANNER, expired: true }), ENDED);
    expect(expired.badge).toEqual({ label: 'Hết quyền', tone: 'neutral' });
    expect(expired.accessUntil).toBeNull();
    expect(memberRowView(member({ status: 'revoked', expired: true }), ENDED).badge?.label).toBe('Đã thu hồi');
  });

  it('Story 11.4: khóa ô chọn quyền theo pha; mặc định "Tùy chọn" sau mốc kết thúc', () => {
    expect(permissionLockOf('open')).toBeNull();
    expect(defaultSelectionOf('open')).toEqual(DEFAULT_SELECTION);
    expect(defaultSelectionOf('ended')).toEqual({ bundle: 'custom', custom: [] });
    const ended = permissionLockOf('ended')!;
    expect(ended.reason).toBe(PERMISSION_LOCKED_REASON);
    expect(addsLockedPermission(SCANNER, ended)).toBe(true);
    expect(addsLockedPermission(['checkers.manage'], ended)).toBe(true);
    expect(addsLockedPermission(['orders.view', 'event.edit'], ended)).toBe(false);
    // Quyền đang có không tính là cấp thêm (hộp "Sửa quyền").
    expect(addsLockedPermission(SCANNER, permissionLockOf('ended', SCANNER))).toBe(false);
    const closed = permissionLockOf('closed')!;
    expect(closed.reason).toBe(ACCESS_WINDOW_CLOSED_NOTE);
    expect(addsLockedPermission(['orders.view'], closed)).toBe(true);
  });
});

describe('form gán và hộp xác nhận', () => {
  const accounts = [
    { username: 'an.nguyen', displayName: 'An Nguyễn', status: 'active' as const },
    { username: 'binh.tran', displayName: 'Bình Trần', status: 'disabled' as const },
    { username: 'chi.le', displayName: 'Chi Lê', status: 'sign_in_locked' as const },
  ];
  const rows = [
    member({ id: 'm-1', username: 'an.nguyen', displayName: 'An Nguyễn', permissions: SCANNER }),
    member({ id: 'm-2', username: 'binh.tran', displayName: 'Bình Trần', status: 'revoked' }),
  ];

  it('mỗi tài khoản: "Đã gán · {bộ quyền}", "Đã thu hồi" hoặc không chữ phụ; chỉ tài khoản Owner khóa có "Đã khóa"', () => {
    expect(assignOptionsOf(accounts, rows)).toEqual([
      { username: 'an.nguyen', displayName: 'An Nguyễn', hint: 'Đã gán · Soát vé', locked: false },
      { username: 'binh.tran', displayName: 'Bình Trần', hint: 'Đã thu hồi', locked: true },
      { username: 'chi.le', displayName: 'Chi Lê', hint: null, locked: false },
    ]);
    expect(assignOptionsOf(accounts, [member({ username: 'an.nguyen' })])[0]?.hint).toBe('Đã gán · Quản lý Sự kiện');
    expect(assignStateOf('an.nguyen', rows)).toEqual({ kind: 'assigned', member: rows[0] });
    expect(assignStateOf('binh.tran', rows)).toEqual({ kind: 'revoked', member: rows[1] });
    expect(assignStateOf('chi.le', rows)).toEqual({ kind: 'new' });
  });

  it('chỉ tập có quyền ngoài bộ Soát vé cần xác nhận lại', () => {
    expect(needsGroupReauth(SCANNER)).toBe(false);
    expect(needsGroupReauth(['checkin.lookup', 'checkin.scan'])).toBe(false);
    expect(needsGroupReauth(MANAGER)).toBe(true);
    expect(needsGroupReauth(['checkin.scan'])).toBe(true);
    expect(needsGroupReauth(['orders.view'])).toBe(true);
  });

  it('toast theo trạng thái trước khi gán', () => {
    expect(assignedToast('Chi', { kind: 'new' })).toBe('Đã gán Chi vào Sự kiện.');
    expect(assignedToast('Bình', { kind: 'revoked', member: rows[1]! })).toBe('Đã khôi phục Bình với quyền mới.');
  });

  it('thu hồi theo EXPERIENCE.md: tên + Sự kiện, "Giữ lại" và "Thu hồi" destructive; khôi phục là xác nhận thường', () => {
    const revoke = memberDialogView('revoke', 'Bình', 'Lễ hội Mùa thu');
    expect(revoke).toMatchObject({
      title: 'Thu hồi Bình khỏi Lễ hội Mùa thu?',
      description: 'Người này mất quyền ngay ở thao tác kế tiếp. Khôi phục được sau, khi Sự kiện chưa quá thời hạn.',
      confirmLabel: 'Thu hồi',
      cancelLabel: 'Giữ lại',
      confirmVariant: 'destructive',
    });
    const restore = memberDialogView('restore', 'Bình', 'Lễ hội Mùa thu');
    expect(restore.confirmVariant).toBe('primary-on-light');
    expect(restore.description).toContain('các quyền trước khi bị thu hồi');
  });

  it('câu trống của tab', () => {
    expect(NO_EVENT_MEMBERS).toBe('Chưa gán ai vào Sự kiện này.');
  });
});

describe('phân loại lỗi', () => {
  it('lỗi gán: tài khoản không còn → tại ô chọn; tập quyền sai → tại nhóm quyền; quá thời hạn cấp quyền → banner cảnh báo; khác → banner lỗi', () => {
    expect(assignFailure(apiError(ErrorCode.MEMBER_ACCOUNT_NOT_FOUND, 'x', 404))).toEqual({
      at: 'account',
      message: ASSIGN_ACCOUNT_GONE,
    });
    expect(assignFailure(validation('username'))).toEqual({ at: 'account', message: ASSIGN_ACCOUNT_GONE });
    expect(assignFailure(validation('permissions.1'))).toEqual({ at: 'permissions', message: PERMISSIONS_REQUIRED });
    expect(assignFailure(apiError(ErrorCode.EVENT_ACCESS_WINDOW_CLOSED, 'x'))).toEqual({
      at: 'banner',
      tone: 'warning',
      title: 'Chưa gán được',
      message: 'Sự kiện đã quá thời hạn cấp quyền này.',
    });
    expect(assignFailure(validation('note'))).toMatchObject({ at: 'banner', tone: 'danger' });
    expect(assignFailure(new Error('x'))).toMatchObject({ at: 'banner', tone: 'danger' });
  });

  it('409 EVENT_MEMBER_ASSIGNED → memberId của dòng để mở "Sửa quyền"; details sai hay mã khác → null', () => {
    const id = '019a3b2c-0d00-7abc-8def-000000000002';
    expect(assignedMemberIdOf(new ApiError(ErrorCode.EVENT_MEMBER_ASSIGNED, 'x', { memberId: id }, 409))).toBe(id);
    expect(assignedMemberIdOf(new ApiError(ErrorCode.EVENT_MEMBER_ASSIGNED, 'x', null, 409))).toBeNull();
    expect(assignedMemberIdOf(apiError(ErrorCode.NOT_FOUND))).toBeNull();
  });

  it('validationFieldOf: ô sai đọc từ details.issues[].path của VALIDATION_FAILED; username trước permissions; mã khác hay path khác → null', () => {
    expect(validationFieldOf(validation('username'))).toBe('username');
    expect(validationFieldOf(validation('permissions'))).toBe('permissions');
    expect(validationFieldOf(validation('permissions.0', 'permissions.2'))).toBe('permissions');
    expect(validationFieldOf(validation('permissions', 'username'))).toBe('username');
    expect(validationFieldOf(validation('usernameX'))).toBeNull();
    expect(validationFieldOf(validation('permissionsExtra', ''))).toBeNull();
    expect(validationFieldOf(validation())).toBeNull();
    expect(validationFieldOf(apiError(ErrorCode.VALIDATION_FAILED))).toBeNull();
    expect(validationFieldOf(new ApiError(ErrorCode.VALIDATION_FAILED, 'x', { issues: 'sai dạng' }, 400))).toBeNull();
    expect(validationFieldOf(new ApiError(ErrorCode.EVENT_MEMBER_REVOKED, 'x', { issues: [{ path: 'username' }] }, 409))).toBeNull();
    expect(validationFieldOf(new Error('x'))).toBeNull();
  });

  it('lỗi "dữ liệu cũ" của thu hồi / khôi phục / sửa quyền; lỗi khác → null', () => {
    expect(memberStaleMessage(apiError(ErrorCode.NOT_FOUND))).toBe(MEMBER_GONE_MESSAGE);
    expect(memberStaleMessage(apiError(ErrorCode.EVENT_NOT_FOUND))).toBe(MEMBER_GONE_MESSAGE);
    expect(memberStaleMessage(apiError(ErrorCode.MEMBER_ACCOUNT_NOT_FOUND))).toBe(MEMBER_GONE_MESSAGE);
    expect(memberStaleMessage(apiError(ErrorCode.EVENT_MEMBER_REVOKED))).toBe(MEMBER_REVOKED_MESSAGE);
    expect(memberStaleMessage(apiError(ErrorCode.EVENT_ACCESS_WINDOW_CLOSED))).toBe(WINDOW_CLOSED_STALE_MESSAGE);
    expect(WINDOW_CLOSED_STALE_MESSAGE).toBe('Sự kiện đã quá thời hạn cấp quyền này. Đã tải lại.');
    expect(memberStaleMessage(apiError(ErrorCode.INTERNAL_ERROR))).toBeNull();
    expect(memberStaleMessage(new Error('x'))).toBeNull();
    expect(isGone(apiError(ErrorCode.NOT_FOUND))).toBe(true);
    expect(isEventStale(apiError(ErrorCode.EVENT_ACCESS_WINDOW_CLOSED))).toBe(true);
    expect(isEventStale(apiError(ErrorCode.NOT_FOUND))).toBe(false);
  });
});
