import {
  CHECKIN_EVENT_PERMISSIONS,
  ErrorCode,
  EVENT_PERMISSION_OPTIONS,
  EVENT_PERMISSION_PRESETS,
  eventPermissionBundleOf,
  EventMemberAction,
  EventMemberInvitedVia,
  EventMemberStatus,
  EventPermissionBundle,
  eventPermissionLabels,
  formatVnDateTime,
  normalizeEventPermissions,
  type EventInvitation,
  type EventMember,
  type EventPermission,
} from '@tickee/contracts';

import type { StatusTone } from '@/components/tickee/tone';
import { ApiError } from '@/lib/api/errors';

import { invitationEmailView, type InvitationEmailView } from './invitation-email-view';

/*
 * Tab "Thành viên" của Sự kiện (Story 10.2, mẫu `event-members`): câu chữ và hàm thuần cho form mời, hàng thành viên,
 * hàng lời mời, hộp xác nhận và phân loại lỗi. Nhãn quyền lấy từ contracts. Kiểm bằng Vitest môi trường node; giờ luôn
 * theo giờ Việt Nam.
 */

type Badge = { label: string; tone: StatusTone };

export const NO_EVENT_MEMBERS = 'Chưa mời ai vào Sự kiện này.';
export const DELETED_ACCOUNT = 'Tài khoản đã xóa';

export const EMAIL_REQUIRED = 'Nhập email người bạn muốn mời.';
export const EMAIL_INVALID = 'Email chưa đúng định dạng.';
export const PERMISSIONS_REQUIRED = 'Chọn ít nhất một quyền.';

// ---------------------------------------------------------------------------------------------------------------
// Chọn quyền: bộ "Quản lý Sự kiện" · "Soát vé" · "Tùy chọn" (sáu ô, "Soát vé" là một ô gồm hai quyền)
// ---------------------------------------------------------------------------------------------------------------

/** Lựa chọn đang có của ô chọn quyền: bộ đang chọn và các mục đang tích (theo `key` của `EVENT_PERMISSION_OPTIONS`). */
export type PermissionSelection = {
  bundle: EventPermissionBundle;
  /** Các mục đang tích của "Tùy chọn"; giữ nguyên khi chuyển qua lại giữa các bộ. */
  custom: readonly string[];
};

/** Lựa chọn mặc định của form mời: bộ "Quản lý Sự kiện", "Tùy chọn" chưa tích gì. */
export const DEFAULT_SELECTION: PermissionSelection = { bundle: EventPermissionBundle.MANAGER, custom: [] };

/** Các mục (`key`) mà tập quyền có đủ. */
export const optionKeysOf = (permissions: readonly EventPermission[]): string[] =>
  EVENT_PERMISSION_OPTIONS.filter((option) => option.permissions.every((p) => permissions.includes(p))).map(
    (option) => option.key,
  );

/** Lựa chọn ứng với tập quyền đang có của một thành viên (hộp "Sửa quyền"). */
export const selectionOf = (permissions: readonly EventPermission[]): PermissionSelection => ({
  bundle: eventPermissionBundleOf(permissions),
  custom: optionKeysOf(permissions),
});

/** Tập quyền gửi lên api của một lựa chọn, theo thứ tự khai báo; "Tùy chọn" chưa tích gì → rỗng. */
export function permissionsOf(selection: PermissionSelection): EventPermission[] {
  if (selection.bundle === EventPermissionBundle.MANAGER) return [...EVENT_PERMISSION_PRESETS.manager];
  if (selection.bundle === EventPermissionBundle.SCANNER) return [...EVENT_PERMISSION_PRESETS.scanner];
  return normalizeEventPermissions(
    EVENT_PERMISSION_OPTIONS.filter((option) => selection.custom.includes(option.key)).flatMap(
      (option) => option.permissions,
    ),
  );
}

/** Tích hoặc bỏ tích một mục của "Tùy chọn". */
export const toggleOption = (selection: PermissionSelection, key: string, checked: boolean): PermissionSelection => ({
  ...selection,
  custom: checked ? [...new Set([...selection.custom, key])] : selection.custom.filter((k) => k !== key),
});

/** Hai tập quyền bằng nhau (không kể thứ tự). */
export const samePermissions = (a: readonly EventPermission[], b: readonly EventPermission[]): boolean =>
  normalizeEventPermissions(a).join() === normalizeEventPermissions(b).join();

