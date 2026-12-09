import { ErrorCode, EVENT_PERMISSION_PRESETS, type EventInvitation, type EventMember } from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import {
  DEFAULT_SELECTION,
  EMAIL_INVALID,
  invitationCreatedToast,
  invitationRowView,
  inviteFailure,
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
  RESTORE_CANCELLED_MESSAGE,
  RESTORE_DISABLED_CANCELLED,
  RESTORE_DISABLED_ENDED,
  RESTORE_ENDED_MESSAGE,
  revokeInvitationDialog,
  samePermissions,
  selectionOf,
  toggleOption,
  type MemberEventState,
} from '@/lib/organizer/event-members-view';

/* Tab "Thành viên" của Sự kiện (Story 10.2): chọn quyền, hàng thành viên và lời mời, hộp xác nhận, phân loại lỗi. */

const MANAGER = [...EVENT_PERMISSION_PRESETS.manager];
const SCANNER = [...EVENT_PERMISSION_PRESETS.scanner];

const member = (overrides: Partial<EventMember> = {}): EventMember => ({
  id: '019a3b2c-0d00-7abc-8def-000000000001',
  name: 'Trần Thị Bình',
  email: 'binh@vidu.vn',
  phone: '0901234567',
  permissions: MANAGER,
  invitedVia: 'email',
  joinedAt: '2026-12-06T10:04:00+07:00',
  status: 'active',
  left: false,
  ...overrides,
});

const apiError = (code: ErrorCode, message = 'Câu của api.', status = 409) => new ApiError(code, message, null, status);
/** `400 VALIDATION_FAILED` của api với `details.issues` ở các `paths`. */
const validation = (...paths: string[]) =>
  new ApiError(ErrorCode.VALIDATION_FAILED, 'Yêu cầu không hợp lệ.', { issues: paths.map((path) => ({ path, code: 'custom' })) }, 400);

const OPEN: MemberEventState = { cancelled: false, ended: false };
const ENDED: MemberEventState = { cancelled: false, ended: true };
const CANCELLED: MemberEventState = { cancelled: true, ended: false };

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
  it('active có tên: tên, email dòng phụ, quyền, cách vào và lúc nhận theo giờ Việt Nam, "Sửa quyền" và "Thu hồi"', () => {
    expect(memberRowView(member(), OPEN)).toEqual({
      label: 'Trần Thị Bình',
      contact: 'binh@vidu.vn',
      permissions: ['Quản lý Sự kiện'],
      joined: 'Lời mời email · Nhận lúc 10:04 06/12/2026',
      badge: { label: 'Đang hoạt động', tone: 'success' },
      canEdit: true,
      action: 'revoke',
      actionLabel: 'Thu hồi',
      disabledReason: null,
    });
  });

  it('không tên → email là dòng chính; không email → số điện thoại; tài khoản không còn → "Tài khoản đã xóa"', () => {
    expect(memberRowView(member({ name: null }), OPEN)).toMatchObject({ label: 'binh@vidu.vn', contact: null });
    expect(memberRowView(member({ name: null, email: null, invitedVia: 'link' }), OPEN)).toMatchObject({
      label: '0901234567',
      joined: 'Link soát vé · Nhận lúc 10:04 06/12/2026',
    });
    expect(memberRowView(member({ name: null, email: null, phone: null }), OPEN).label).toBe('Tài khoản đã xóa');
    expect(memberName(member({ name: null, email: null, phone: null }))).toBe('thành viên này');
  });

  it('revoked: không "Sửa quyền", "Khôi phục"; chỉ dòng Soát vé bị tắt khi Sự kiện đã hủy hoặc kết thúc', () => {
    const revoked = member({ status: 'revoked' });
    // Tự rời (Story 10.5-b): nhãn "Đã rời", vẫn "Khôi phục" như dòng bị thu hồi; `left` của dòng `active` không đổi nhãn.
    expect(memberRowView(member({ status: 'revoked', left: true }), ENDED)).toMatchObject({
      badge: { label: 'Đã rời', tone: 'neutral' },
      canEdit: false,
      action: 'restore',
      actionLabel: 'Khôi phục',
      disabledReason: null,
    });
    expect(memberRowView(member({ status: 'active', left: true }), OPEN).badge.label).toBe('Đang hoạt động');
    expect(memberRowView(revoked, ENDED)).toMatchObject({
      badge: { label: 'Đã thu hồi', tone: 'neutral' },
      canEdit: false,
      action: 'restore',
      actionLabel: 'Khôi phục',
      disabledReason: null,
    });
    const scanner = member({ status: 'revoked', permissions: SCANNER });
    expect(memberRowView(scanner, OPEN).disabledReason).toBeNull();
    expect(memberRowView(scanner, ENDED).disabledReason).toBe(RESTORE_DISABLED_ENDED);
    expect(memberRowView(scanner, CANCELLED).disabledReason).toBe(RESTORE_DISABLED_CANCELLED);
    // "Thu hồi" luôn bấm được.
    expect(memberRowView(member({ permissions: SCANNER }), CANCELLED).disabledReason).toBeNull();
  });
});

