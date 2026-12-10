import {
  CheckerAction,
  CheckerStatus,
  ErrorCode,
  EventMemberAccountStatus,
  formatVnDateTime,
  type CheckerListItem,
} from '@tickee/contracts';

import type { StatusTone } from '@/components/tickee/tone';
import { ApiError } from '@/lib/api/errors';
import { messageOf } from '@/lib/api/message-of';
import { ACCESS_WINDOW_CLOSED_MESSAGE } from '@/lib/organizer/event-access-window';
import {
  ACCOUNT_DISABLED_BADGE,
  EVENT_MEMBER_EXPIRED_BADGE,
  EVENT_MEMBER_LEFT_BADGE,
} from '@/lib/organizer/event-members-view';

/*
 * CTV của Sự kiện (Story 5.6, FR-26, UX-DR33, UX-DR39): câu chữ và hàm thuần cho khối "CTV soát vé" của tab Check-in
 * (hàng, nút, hộp xác nhận, toast) và cho màn hết quyền của Màn quét. Story 7.1: Sự kiện đã hủy tắt "Khôi phục" và làm
 * Màn quét của CTV thành màn hết quyền. CTV tự "Rời Sự kiện" (`CheckerListItem.left`) hiện "Đã rời" và chỉ Owner khôi
 * phục được. Kiểm bằng Vitest môi trường node; giờ luôn theo
 * giờ Việt Nam (không theo múi giờ máy).
 */

type Badge = { label: string; tone: StatusTone };

// ---------------------------------------------------------------------------------------------------------------
// Khối "CTV soát vé" ở tab Check-in
// ---------------------------------------------------------------------------------------------------------------

/** Chưa có người soát vé nào ở Sự kiện. */
export const NO_CHECKERS = 'Chưa có người soát vé nào.';

/** Tài khoản của CTV không còn (api trả `name` và `email` đều `null`). */
export const DELETED_ACCOUNT = 'Tài khoản đã xóa';

/** Lý do tắt "Khôi phục": cùng nguồn "đã kết thúc" với "Tạo link mới" (`isEventEnded` của dashboard). */
export const RESTORE_DISABLED_ENDED = 'Sự kiện đã kết thúc';
/** Lý do tắt "Khôi phục" khi Sự kiện đã hủy (Story 7.1); thắng "đã kết thúc" (đã hủy và đã quá giờ kết thúc). */
export const RESTORE_DISABLED_CANCELLED = 'Sự kiện đã hủy';
/** Lý do tắt "Khôi phục" với người không phải Owner khi CTV tự "Rời Sự kiện" (api: `403 FORBIDDEN_ROLE`). */
export const RESTORE_DISABLED_LEFT = 'Người này đã tự rời. Chỉ Owner khôi phục được.';

export const CHECKER_STATUS_BADGE: Readonly<Record<CheckerStatus, Badge>> = {
  [CheckerStatus.ACTIVE]: { label: 'Đang hoạt động', tone: 'success' },
  [CheckerStatus.REVOKED]: { label: 'Đã thu hồi', tone: 'neutral' },
};

/** Nhãn của dòng `revoked` do chính CTV tự "Rời Sự kiện" (`left`): cùng nhãn với tab Thành viên. */
export const CHECKER_LEFT_BADGE: Badge = EVENT_MEMBER_LEFT_BADGE;

/** Nhãn nút của mỗi thao tác. */
export const CHECKER_ACTION_LABEL: Readonly<Record<CheckerAction, string>> = {
  [CheckerAction.REVOKE]: 'Thu hồi',
  [CheckerAction.RESTORE]: 'Khôi phục',
};

/** Thao tác hiện ở hàng CTV có trạng thái này: `active` → "Thu hồi", `revoked` → "Khôi phục". */
export const checkerActionOf = (status: CheckerStatus): CheckerAction =>
  status === CheckerStatus.ACTIVE ? CheckerAction.REVOKE : CheckerAction.RESTORE;

/**
 * Tên gọi CTV trong hộp xác nhận và toast: tên hiển thị của Tài khoản Thành viên, rồi tên, email, số điện thoại (Tài khoản
 * Tickee cũ), tài khoản không còn thì "CTV này".
 */
