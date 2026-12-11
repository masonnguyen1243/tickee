import {
  CHECKIN_EVENT_PERMISSIONS,
  EventPermission,
  eventAccessWindow,
  formatEventDateTime,
  formatVnDate,
  permissionEndsAt,
  type EventDetail,
  type EventMembership,
} from '@tickee/contracts';

/*
 * Cửa sổ quyền của người không phải Owner ở một Sự kiện (Story 11.4, AD-14): quyền Soát vé hết ở mốc kết thúc
 * (`accessEndsAt` = giờ kết thúc thực tế, hoặc lúc hủy nếu sớm hơn), quyền khác hết sau ân hạn (`graceEndsAt`). Api là
 * nguồn quyết định (`403 EVENT_ACCESS_EXPIRED`, `409 EVENT_ACCESS_WINDOW_CLOSED`); web chỉ dùng để ẩn, tắt và hiện mốc.
 */

/** `open`: chưa tới mốc kết thúc · `ended`: quá mốc kết thúc (hoặc đã hủy), còn ân hạn · `closed`: quá ân hạn. */
export type EventAccessPhase = 'open' | 'ended' | 'closed';

type WindowInput = Pick<EventDetail, 'status' | 'effectiveEndAt' | 'endedManuallyAt'> & {
  cancelledAt?: string | null;
};

/** Mốc kết thúc và hết ân hạn của Sự kiện (ms). */
export function accessWindowOf(event: WindowInput): { accessEndsAt: number; graceEndsAt: number } {
  const window = eventAccessWindow({
    effectiveEndAt: new Date(event.effectiveEndAt),
    cancelledAt: event.cancelledAt ? new Date(event.cancelledAt) : null,
  });
  return { accessEndsAt: window.accessEndsAt.getTime(), graceEndsAt: window.graceEndsAt.getTime() };
}

/** Pha cửa sổ quyền của Sự kiện lúc `now`. Đã hủy (kể cả khi thiếu `cancelledAt`) hay đã bấm "Kết thúc" → ít nhất `ended`. */
export function eventAccessPhase(event: WindowInput, now: number = Date.now()): EventAccessPhase {
  const { accessEndsAt, graceEndsAt } = accessWindowOf(event);
  if (now >= graceEndsAt) return 'closed';
  if (event.status === 'cancelled' || event.endedManuallyAt != null || now >= accessEndsAt) return 'ended';
  return 'open';
}

/** Quyền không cấp thêm được ở pha này: sau mốc kết thúc là Soát vé và Quản lý CTV; sau ân hạn là mọi quyền. */
export function lockedPermissionsOf(phase: EventAccessPhase): readonly EventPermission[] {
  if (phase === 'closed') return Object.values(EventPermission);
  if (phase === 'ended') return [...CHECKIN_EVENT_PERMISSIONS, EventPermission.CHECKERS_MANAGE];
  return [];
}

/** Lý do tắt radio / checkbox quyền đã khóa sau mốc kết thúc (tab Thành viên). */
export const PERMISSION_LOCKED_REASON = 'Sự kiện đã kết thúc — không cấp thêm quyền soát vé.';
/** Thay form gán sau ân hạn. */
export const ACCESS_WINDOW_CLOSED_NOTE = 'Đã quá thời hạn cấp quyền cho Sự kiện này.';
/** `409 EVENT_ACCESS_WINDOW_CLOSED` của gán, khôi phục, sửa quyền. */
export const ACCESS_WINDOW_CLOSED_MESSAGE = 'Sự kiện đã quá thời hạn cấp quyền này.';
/** Badge neutral của dòng đã hết mọi quyền. */
export const ACCESS_EXPIRED_LABEL = 'Hết quyền';

/** Chữ phụ của dòng còn quyền ở Sự kiện đã kết thúc. */
export const accessUntilLabel = (accessEndsAt: string | null): string | null =>
  accessEndsAt ? `Còn quyền tới ${formatVnDate(accessEndsAt)}` : null;