describe('lời mời và hộp xác nhận', () => {
  it('hàng lời mời: email, quyền, hạn theo giờ Việt Nam; ba trạng thái gửi email (Story 10.5-c)', () => {
    const invitation: EventInvitation = {
      id: '019a3b2c-0d00-7abc-8def-000000000009',
      email: 'moi@vidu.vn',
      permissions: SCANNER,
      expiresAt: '2026-12-13T03:04:00Z',
      createdAt: '2026-12-06T03:04:00Z',
      emailSentAt: '2026-12-06T03:04:05Z',
    };
    const at = (iso: string) => new Date(iso);
    // Đã gửi: hàng như trước, không có dòng trạng thái, không có "Gửi lại".
    expect(invitationRowView(invitation, at('2026-12-06T09:00:00Z'))).toEqual({
      email: 'moi@vidu.vn',
      permissions: ['Soát vé'],
      expires: 'Hết hạn lúc 10:04 13/12/2026',
      emailStatus: { state: 'sent', note: null, canResend: false },
    });
    const unsent = { ...invitation, emailSentAt: null };
    // Vừa tạo (chưa quá 2 phút): đang gửi, không có "Gửi lại".
    expect(invitationRowView(unsent, at('2026-12-06T03:06:00Z')).emailStatus).toEqual({
      state: 'sending',
      note: 'Đang gửi email…',
      canResend: false,
    });
    // Quá 2 phút: chưa gửi được, có "Gửi lại".
    expect(invitationRowView(unsent, at('2026-12-06T03:06:01Z')).emailStatus).toEqual({
      state: 'failed',
      note: 'Chưa gửi được email.',
      canResend: true,
    });
    // Vừa bấm "Gửi lại" ở trang này: lại "Đang gửi email…" trong 2 phút kể từ lúc bấm.
    const resentAt = at('2026-12-06T05:00:00Z').getTime();
    expect(invitationRowView(unsent, at('2026-12-06T05:01:00Z'), resentAt).emailStatus.state).toBe('sending');
    expect(invitationRowView(unsent, at('2026-12-06T05:02:01Z'), resentAt).emailStatus.state).toBe('failed');
    expect(invitationCreatedToast('moi@vidu.vn')).toBe('Đã tạo lời mời cho moi@vidu.vn. Email đang được gửi.');
    expect(revokeInvitationDialog('moi@vidu.vn').description).toContain('moi@vidu.vn');
  });

  it('thu hồi nêu hậu quả kể cả Google Sheets, nút destructive; khôi phục là xác nhận thường', () => {
    const revoke = memberDialogView('revoke', 'Bình');
    expect(revoke.title).toBe('Thu hồi quyền của Bình?');
    expect(revoke.description).toContain('Google Sheets');
    expect(revoke.confirmVariant).toBe('destructive');
    const restore = memberDialogView('restore', 'Bình');
    expect(restore.confirmVariant).toBe('primary-on-light');
    expect(restore.description).toContain('các quyền trước khi bị thu hồi');
  });

  it('câu trống của tab', () => {
    expect(NO_EVENT_MEMBERS).toBe('Chưa mời ai vào Sự kiện này.');
  });
});