/** Dòng quyền của một hàng: "Quản lý Sự kiện" cho bộ đủ quyền, còn lại liệt kê nhãn từng mục. */
export function permissionSummary(permissions: readonly EventPermission[]): string[] {
  if (eventPermissionBundleOf(permissions) === EventPermissionBundle.MANAGER) return ['Quản lý Sự kiện'];
  return eventPermissionLabels(permissions);
}

/** Tập quyền chỉ gồm quyền Soát vé (luật khôi phục của api như route CTV). */
export const scannerOnly = (permissions: readonly EventPermission[]): boolean =>
  permissions.every((p) => CHECKIN_EVENT_PERMISSIONS.includes(p));

// ---------------------------------------------------------------------------------------------------------------
// Hàng thành viên, hàng lời mời
// ---------------------------------------------------------------------------------------------------------------

export const EVENT_MEMBER_STATUS_BADGE: Readonly<Record<EventMemberStatus, Badge>> = {
  [EventMemberStatus.ACTIVE]: { label: 'Đang hoạt động', tone: 'success' },
  [EventMemberStatus.REVOKED]: { label: 'Đã thu hồi', tone: 'neutral' },
};

/** Dòng `revoked` do chính thành viên tự "Rời Sự kiện" (`EventMember.left`, Story 10.5-b): Owner phân biệt với dòng mình thu hồi. */
export const EVENT_MEMBER_LEFT_BADGE: Badge = { label: 'Đã rời', tone: 'neutral' };

export const INVITED_VIA_LABEL: Readonly<Record<EventMemberInvitedVia, string>> = {
  [EventMemberInvitedVia.EMAIL]: 'Lời mời email',
  [EventMemberInvitedVia.LINK]: 'Link soát vé',
};

export const RESTORE_DISABLED_ENDED = 'Sự kiện đã kết thúc';
export const RESTORE_DISABLED_CANCELLED = 'Sự kiện đã hủy';

/** Trạng thái của Sự kiện đang hiện mà "Khôi phục" một dòng chỉ có quyền Soát vé phải xét. */
export type MemberEventState = { cancelled: boolean; ended: boolean };

/** Tên gọi thành viên trong hộp xác nhận và toast: tên, email, số điện thoại, không còn gì thì "thành viên này". */
export const memberName = (member: Pick<EventMember, 'name' | 'email' | 'phone'>): string =>
  member.name ?? member.email ?? member.phone ?? 'thành viên này';

export type MemberRowView = {
  label: string;
  /** Email (không có thì số điện thoại) khi dòng chính là tên; `null` khi dòng chính đã là liên hệ. */
  contact: string | null;
  permissions: string[];
  /** "Lời mời email · Nhận lúc HH:mm dd/MM/yyyy". */
  joined: string;
  badge: Badge;
  /** "Sửa quyền" chỉ có với thành viên `active`. */
  canEdit: boolean;
  action: EventMemberAction;
  actionLabel: string;
  /** Lý do tắt "Khôi phục"; `null` = bấm được. */
  disabledReason: string | null;
};

export function memberRowView(member: EventMember, event: MemberEventState): MemberRowView {
  const active = member.status === EventMemberStatus.ACTIVE;
  const action = active ? EventMemberAction.REVOKE : EventMemberAction.RESTORE;
  let disabledReason: string | null = null;
  if (!active && scannerOnly(member.permissions)) {
    if (event.cancelled) disabledReason = RESTORE_DISABLED_CANCELLED;
    else if (event.ended) disabledReason = RESTORE_DISABLED_ENDED;
  }
  return {
    label: member.name ?? member.email ?? member.phone ?? DELETED_ACCOUNT,
    contact: member.name !== null ? (member.email ?? member.phone) : null,
    permissions: permissionSummary(member.permissions),
    joined: `${INVITED_VIA_LABEL[member.invitedVia]} · Nhận lúc ${formatVnDateTime(member.joinedAt)}`,
    badge: !active && member.left ? EVENT_MEMBER_LEFT_BADGE : EVENT_MEMBER_STATUS_BADGE[member.status],
    canEdit: active,
    action,
    actionLabel: active ? 'Thu hồi' : 'Khôi phục',
    disabledReason,
  };
}