export const checkerName = (checker: Pick<CheckerListItem, 'displayName' | 'name' | 'email' | 'phone'>): string =>
  checker.displayName ?? checker.name ?? checker.email ?? checker.phone ?? 'CTV này';

export type CheckerRowView = {
  /**
   * Dòng chính: tên hiển thị (Tài khoản Thành viên); Tài khoản Tickee cũ: tên, không có thì email, rồi số điện thoại, tài
   * khoản không còn thì `DELETED_ACCOUNT`.
   */
  label: string;
  /** Tên đăng nhập (đơn cách) của Tài khoản Thành viên; `null` với Tài khoản Tickee cũ. */
  username: string | null;
  /**
   * Dòng `text-meta` dưới tên: email, không có email thì số điện thoại; `null` khi dòng chính đã là liên hệ (không có
   * tên) hoặc tài khoản không còn.
   */
  contact: string | null;
  /** "Gán lúc HH:mm dd/MM/yyyy" (Tài khoản Thành viên) hoặc "Nhận lúc …" (giờ Việt Nam). */
  accepted: string;
  /**
   * Trạng thái dòng; dòng `active` đã hết quyền (Sự kiện đã kết thúc, Story 11.4) → "Hết quyền", dòng `active` của Tài
   * khoản Thành viên đang khóa → "Tài khoản đã khóa" (đều neutral, như tab Thành viên).
   */
  badge: Badge;
  action: CheckerAction;
  actionLabel: string;
  /**
   * Lý do tắt nút; `null` = bấm được. Chỉ "Khôi phục" bị tắt (Sự kiện đã hủy hoặc đã kết thúc, hoặc CTV tự rời mà người
   * xem không phải Owner); "Thu hồi" luôn bấm được.
   */
  disabledReason: string | null;
};

/** Trạng thái của Sự kiện đang hiện mà "Khôi phục" phải xét. */
export type CheckerEventState = {
  /** `status = cancelled` (Story 7.1). */
  cancelled: boolean;
  /** Đã kết thúc (`isEventEnded`; trả `false` cho Sự kiện đã hủy). */
  ended: boolean;
};

/**
 * Lý do tắt "Khôi phục": đã hủy thắng đã kết thúc (api kiểm `EVENT_CANCELLED` trước `EVENT_ALREADY_ENDED`), rồi tới CTV
 * tự rời mà người xem không phải Owner (`ownerBlocked`).
 */
const restoreDisabledReason = ({ cancelled, ended }: CheckerEventState, ownerBlocked: boolean): string | null => {
  if (cancelled) return RESTORE_DISABLED_CANCELLED;
  if (ended) return RESTORE_DISABLED_ENDED;
  if (ownerBlocked) return RESTORE_DISABLED_LEFT;
  return null;
};

/**
 * Hàng của một CTV trong Sự kiện đang hiện (`event`: đã hủy, đã kết thúc). `viewerIsOwner`: người xem là Owner của BTC;
 * dòng tự rời (`left`) chỉ Owner khôi phục được.
 */
export function checkerRowView(
  checker: CheckerListItem,
  event: CheckerEventState,
  viewerIsOwner: boolean,
): CheckerRowView {
  const action = checkerActionOf(checker.status);
  const left = checker.status === CheckerStatus.REVOKED && checker.left;
  const member = checker.username !== null;
  return {
    label: checker.displayName ?? checker.name ?? checker.email ?? checker.phone ?? DELETED_ACCOUNT,
    username: checker.username,
    contact: !member && checker.name !== null ? (checker.email ?? checker.phone) : null,
    accepted: `${member ? 'Gán lúc' : 'Nhận lúc'} ${formatVnDateTime(checker.acceptedAt)}`,
    badge: left
      ? CHECKER_LEFT_BADGE
      : checker.status === CheckerStatus.ACTIVE && checker.expired
        ? EVENT_MEMBER_EXPIRED_BADGE
        : checker.status === CheckerStatus.ACTIVE && checker.accountStatus === EventMemberAccountStatus.DISABLED
          ? ACCOUNT_DISABLED_BADGE
          : CHECKER_STATUS_BADGE[checker.status],
    action,
    actionLabel: CHECKER_ACTION_LABEL[action],
    disabledReason: action === CheckerAction.RESTORE ? restoreDisabledReason(event, left && !viewerIsOwner) : null,
  };
}