describe('phân loại lỗi', () => {
  it('lỗi mời: email sai, Owner, đã bị thu hồi → tại ô email; tập quyền sai → tại nhóm quyền; hạn mức và lỗi khác → banner', () => {
    expect(inviteFailure(validation('email'))).toEqual({ at: 'email', message: EMAIL_INVALID });
    expect(inviteFailure(validation('permissions'))).toEqual({ at: 'permissions', message: PERMISSIONS_REQUIRED });
    expect(inviteFailure(validation('permissions.1'))).toEqual({ at: 'permissions', message: PERMISSIONS_REQUIRED });
    // Lỗi kiểm dữ liệu không thuộc ô nào (hoặc không có `details`): banner chung, không đoán là email.
    for (const error of [validation('note'), validation(), apiError(ErrorCode.VALIDATION_FAILED)]) {
      expect(inviteFailure(error)).toMatchObject({ at: 'banner', tone: 'danger', title: 'Chưa gửi được lời mời' });
    }
    expect(inviteFailure(apiError(ErrorCode.EVENT_INVITATION_OWNER)).at).toBe('email');
    const revoked = inviteFailure(apiError(ErrorCode.EVENT_MEMBER_REVOKED));
    expect(revoked.at).toBe('email');
    expect(revoked.message).toContain('Khôi phục');
    expect(inviteFailure(apiError(ErrorCode.EVENT_INVITATION_LIMIT_REACHED, 'Tối đa 20 lời mời.'))).toEqual({
      at: 'banner',
      tone: 'warning',
      title: 'Đã đạt giới hạn lời mời',
      message: 'Tối đa 20 lời mời.',
    });
    expect(inviteFailure(new Error('x'))).toMatchObject({ at: 'banner', tone: 'danger' });
  });

  it('validationFieldOf: ô sai đọc từ details.issues[].path của VALIDATION_FAILED; email trước permissions; mã khác hay path khác → null', () => {
    expect(validationFieldOf(validation('email'))).toBe('email');
    expect(validationFieldOf(validation('permissions'))).toBe('permissions');
    expect(validationFieldOf(validation('permissions.0', 'permissions.2'))).toBe('permissions');
    expect(validationFieldOf(validation('permissions', 'email'))).toBe('email');
    expect(validationFieldOf(validation('emailAddress'))).toBeNull();
    expect(validationFieldOf(validation('permissionsExtra', ''))).toBeNull();
    expect(validationFieldOf(validation())).toBeNull();
    expect(validationFieldOf(apiError(ErrorCode.VALIDATION_FAILED))).toBeNull();
    expect(validationFieldOf(new ApiError(ErrorCode.VALIDATION_FAILED, 'x', { issues: 'sai dạng' }, 400))).toBeNull();
    expect(validationFieldOf(new ApiError(ErrorCode.EVENT_MEMBER_REVOKED, 'x', { issues: [{ path: 'email' }] }, 409))).toBeNull();
    expect(validationFieldOf(new Error('x'))).toBeNull();
  });

  it('lỗi "dữ liệu cũ" của thu hồi / khôi phục / sửa quyền; lỗi khác → null', () => {
    expect(memberStaleMessage(apiError(ErrorCode.NOT_FOUND))).toBe(MEMBER_GONE_MESSAGE);
    expect(memberStaleMessage(apiError(ErrorCode.EVENT_NOT_FOUND))).toBe(MEMBER_GONE_MESSAGE);
    expect(memberStaleMessage(apiError(ErrorCode.EVENT_MEMBER_REVOKED))).toBe(MEMBER_REVOKED_MESSAGE);
    expect(memberStaleMessage(apiError(ErrorCode.EVENT_CANCELLED))).toBe(RESTORE_CANCELLED_MESSAGE);
    expect(memberStaleMessage(apiError(ErrorCode.EVENT_ALREADY_ENDED))).toBe(RESTORE_ENDED_MESSAGE);
    expect(memberStaleMessage(apiError(ErrorCode.INTERNAL_ERROR))).toBeNull();
    expect(memberStaleMessage(new Error('x'))).toBeNull();
    expect(isGone(apiError(ErrorCode.NOT_FOUND))).toBe(true);
    expect(isEventStale(apiError(ErrorCode.EVENT_CANCELLED))).toBe(true);
    expect(isEventStale(apiError(ErrorCode.NOT_FOUND))).toBe(false);
  });
});