export type InvitationRowView = {
  email: string;
  permissions: string[];
  expires: string;
  /** Trạng thái gửi email (Story 10.5-c): "Đang gửi email…", "Chưa gửi được email." kèm "Gửi lại", hoặc đã gửi. */
  emailStatus: InvitationEmailView;
};

/** Hàng của một lời mời đang chờ tại `now`; `resentAt` (ms): lần "Gửi lại" gần nhất ở trang này, nếu có. */
export const invitationRowView = (
  invitation: EventInvitation,
  now: Date,
  resentAt: number | null = null,
): InvitationRowView => ({
  email: invitation.email,
  permissions: permissionSummary(invitation.permissions),
  expires: `Hết hạn lúc ${formatVnDateTime(invitation.expiresAt)}`,
  emailStatus: invitationEmailView(invitation, now, resentAt),
});

/** Toast sau khi mời thành công: lời mời đã tạo, email do job gửi sau (chưa chắc đã tới). */
export const invitationCreatedToast = (email: string): string => `Đã tạo lời mời cho ${email}. Email đang được gửi.`;

// ---------------------------------------------------------------------------------------------------------------
// Hộp xác nhận
// ---------------------------------------------------------------------------------------------------------------

export type MemberDialogView = {
  title: string;
  description: string;
  confirmLabel: string;
  confirmVariant: 'destructive' | 'primary-on-light';
  failureTitle: string;
  success: string;
};

/** Hộp xác nhận "Thu hồi" / "Khôi phục" một thành viên; thu hồi nêu cả hậu quả với Google Sheets. */
export function memberDialogView(action: EventMemberAction, name: string): MemberDialogView {
  if (action === EventMemberAction.REVOKE) {
    return {
      title: `Thu hồi quyền của ${name}?`,
      description: `${name} không còn làm được gì ở Sự kiện này, có hiệu lực từ thao tác kế tiếp của họ. Kết nối Google Sheets người này đã tạo cho Sự kiện sẽ dừng đồng bộ cho tới khi được kết nối lại. Lời mời hay link soát vé không cho người này vào lại; bạn có thể khôi phục sau.`,
      confirmLabel: 'Thu hồi',
      confirmVariant: 'destructive',
      failureTitle: 'Chưa thu hồi được',
      success: `Đã thu hồi quyền của ${name}.`,
    };
  }
  return {
    title: `Khôi phục quyền cho ${name}?`,
    description: `${name} vào lại Sự kiện này với đúng các quyền trước khi bị thu hồi. Kết nối Google Sheets đã dừng không tự chạy lại; cần kết nối lại ở tab Cài đặt.`,
    confirmLabel: 'Khôi phục',
    confirmVariant: 'primary-on-light',
    failureTitle: 'Chưa khôi phục được',
    success: `Đã khôi phục quyền cho ${name}.`,
  };
}

/** Dòng cảnh báo trong hộp "Sửa quyền" khi tập quyền mới bỏ "Sửa Sự kiện" mà tập cũ đang có. */
export const LOSES_EDIT_NOTE =
  'Bỏ quyền Sửa Sự kiện: kết nối Google Sheets người này đã tạo cho Sự kiện sẽ dừng đồng bộ cho tới khi được kết nối lại.';

export const losesEventEdit = (before: readonly EventPermission[], after: readonly EventPermission[]): boolean =>
  before.includes('event.edit') && !after.includes('event.edit');

export const revokeInvitationDialog = (email: string) => ({
  title: 'Thu hồi lời mời?',
  description: `Link trong email đã gửi tới ${email} sẽ không dùng được nữa. Muốn mời lại thì gửi lời mời mới.`,
  confirmLabel: 'Thu hồi lời mời',
  failureTitle: 'Chưa thu hồi được lời mời',
  success: `Đã thu hồi lời mời gửi tới ${email}.`,
});

// ---------------------------------------------------------------------------------------------------------------
// Phân loại lỗi
// ---------------------------------------------------------------------------------------------------------------

const isCode = (error: unknown, ...codes: ErrorCode[]): error is ApiError =>
  error instanceof ApiError && codes.includes(error.code);

