import {
  CHECKIN_EVENT_PERMISSIONS,
  ErrorCode,
  EVENT_PERMISSION_BUNDLE_LABELS,
  EVENT_PERMISSION_OPTIONS,
  EVENT_PERMISSION_PRESETS,
  eventPermissionBundleOf,
  EventMemberAccountStatus,
  EventMemberAction,
  EventMemberAssignedDetails,
  EventMemberInvitedVia,
  EventMemberStatus,
  EventPermissionBundle,
  eventPermissionLabels,
  formatVnDateTime,
  MemberAccountStatus,
  normalizeEventPermissions,
  type EventMember,
  type EventPermission,
  type MemberAccountSummary,
} from '@tickee/contracts';

import type { StatusTone } from '@/components/tickee/tone';
import { ApiError } from '@/lib/api/errors';

import {
  ACCESS_EXPIRED_LABEL,
  ACCESS_WINDOW_CLOSED_MESSAGE,
  ACCESS_WINDOW_CLOSED_NOTE,
  accessUntilLabel,
  lockedPermissionsOf,
  PERMISSION_LOCKED_REASON,
  type EventAccessPhase,
} from './event-access-window';

/*
 * Tab "Thành viên" của Sự kiện (Story 10.2, 11.3, mẫu `event-members`): câu chữ và hàm thuần cho form gán Tài khoản Thành
 * viên, hàng thành viên, hộp xác nhận và phân loại lỗi. Nhãn quyền lấy từ contracts. Kiểm bằng Vitest môi trường node;
 * giờ luôn theo giờ Việt Nam.
 */

type Badge = { label: string; tone: StatusTone };

export const NO_EVENT_MEMBERS = 'Chưa gán ai vào Sự kiện này.';
export const DELETED_ACCOUNT = 'Tài khoản đã xóa';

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

/** Lựa chọn mặc định của form gán: bộ "Quản lý Sự kiện", "Tùy chọn" chưa tích gì. */
export const DEFAULT_SELECTION: PermissionSelection = { bundle: EventPermissionBundle.MANAGER, custom: [] };

/**
 * Lựa chọn mặc định theo pha của Sự kiện (Story 11.4): sau mốc kết thúc "Quản lý Sự kiện" có quyền Soát vé đã hết, nên
 * form gán mở ở "Tùy chọn".
 */
export const defaultSelectionOf = (phase: EventAccessPhase): PermissionSelection =>
  phase === 'open' ? DEFAULT_SELECTION : { bundle: EventPermissionBundle.CUSTOM, custom: [] };

/** Quyền không cấp thêm được (`lockedPermissionsOf`) mà ô chọn quyền tắt, kèm lý do. */
export type PermissionLock = {
  locked: readonly EventPermission[];
  /** Quyền người này đang có: không tính là "cấp thêm" (hộp "Sửa quyền"). */
  held: readonly EventPermission[];
  reason: string;
};

/** Tập `permissions` cấp thêm một quyền đã khóa (không có trong `held`). */
export const addsLockedPermission = (permissions: readonly EventPermission[], lock: PermissionLock | null): boolean =>
  lock !== null && permissions.some((p) => lock.locked.includes(p) && !lock.held.includes(p));

/** Quyền của một bộ dựng sẵn (`custom` không có tập riêng). */
export const bundlePermissions = (bundle: EventPermissionBundle): readonly EventPermission[] =>
  bundle === EventPermissionBundle.CUSTOM ? [] : EVENT_PERMISSION_PRESETS[bundle];

/** Khóa của ô chọn quyền theo pha (`null` khi chưa kết thúc); `held`: quyền đang có (hộp "Sửa quyền"). */
export const permissionLockOf = (
  phase: EventAccessPhase,
  held: readonly EventPermission[] = [],
): PermissionLock | null =>
  phase === 'open'
    ? null
    : {
        locked: lockedPermissionsOf(phase),
        held,
        reason: phase === 'closed' ? ACCESS_WINDOW_CLOSED_NOTE : PERMISSION_LOCKED_REASON,
      };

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