export type CheckerDialogView = {
  title: string;
  /** Hậu quả của thao tác. */
  description: string;
  confirmLabel: string;
  /** "Thu hồi" phá hủy quyền (`destructive`); "Khôi phục" là xác nhận thường (`primary-on-light`). */
  confirmVariant: 'destructive' | 'primary-on-light';
  failureTitle: string;
  /** Toast sau khi xong. */
  success: string;
};

/** Hộp xác nhận "Thu hồi" / "Khôi phục" cho CTV `name` (`checkerName`). */
export function checkerDialogView(action: CheckerAction, name: string): CheckerDialogView {
  if (action === CheckerAction.REVOKE) {
    return {
      title: `Thu hồi quyền soát vé của ${name}?`,
      description: `${name} không quét hay tra tay được nữa, có hiệu lực từ lượt quét kế tiếp. Bạn có thể khôi phục sau.`,
      confirmLabel: 'Thu hồi',
      confirmVariant: 'destructive',
      failureTitle: 'Chưa thu hồi được',
      success: `Đã thu hồi quyền soát vé của ${name}.`,
    };
  }
  return {
    title: `Khôi phục quyền soát vé cho ${name}?`,
    description: `${name} quét và tra tay lại được cho Sự kiện này tới khi Sự kiện kết thúc.`,
    confirmLabel: 'Khôi phục',
    confirmVariant: 'primary-on-light',
    failureTitle: 'Chưa khôi phục được',
    success: `Đã khôi phục quyền soát vé cho ${name}.`,
  };
}

/** `404`: CTV (hoặc Sự kiện) không còn ở server; danh sách được tải lại. */
export const CHECKER_GONE_MESSAGE = 'CTV này không còn trong Sự kiện. Đã tải lại danh sách.';
/** `409 EVENT_ALREADY_ENDED` khi "Khôi phục": Sự kiện vừa kết thúc ở server; Sự kiện và danh sách được tải lại. */
export const RESTORE_ENDED_MESSAGE = 'Sự kiện đã kết thúc, không khôi phục được CTV. Đã tải lại.';
/** `409 EVENT_CANCELLED` khi "Khôi phục" (Story 7.1): Sự kiện vừa bị hủy ở server; tải lại Sự kiện và danh sách. */
export const RESTORE_CANCELLED_MESSAGE = 'Sự kiện đã hủy, không khôi phục được CTV. Đã tải lại.';
/**
 * `409 EVENT_ACCESS_WINDOW_CLOSED` khi "Khôi phục" hay gán (Story 11.4, thay `EVENT_ALREADY_ENDED`/`EVENT_CANCELLED` ở
 * hai đường này): Sự kiện vừa qua mốc kết thúc hoặc vừa hủy ở server; tải lại Sự kiện và danh sách.
 */
export const WINDOW_CLOSED_STALE_MESSAGE = `${ACCESS_WINDOW_CLOSED_MESSAGE} Đã tải lại.`;

/**
 * Lỗi "không còn" của thu hồi / khôi phục: CTV lạ hay của Sự kiện khác (`NOT_FOUND`), Sự kiện không còn, Tài khoản Thành
 * viên đã xóa, hoặc dòng vừa được Owner đổi sang tập quyền khác bộ Soát vé (`EVENT_MEMBER_NOT_SCANNER`, Story 11.3).
 */
export const isCheckerGone = (error: unknown): boolean =>
  error instanceof ApiError &&
  (
    [
      ErrorCode.NOT_FOUND,
      ErrorCode.EVENT_NOT_FOUND,
      ErrorCode.MEMBER_ACCOUNT_NOT_FOUND,
      ErrorCode.EVENT_MEMBER_NOT_SCANNER,
    ] as ErrorCode[]
  ).includes(error.code);

/**
 * Toast của lỗi "Khôi phục" do dữ liệu Sự kiện trên trang đã cũ: Sự kiện đã kết thúc (`EVENT_ALREADY_ENDED`) hoặc đã
 * hủy (`EVENT_CANCELLED`, Story 7.1) ở server; nơi gọi đóng hộp xác nhận và tải lại. Lỗi khác → `null` (báo trong hộp).
 */