export const MEMBER_GONE_MESSAGE = 'Thành viên này không còn trong Sự kiện. Đã tải lại danh sách.';
export const INVITATION_GONE_MESSAGE = 'Lời mời này đã được nhận hoặc không còn. Đã tải lại danh sách.';
export const MEMBER_REVOKED_MESSAGE = 'Thành viên này đã bị thu hồi. Khôi phục trước khi sửa quyền. Đã tải lại danh sách.';
export const RESTORE_ENDED_MESSAGE = 'Sự kiện đã kết thúc, không khôi phục được quyền Soát vé. Đã tải lại.';
export const RESTORE_CANCELLED_MESSAGE = 'Sự kiện đã hủy, không khôi phục được quyền Soát vé. Đã tải lại.';

/** `404` của thao tác trên thành viên hay lời mời: đối tượng (hoặc Sự kiện) không còn ở server. */
export const isGone = (error: unknown): boolean => isCode(error, ErrorCode.NOT_FOUND, ErrorCode.EVENT_NOT_FOUND);

/**
 * Toast của lỗi do dữ liệu trên trang đã cũ khi thu hồi / khôi phục / sửa quyền (nơi gọi đóng hộp và tải lại); lỗi khác
 * → `null` (báo trong hộp).
 */
export function memberStaleMessage(error: unknown): string | null {
  if (isGone(error)) return MEMBER_GONE_MESSAGE;
  if (isCode(error, ErrorCode.EVENT_MEMBER_REVOKED)) return MEMBER_REVOKED_MESSAGE;
  if (isCode(error, ErrorCode.EVENT_CANCELLED)) return RESTORE_CANCELLED_MESSAGE;
  if (isCode(error, ErrorCode.EVENT_ALREADY_ENDED)) return RESTORE_ENDED_MESSAGE;
  return null;
}

/** Lỗi của "Khôi phục" làm dữ liệu Sự kiện trên trang cũ (cần tải lại cả Sự kiện). */
export const isEventStale = (error: unknown): boolean =>
  isCode(error, ErrorCode.EVENT_CANCELLED, ErrorCode.EVENT_ALREADY_ENDED);

/**
 * Ô sai của một lỗi `400 VALIDATION_FAILED` ở mời hay sửa quyền, đọc từ `details.issues[].path` của api (`email`,
 * `permissions`, `permissions.0`…): có issue ở `email` → ô email; không thì có issue ở `permissions` → nhóm quyền; lỗi
 * khác, hoặc không có issue nào thuộc hai ô đó → `null` (nơi gọi báo lỗi chung).
 */
export function validationFieldOf(error: unknown): 'email' | 'permissions' | null {
  if (!isCode(error, ErrorCode.VALIDATION_FAILED)) return null;
  const issues = (error.details as { issues?: unknown } | null)?.issues;
  const paths = Array.isArray(issues)
    ? issues.map((issue) => (issue as { path?: unknown } | null)?.path).filter((path) => typeof path === 'string')
    : [];
  const at = (field: string) => paths.some((path) => path === field || path.startsWith(`${field}.`));
  if (at('email')) return 'email';
  return at('permissions') ? 'permissions' : null;
}

export type InviteFailure =
  | { at: 'email'; message: string }
  | { at: 'permissions'; message: string }
  | { at: 'banner'; tone: 'warning' | 'danger'; title: string; message: string };

/** Lỗi api của lệnh mời: lỗi email hiện tại ô, tập quyền sai tại nhóm quyền (theo `validationFieldOf`), còn lại ở banner. */
export function inviteFailure(error: unknown): InviteFailure {
  const field = validationFieldOf(error);
  if (field === 'email') return { at: 'email', message: EMAIL_INVALID };
  if (field === 'permissions') return { at: 'permissions', message: PERMISSIONS_REQUIRED };
  if (isCode(error, ErrorCode.EVENT_INVITATION_OWNER)) {
    return { at: 'email', message: 'Đây là email của Owner. Owner đã có mọi quyền ở Sự kiện.' };
  }
  if (isCode(error, ErrorCode.EVENT_MEMBER_REVOKED)) {
    return { at: 'email', message: 'Người này đã bị thu hồi ở Sự kiện. Dùng "Khôi phục" trong danh sách bên dưới.' };
  }
  if (isCode(error, ErrorCode.EVENT_INVITATION_LIMIT_REACHED)) {
    return { at: 'banner', tone: 'warning', title: 'Đã đạt giới hạn lời mời', message: error.message };
  }
  return {
    at: 'banner',
    tone: 'danger',
    title: 'Chưa gửi được lời mời',
    message: error instanceof ApiError ? error.message : 'Đã có lỗi xảy ra. Vui lòng thử lại.',
  };
}