/**
 * Gán hoặc sửa thành tập này cần xác nhận lại theo nhóm (AD-26): tập có quyền ngoài bộ Soát vé. Tập đúng bằng bộ Soát vé
 * thì không hỏi. Web không đoán thay api: chỉ dùng để quyết định gửi kèm grant nhóm đang nhớ.
 */
export const needsGroupReauth = (permissions: readonly EventPermission[]): boolean =>
  !samePermissions(permissions, EVENT_PERMISSION_PRESETS.scanner);

// ---------------------------------------------------------------------------------------------------------------
// Hàng thành viên
// ---------------------------------------------------------------------------------------------------------------

/** Dòng `revoked`: "Đã thu hồi" (neutral). */
export const EVENT_MEMBER_REVOKED_BADGE: Badge = { label: 'Đã thu hồi', tone: 'neutral' };
/** Dòng `active` của Tài khoản Thành viên Owner đã khóa: dòng giữ nguyên nhưng không cho quyền. */
export const ACCOUNT_DISABLED_BADGE: Badge = { label: 'Tài khoản đã khóa', tone: 'neutral' };
/** Dòng `revoked` do chính thành viên tự "Rời Sự kiện" (`EventMember.left`, Story 10.5-b): Owner phân biệt với dòng mình thu hồi. */
export const EVENT_MEMBER_LEFT_BADGE: Badge = { label: 'Đã rời', tone: 'neutral' };

export const INVITED_VIA_LABEL: Readonly<Record<EventMemberInvitedVia, string>> = {
  [EventMemberInvitedVia.EMAIL]: 'Lời mời email',
  [EventMemberInvitedVia.LINK]: 'Link soát vé',
  [EventMemberInvitedVia.ASSIGNED]: 'Được gán',
};

/** Badge neutral của dòng đã hết mọi quyền (Story 11.4). */
export const EVENT_MEMBER_EXPIRED_BADGE: Badge = { label: ACCESS_EXPIRED_LABEL, tone: 'neutral' };

/** Trạng thái của Sự kiện đang hiện: pha cửa sổ quyền (Story 11.4). */
export type MemberEventState = { phase: EventAccessPhase };

/**
 * Tên gọi thành viên trong hộp xác nhận và toast: tên hiển thị của Tài khoản Thành viên, rồi tên, email, số điện thoại
 * (Tài khoản Tickee cũ), không còn gì thì "thành viên này".
 */
export const memberName = (member: Pick<EventMember, 'displayName' | 'name' | 'email' | 'phone'>): string =>
  member.displayName ?? member.name ?? member.email ?? member.phone ?? 'thành viên này';