export function restoreStaleMessage(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  if (error.code === ErrorCode.EVENT_CANCELLED) return RESTORE_CANCELLED_MESSAGE;
  if (error.code === ErrorCode.EVENT_ALREADY_ENDED) return RESTORE_ENDED_MESSAGE;
  if (error.code === ErrorCode.EVENT_ACCESS_WINDOW_CLOSED) return WINDOW_CLOSED_STALE_MESSAGE;
  return null;
}

/**
 * `403 FORBIDDEN_ROLE` khi "Khôi phục": CTV vừa tự "Rời Sự kiện" mà danh sách trên trang còn cũ (chỉ Owner khôi phục
 * được), hoặc người xem vừa mất quyền. Nơi gọi đóng hộp xác nhận, toast câu của api và tải lại danh sách.
 */
export const isRestoreForbidden = (action: CheckerAction, error: unknown): boolean =>
  action === CheckerAction.RESTORE && error instanceof ApiError && error.code === ErrorCode.FORBIDDEN_ROLE;

// ---------------------------------------------------------------------------------------------------------------
// Gán người soát vé (Story 11.3, `checkin-progress`)
// ---------------------------------------------------------------------------------------------------------------

export const ASSIGN_CHECKER_LABEL = 'Gán soát vé';
/** Thay ô chọn và "Gán soát vé" sau mốc kết thúc (Story 11.4). */
export const CHECKER_ASSIGN_ENDED = 'Sự kiện đã kết thúc — không gán thêm người soát vé.';
/** BTC chưa có Tài khoản Thành viên nào, người xem không phải Owner. */
export const NO_MEMBER_ACCOUNTS_ASK = 'Nhờ BTC tạo tài khoản.';
/** BTC chưa có Tài khoản Thành viên nào, người xem là Owner: link sang trang Thành viên. */
export const CREATE_MEMBER_ACCOUNT_LINK = 'Tạo Tài khoản Thành viên';
/** Mọi Tài khoản Thành viên của BTC đã có dòng ở Sự kiện. */
export const ALL_ACCOUNTS_ASSIGNED = 'Mọi tài khoản của BTC đã có trong Sự kiện này.';
export const CHECKER_ACCOUNT_REQUIRED = 'Chọn một tài khoản.';
export const ASSIGN_CHECKER_FAILED_TITLE = 'Chưa gán được';
/** Tài khoản vừa có dòng ở Sự kiện (gán ở nơi khác) hoặc không còn trong BTC: ô chọn tải lại. */
export const ASSIGNABLE_STALE_MESSAGE = 'Tài khoản này không còn gán được. Đã tải lại danh sách.';

/** Ô chọn của khối gán: trạng thái rỗng theo người xem, hoặc danh sách để chọn. */
export type AssignableView =
  | { kind: 'no-accounts'; owner: boolean }
  | { kind: 'all-assigned' }
  | { kind: 'pick' };

export const assignableViewOf = (
  list: { accounts: readonly unknown[]; organizationHasAccounts: boolean },
  viewerIsOwner: boolean,
): AssignableView => {
  if (!list.organizationHasAccounts) return { kind: 'no-accounts', owner: viewerIsOwner };
  if (list.accounts.length === 0) return { kind: 'all-assigned' };
  return { kind: 'pick' };
};

/** Lỗi gán làm ô chọn cũ: tài khoản đã có dòng (`409 EVENT_MEMBER_ASSIGNED`) hoặc không còn (`404`). */
export const isAssignableStale = (error: unknown): boolean =>
  error instanceof ApiError &&
  (error.code === ErrorCode.EVENT_MEMBER_ASSIGNED || error.code === ErrorCode.MEMBER_ACCOUNT_NOT_FOUND);

/** `409 EVENT_ALREADY_ENDED` khi gán: Sự kiện vừa kết thúc ở server; tải lại Sự kiện và ô chọn. */
export const ASSIGN_ENDED_MESSAGE = 'Sự kiện đã kết thúc, không gán được người soát vé. Đã tải lại.';
/** `409 EVENT_CANCELLED` khi gán (Story 7.1): Sự kiện vừa bị hủy ở server; tải lại Sự kiện và ô chọn. */
export const ASSIGN_CANCELLED_MESSAGE = 'Sự kiện đã hủy, không gán được người soát vé. Đã tải lại.';