/**
 * Mọi quyền Thành viên giữ ở Sự kiện (theo membership đọc lần cuối) đã tới mốc hết của chính nó lúc `now`: Soát vé ở
 * `accessEndsAt`, quyền khác ở `graceEndsAt`. Dùng để biết Sự kiện rời memberships vì hết hạn, không phải bị thu hồi
 * (người chỉ Soát vé mất Sự kiện ở `accessEndsAt`, khi `graceEndsAt` còn ở tương lai). Thiếu mốc (api cũ) → `false`.
 */
export function membershipExpired(
  membership: Pick<EventMembership, 'permissions' | 'accessEndsAt'> | undefined,
  now: number = Date.now(),
): boolean {
  if (!membership?.accessEndsAt || membership.permissions.length === 0) return false;
  const window = { effectiveEndAt: new Date(membership.accessEndsAt), cancelledAt: null };
  return membership.permissions.every((permission) => permissionEndsAt(permission, window).getTime() <= now);
}

// ---------------------------------------------------------------------------------------------------------------
// Banner ân hạn (Thành viên)
// ---------------------------------------------------------------------------------------------------------------

/**
 * Mốc hết ân hạn của Thành viên ở Sự kiện (ISO) khi Sự kiện đã qua mốc kết thúc mà còn ân hạn; `null` khi chưa kết thúc,
 * khi người xem là Owner (không có membership) hay api cũ chưa trả mốc.
 */
export function graceBannerEndsAt(
  membership: Pick<EventMembership, 'accessEndsAt' | 'graceEndsAt' | 'ended'> | null,
  now: number = Date.now(),
): string | null {
  if (!membership?.accessEndsAt || !membership.graceEndsAt) return null;
  const ended = membership.ended || new Date(membership.accessEndsAt).getTime() <= now;
  return ended && new Date(membership.graceEndsAt).getTime() > now ? membership.graceEndsAt : null;
}

export const graceBannerTitle = (graceEndsAt: string): string =>
  `Sự kiện đã kết thúc. Bạn còn xem và xử lý được tới ${formatEventDateTime(graceEndsAt)}.`;

const GRACE_DISMISSED_PREFIX = 'tickee:an-han-da-dong:';

export const graceBannerDismissKey = (orgId: string, eventId: string): string =>
  `${GRACE_DISMISSED_PREFIX}${orgId}:${eventId}`;

/** Banner ân hạn đã đóng trong phiên trình duyệt này chưa; storage bị chặn thì coi như chưa. */
export function isGraceBannerDismissed(orgId: string, eventId: string): boolean {
  try {
    return window.sessionStorage.getItem(graceBannerDismissKey(orgId, eventId)) === '1';
  } catch {
    return false;
  }
}

export function saveGraceBannerDismissed(orgId: string, eventId: string): void {
  try {
    window.sessionStorage.setItem(graceBannerDismissKey(orgId, eventId), '1');
  } catch {
    // Không lưu được: banner chỉ ẩn tới khi tải lại trang.
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Khóa giờ khi sửa Sự kiện
// ---------------------------------------------------------------------------------------------------------------

/** Chữ hướng dẫn dưới ô giờ chỉ đọc của Thành viên sau mốc kết thúc. */
export const TIME_LOCKED_HINT = 'Sự kiện đã kết thúc. Chỉ BTC đổi được giờ.';

/** Ô giờ chỉ đọc: người xem không phải Owner và Sự kiện đã qua giờ kết thúc thực tế (cùng luật với api). */
export const isTimeLocked = (
  event: Pick<EventDetail, 'effectiveEndAt' | 'endedManuallyAt'>,
  viewerIsOwner: boolean,
  now: number = Date.now(),
): boolean => !viewerIsOwner && (event.endedManuallyAt != null || new Date(event.effectiveEndAt).getTime() <= now);