export type MemberRowView = {
  /** Tên hiển thị (Tài khoản Thành viên) hoặc tên, email, số điện thoại (Tài khoản Tickee cũ). */
  label: string;
  /** Tên đăng nhập (đơn cách) của Tài khoản Thành viên; `null` với Tài khoản Tickee cũ. */
  username: string | null;
  /** Email (không có thì số điện thoại) của Tài khoản Tickee cũ khi dòng chính là tên; `null` còn lại. */
  contact: string | null;
  permissions: string[];
  /** "Gán lúc HH:mm dd/MM/yyyy" hoặc "Lời mời email · Nhận lúc …". */
  joined: string;
  /** Trạng thái: không badge (đang có quyền), "Đã thu hồi", "Đã rời", "Hết quyền", "Tài khoản đã khóa". */
  badge: Badge | null;
  /** "Còn quyền tới {ngày}" khi Sự kiện đã kết thúc và dòng còn quyền; `null` còn lại. */
  accessUntil: string | null;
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
  // Khôi phục không mở lại quyền đã hết (Story 11.4): dòng có quyền đã khóa ở pha này thì tắt nút.
  // Luật của api: quyền Soát vé hết ở mốc kết thúc, mọi quyền hết sau ân hạn.
  const expired =
    event.phase === 'closed' ||
    (event.phase === 'ended' && member.permissions.some((p) => CHECKIN_EVENT_PERMISSIONS.includes(p)));
  const disabledReason = !active && expired ? ACCESS_WINDOW_CLOSED_MESSAGE : null;
  const at = formatVnDateTime(member.joinedAt);
  let badge: Badge | null = null;
  if (!active) badge = member.left ? EVENT_MEMBER_LEFT_BADGE : EVENT_MEMBER_REVOKED_BADGE;
  else if (member.expired) badge = EVENT_MEMBER_EXPIRED_BADGE;
  else if (member.accountStatus === EventMemberAccountStatus.DISABLED) badge = ACCOUNT_DISABLED_BADGE;
  const legacyLabel = member.name ?? member.email ?? member.phone ?? DELETED_ACCOUNT;
  return {
    label: member.displayName ?? legacyLabel,
    username: member.username,
    contact: member.username === null && member.name !== null ? (member.email ?? member.phone) : null,
    permissions: permissionSummary(member.permissions),
    joined:
      member.invitedVia === EventMemberInvitedVia.ASSIGNED
        ? `Gán lúc ${at}`
        : `${INVITED_VIA_LABEL[member.invitedVia]} · Nhận lúc ${at}`,
    badge,
    accessUntil: active && !member.expired && event.phase !== 'open' ? accessUntilLabel(member.accessEndsAt) : null,
    canEdit: active,
    action,
    actionLabel: active ? 'Thu hồi' : 'Khôi phục',
    disabledReason,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Form gán Tài khoản Thành viên (`Combobox`)
// ---------------------------------------------------------------------------------------------------------------

/** Badge của tài khoản Owner đã khóa trong ô chọn: vẫn gán được. */
export const ACCOUNT_LOCKED_BADGE = 'Đã khóa';
/** Dòng nhắc dưới ô chọn khi tài khoản đã chọn đang khóa. */
export const ACCOUNT_LOCKED_NOTE = 'Mở khóa ở trang Thành viên để người này đăng nhập được.';
/** Tên bộ quyền hiện ở chữ phụ "Đã gán · {bộ quyền}". */
export const bundleLabelOf = (permissions: readonly EventPermission[]): string =>
  EVENT_PERMISSION_BUNDLE_LABELS[eventPermissionBundleOf(permissions)];

export const ASSIGN_LABEL = 'Gán';
export const RESTORE_WITH_PERMISSIONS_LABEL = 'Khôi phục với quyền này';
export const ACCOUNT_REQUIRED = 'Chọn một tài khoản.';
export const CREATE_MEMBER_ACCOUNT_LINK = 'Tạo Tài khoản Thành viên';

/** Trạng thái của một Tài khoản Thành viên ở Sự kiện đang hiện. */
export type AssignState =
  | { kind: 'new' }
  | { kind: 'assigned'; member: EventMember }
  | { kind: 'revoked'; member: EventMember };

/** Dòng của tài khoản `username` ở Sự kiện (theo `EventMember.username`). */
export function assignStateOf(username: string, members: readonly EventMember[]): AssignState {
  const member = members.find((m) => m.username === username);
  if (!member) return { kind: 'new' };
  return member.status === EventMemberStatus.ACTIVE ? { kind: 'assigned', member } : { kind: 'revoked', member };
}

/** Một mục của ô chọn: tài khoản, chữ phụ theo trạng thái ở Sự kiện, badge "Đã khóa". */
export type AssignOption = {
  username: string;
  displayName: string;
  /** "Đã gán · {bộ quyền}" / "Đã thu hồi" / không có. */
  hint: string | null;
  locked: boolean;
};

/** Mọi Tài khoản Thành viên chưa xóa của BTC (thứ tự của api) kèm trạng thái ở Sự kiện đang hiện. */
export function assignOptionsOf(
  accounts: readonly Pick<MemberAccountSummary, 'username' | 'displayName' | 'status'>[],
  members: readonly EventMember[],
): AssignOption[] {
  return accounts.map((account) => {
    const state = assignStateOf(account.username, members);
    return {
      username: account.username,
      displayName: account.displayName,
      hint:
        state.kind === 'assigned'
          ? `Đã gán · ${bundleLabelOf(state.member.permissions)}`
          : state.kind === 'revoked'
            ? 'Đã thu hồi'
            : null,
      locked: account.status === MemberAccountStatus.DISABLED,
    };
  });
}

/** Toast sau khi gán: mới gán, khôi phục với tập mới, hay đã gán đúng tập này (api không ghi gì). */
export function assignedToast(name: string, state: AssignState): string {
  if (state.kind === 'revoked') return `Đã khôi phục ${name} với quyền mới.`;
  if (state.kind === 'assigned') return `${name} đã được gán với đúng quyền này.`;
  return `Đã gán ${name} vào Sự kiện.`;
}

// ---------------------------------------------------------------------------------------------------------------
// Hộp xác nhận
// ---------------------------------------------------------------------------------------------------------------

export type MemberDialogView = {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  confirmVariant: 'destructive' | 'primary-on-light';
  failureTitle: string;
  success: string;
};

/**
 * Hộp xác nhận "Thu hồi" / "Khôi phục" một thành viên. Thu hồi theo EXPERIENCE.md (`event-members`): "Thu hồi {tên} khỏi
 * {Sự kiện}? …" với "Giữ lại" và "Thu hồi".
 */
export function memberDialogView(action: EventMemberAction, name: string, eventName: string): MemberDialogView {
  if (action === EventMemberAction.REVOKE) {
    return {
      title: `Thu hồi ${name} khỏi ${eventName}?`,
      description: 'Người này mất quyền ngay ở thao tác kế tiếp. Khôi phục được sau, khi Sự kiện chưa quá thời hạn.',
      confirmLabel: 'Thu hồi',
      cancelLabel: 'Giữ lại',
      confirmVariant: 'destructive',
      failureTitle: 'Chưa thu hồi được',
      success: `Đã thu hồi ${name} khỏi Sự kiện.`,
    };
  }
  return {
    title: `Khôi phục quyền cho ${name}?`,
    description: `${name} vào lại Sự kiện này với đúng các quyền trước khi bị thu hồi. Kết nối Google Sheets đã dừng không tự chạy lại; cần kết nối lại ở tab Cài đặt.`,
    confirmLabel: 'Khôi phục',
    cancelLabel: 'Hủy',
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

// ---------------------------------------------------------------------------------------------------------------
// Phân loại lỗi
// ---------------------------------------------------------------------------------------------------------------

const isCode = (error: unknown, ...codes: ErrorCode[]): error is ApiError =>
  error instanceof ApiError && codes.includes(error.code);

export const MEMBER_GONE_MESSAGE = 'Thành viên này không còn trong Sự kiện. Đã tải lại danh sách.';
export const MEMBER_REVOKED_MESSAGE = 'Thành viên này đã bị thu hồi. Khôi phục trước khi sửa quyền. Đã tải lại danh sách.';
/** Toast của `409 EVENT_ACCESS_WINDOW_CLOSED` ở khôi phục / sửa quyền (nơi gọi tải lại). */
export const WINDOW_CLOSED_STALE_MESSAGE = `${ACCESS_WINDOW_CLOSED_MESSAGE} Đã tải lại.`;

/** `404` của thao tác trên thành viên: dòng, Sự kiện hay Tài khoản Thành viên của dòng không còn ở server. */
export const isGone = (error: unknown): boolean =>
  isCode(error, ErrorCode.NOT_FOUND, ErrorCode.EVENT_NOT_FOUND, ErrorCode.MEMBER_ACCOUNT_NOT_FOUND);

/**
 * Toast của lỗi do dữ liệu trên trang đã cũ khi thu hồi / khôi phục / sửa quyền (nơi gọi đóng hộp và tải lại); lỗi khác
 * → `null` (báo trong hộp).
 */
export function memberStaleMessage(error: unknown): string | null {
  if (isGone(error)) return MEMBER_GONE_MESSAGE;
  if (isCode(error, ErrorCode.EVENT_MEMBER_REVOKED)) return MEMBER_REVOKED_MESSAGE;
  if (isCode(error, ErrorCode.EVENT_ACCESS_WINDOW_CLOSED)) return WINDOW_CLOSED_STALE_MESSAGE;
  return null;
}

/** Lỗi của "Khôi phục" / "Sửa quyền" làm dữ liệu Sự kiện trên trang cũ (cần tải lại cả Sự kiện: mốc kết thúc đã đổi). */
export const isEventStale = (error: unknown): boolean => isCode(error, ErrorCode.EVENT_ACCESS_WINDOW_CLOSED);

/**
 * Ô sai của một lỗi `400 VALIDATION_FAILED` ở gán hay sửa quyền, đọc từ `details.issues[].path` của api (`username`,
 * `permissions`, `permissions.0`…): có issue ở `username` → ô chọn tài khoản; không thì có issue ở `permissions` → nhóm
 * quyền; lỗi khác, hoặc không có issue nào thuộc hai ô đó → `null` (nơi gọi báo lỗi chung).
 */
export function validationFieldOf(error: unknown): 'username' | 'permissions' | null {
  if (!isCode(error, ErrorCode.VALIDATION_FAILED)) return null;
  const issues = (error.details as { issues?: unknown } | null)?.issues;
  const paths = Array.isArray(issues)
    ? issues.map((issue) => (issue as { path?: unknown } | null)?.path).filter((path) => typeof path === 'string')
    : [];
  const at = (field: string) => paths.some((path) => path === field || path.startsWith(`${field}.`));
  if (at('username')) return 'username';
  return at('permissions') ? 'permissions' : null;
}

/** `memberId` của dòng `active` khác tập quyền từ lỗi `409 EVENT_MEMBER_ASSIGNED` (web mở "Sửa quyền" của dòng đó). */
export function assignedMemberIdOf(error: unknown): string | null {
  if (!isCode(error, ErrorCode.EVENT_MEMBER_ASSIGNED)) return null;
  const parsed = EventMemberAssignedDetails.safeParse(error.details);
  return parsed.success ? parsed.data.memberId : null;
}

export type AssignFailure =
  | { at: 'account'; message: string }
  | { at: 'permissions'; message: string }
  | { at: 'banner'; tone: 'warning' | 'danger'; title: string; message: string };

export const ASSIGN_ACCOUNT_GONE = 'Tài khoản này không còn trong BTC. Chọn tài khoản khác.';
export const ASSIGN_FAILED_TITLE = 'Chưa gán được';

/**
 * Lỗi api của lệnh gán (ngoài `REAUTH_REQUIRED` và `409 EVENT_MEMBER_ASSIGNED` nơi gọi xử lý riêng): tài khoản không
 * còn hay tên sai → tại ô chọn; tập quyền sai → tại nhóm quyền; `409 EVENT_ACCESS_WINDOW_CLOSED` (Story 11.4) → banner cảnh
 * báo "Sự kiện đã quá thời hạn cấp quyền này."; còn lại banner lỗi.
 */
export function assignFailure(error: unknown): AssignFailure {
  const field = validationFieldOf(error);
  if (field === 'permissions') return { at: 'permissions', message: PERMISSIONS_REQUIRED };
  if (field === 'username' || isCode(error, ErrorCode.MEMBER_ACCOUNT_NOT_FOUND)) {
    return { at: 'account', message: ASSIGN_ACCOUNT_GONE };
  }
  if (isCode(error, ErrorCode.EVENT_ACCESS_WINDOW_CLOSED)) {
    return { at: 'banner', tone: 'warning', title: ASSIGN_FAILED_TITLE, message: ACCESS_WINDOW_CLOSED_MESSAGE };
  }
  return {
    at: 'banner',
    tone: 'danger',
    title: ASSIGN_FAILED_TITLE,
    message: error instanceof ApiError ? error.message : 'Đã có lỗi xảy ra. Vui lòng thử lại.',
  };
}