/** Câu toast khi lệnh gán gặp Sự kiện vừa hủy / vừa kết thúc ở server; lỗi khác → `null`. */
export function assignEventStaleMessage(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  if (error.code === ErrorCode.EVENT_CANCELLED) return ASSIGN_CANCELLED_MESSAGE;
  if (error.code === ErrorCode.EVENT_ALREADY_ENDED) return ASSIGN_ENDED_MESSAGE;
  if (error.code === ErrorCode.EVENT_ACCESS_WINDOW_CLOSED) return WINDOW_CLOSED_STALE_MESSAGE;
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Màn hết quyền của Màn quét (UX-DR33)
// ---------------------------------------------------------------------------------------------------------------

/** Tiêu đề màn hết quyền khi CTV bị thu hồi, Sự kiện đã kết thúc hoặc đã hủy. */
export const NO_LONGER_CHECKER = 'Bạn không còn quyền soát vé cho Sự kiện này.';
/** Dòng mô tả thêm khi lý do là `EVENT_ENDED`. */
export const EVENT_ENDED_NOTE = 'Sự kiện đã kết thúc.';
/** Dòng mô tả thêm khi lý do là `CHECKIN_EVENT_CANCELLED` (Story 7.1). */
export const EVENT_CANCELLED_NOTE = 'Sự kiện đã hủy.';
/** Thành viên của Sự kiện mở Màn quét mà không có quyền Soát vé (`FORBIDDEN_ROLE`, Story 10.4). */
export const NO_SCAN_PERMISSION = 'Bạn chưa có quyền Soát vé ở Sự kiện này.';
export const NO_SCAN_PERMISSION_NOTE = 'Nhờ BTC cấp thêm quyền.';

/**
 * `403` của route CTV làm Màn quét thành màn hết quyền (lúc tải, quét, tra tay và check-in tay): người xem không quét
 * được Sự kiện này (`NOT_A_MEMBER`, cả Sự kiện lạ hay id sai dạng), quyền ở Sự kiện đã bị thu hồi
 * (`EVENT_ACCESS_REVOKED` của guard), Sự kiện đã kết thúc với CTV (`EVENT_ENDED`), Sự kiện đã hủy với CTV
 * (`CHECKIN_EVENT_CANCELLED`, Story 7.1), hoặc người xem là thành viên của Sự kiện mà không có (hay vừa mất) quyền Soát vé
 * (`FORBIDDEN_ROLE`, Story 10.4).
 */
export const NO_ACCESS_CODES: readonly ErrorCode[] = [
  ErrorCode.NOT_A_MEMBER,
  ErrorCode.EVENT_ACCESS_REVOKED,
  ErrorCode.EVENT_ENDED,
  ErrorCode.CHECKIN_EVENT_CANCELLED,
  ErrorCode.FORBIDDEN_ROLE,
  ErrorCode.EVENT_ACCESS_EXPIRED,
];

export const isNoAccessError = (error: unknown): boolean =>
  error instanceof ApiError && NO_ACCESS_CODES.includes(error.code);

export type NoAccessView = { title: string; description: string | null };

/**
 * Màn hết quyền của một lỗi `isNoAccessError`: `EVENT_ENDED` → `NO_LONGER_CHECKER` kèm `EVENT_ENDED_NOTE`;
 * `CHECKIN_EVENT_CANCELLED` → `NO_LONGER_CHECKER` kèm `EVENT_CANCELLED_NOTE`; `FORBIDDEN_ROLE` → `NO_SCAN_PERMISSION` kèm
 * `NO_SCAN_PERMISSION_NOTE`; còn lại → câu của api (không lộ tên Sự kiện), không có dòng mô tả.
 */
export function noAccessView(error: unknown): NoAccessView {
  if (error instanceof ApiError && (error.code === ErrorCode.EVENT_ENDED || error.code === ErrorCode.EVENT_ACCESS_EXPIRED)) {
    return { title: NO_LONGER_CHECKER, description: EVENT_ENDED_NOTE };
  }
  if (error instanceof ApiError && error.code === ErrorCode.CHECKIN_EVENT_CANCELLED) {
    return { title: NO_LONGER_CHECKER, description: EVENT_CANCELLED_NOTE };
  }
  if (error instanceof ApiError && error.code === ErrorCode.FORBIDDEN_ROLE) {
    return { title: NO_SCAN_PERMISSION, description: NO_SCAN_PERMISSION_NOTE };
  }
  return { title: messageOf(error), description: null };
}
