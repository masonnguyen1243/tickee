import { CHECKIN_EVENT_PERMISSIONS, DASHBOARD_EVENT_PERMISSIONS, EventPermission } from './roles.js';
import type { EventMembership, MembershipList } from './organization.js';

// ---------------------------------------------------------------------------------------------------------------
// Dashboard theo quyền của Thành viên Sự kiện (Story 10.4, AD-26, UX-DR34)
// ---------------------------------------------------------------------------------------------------------------

/*
 * Một nguồn cho mọi chỗ hiện/ẩn của web: tab của Sự kiện, khối trong tab, trang đích sau đăng nhập. Web không so vai
 * hay viết tay danh sách quyền ở component: nó hỏi `eventViewOf` và `landingOf`. Api vẫn là nơi chặn thật.
 */

/** Chỉ Owner: không tập quyền cấp Sự kiện nào mở được. */
export const OWNER_ONLY = 'owner-only';

/** Quyền của một tab hay một khối: đủ một trong các quyền cấp Sự kiện, hoặc chỉ Owner. */
export type EventViewRequirement = readonly EventPermission[] | typeof OWNER_ONLY;

/** Tab cấp Sự kiện, theo thứ tự hiển thị; khóa là giá trị `?tab=`. */
export const EVENT_TAB_KEYS = ['tong-quan', 'don', 'hang-ve', 'form-mua', 'check-in', 'thanh-vien', 'cai-dat'] as const;
export type EventTabKey = (typeof EVENT_TAB_KEYS)[number];

/** Quyền mở từng tab của Sự kiện (bảng "Always" của Story 10.4). */
export const EVENT_TAB_PERMISSIONS: Readonly<Record<EventTabKey, EventViewRequirement>> = {
  'tong-quan': [EventPermission.ORDERS_VIEW],
  don: [EventPermission.ORDERS_VIEW],
  'hang-ve': [EventPermission.EVENT_EDIT],
  'form-mua': [EventPermission.EVENT_EDIT],
  'check-in': [EventPermission.ORDERS_VIEW, EventPermission.CHECKERS_MANAGE],
  'thanh-vien': OWNER_ONLY,
  'cai-dat': [EventPermission.EVENT_EDIT, EventPermission.EVENT_LIFECYCLE],
};

/**
 * Khối con trong tab và ngoài tab:
 * - `info` (form thông tin ở Cài đặt), `setup` (trình thiết lập Sự kiện nháp): Sửa Sự kiện;
 * - `sheets` (Google Sheets): chỉ Owner (`sheets.manage`, Story 11.1);
 * - `lifecycle` (Ẩn, Hiện lại, Kết thúc, Hủy), `publish` (nút "Mở bán"): Vòng đời Sự kiện;
 * - `payout` (chọn tài khoản nhận tiền): chỉ Owner;
 * - `review-handle` (nút xử lý mục Cần xử lý, lối sang trang "Cần xử lý"): Xử lý "Cần xử lý";
 * - `checkin-progress` (khối tiến độ ở tab Check-in): Xem Đơn hoặc Soát vé;
 * - `checker-manage` (link mời và danh sách CTV): Quản lý CTV;
 * - `scan` (Màn quét): Soát vé.
 */
export const EVENT_BLOCK_PERMISSIONS = {
  info: [EventPermission.EVENT_EDIT],
  sheets: OWNER_ONLY,
  setup: [EventPermission.EVENT_EDIT],
  lifecycle: [EventPermission.EVENT_LIFECYCLE],
  publish: [EventPermission.EVENT_LIFECYCLE],
  payout: OWNER_ONLY,
  'review-handle': [EventPermission.REVIEW_QUEUE_HANDLE],
  'checkin-progress': [EventPermission.ORDERS_VIEW, EventPermission.CHECKIN_SCAN],
  'checker-manage': [EventPermission.CHECKERS_MANAGE],
  scan: [EventPermission.CHECKIN_SCAN],
} as const satisfies Record<string, EventViewRequirement>;
export type EventBlockKey = keyof typeof EVENT_BLOCK_PERMISSIONS;

/** Người xem một Sự kiện: Owner của BTC, hoặc tập quyền của Thành viên Sự kiện ở đúng Sự kiện đó. */
export type EventViewer = 'owner' | readonly EventPermission[];

const meets = (viewer: EventViewer, requirement: EventViewRequirement): boolean => {
  if (viewer === 'owner') return true;
  if (requirement === OWNER_ONLY) return false;
  return requirement.some((permission) => viewer.includes(permission));
};

/**
 * Chữ ký của người xem ở một Sự kiện: đổi khi tập quyền đổi. Web dùng làm `key` cho nơi giữ stream SSE của Sự kiện (quyền
 * của stream chụp lúc mở, nên quyền đổi thì mở lại).
 */
export const eventPermissionsSignature = (viewer: EventViewer): string =>
  viewer === 'owner' ? 'owner' : [...viewer].sort().join(',');

/** Thứ người xem thấy ở một Sự kiện. */
export interface EventView {
  /** Tab hiện được, theo thứ tự hiển thị. */
  tabs: EventTabKey[];
  /** Tab đầu tiên có quyền; `null` khi không tab nào (vd. chỉ Soát vé, hoặc chỉ Xử lý "Cần xử lý"). */
  firstTab: EventTabKey | null;
  /** Khối hiện được. */
  blocks: Readonly<Record<EventBlockKey, boolean>>;
  /**
   * Gọi được các route đọc chung của dashboard ở Sự kiện này (chi tiết Sự kiện, Hạng vé): Owner, hoặc có một quyền trong
   * `DASHBOARD_EVENT_PERMISSIONS`. Người chỉ Soát vé thì không: web không tải Sự kiện cho họ.
   */
  dashboard: boolean;
}

/** Tab, tab đầu tiên và khối mà `viewer` thấy ở một Sự kiện, suy từ hai bảng quyền ở trên. */
export function eventViewOf(viewer: EventViewer): EventView {
  const tabs = EVENT_TAB_KEYS.filter((tab) => meets(viewer, EVENT_TAB_PERMISSIONS[tab]));
  const blocks = Object.fromEntries(
    (Object.keys(EVENT_BLOCK_PERMISSIONS) as EventBlockKey[]).map((block) => [
      block,
      meets(viewer, EVENT_BLOCK_PERMISSIONS[block]),
    ]),
  ) as Record<EventBlockKey, boolean>;
  return { tabs, firstTab: tabs[0] ?? null, blocks, dashboard: meets(viewer, DASHBOARD_EVENT_PERMISSIONS) };
}

/**
 * Nguồn số liệu của khối tiến độ ở tab Check-in. `checkin`: `GET /v1/checkin/events/:eventId` (cần `checkin.scan`; với
 * người không phải Owner route này đóng khi Sự kiện kết thúc hoặc bị hủy, AD-14, truyền `scanClosed`). `overview`:
 * `GET …/overview` (cần `orders.view`; chỉ có số tổng). `null`: không có khối.
 */
export type CheckinProgressSource = 'checkin' | 'overview' | null;

export function checkinProgressSourceOf(viewer: EventViewer, scanClosed: boolean): CheckinProgressSource {
  if (viewer === 'owner') return 'checkin';
  if (viewer.includes(EventPermission.CHECKIN_SCAN) && !scanClosed) return 'checkin';
  if (viewer.includes(EventPermission.ORDERS_VIEW)) return 'overview';
  return null;
}

/** Tập quyền chỉ gồm quyền Soát vé (nằm trong bộ `scanner`): người này dùng Màn quét, không có tab nào. */
export const isScannerOnly = (permissions: readonly EventPermission[]): boolean =>
  permissions.length > 0 && permissions.every((permission) => CHECKIN_EVENT_PERMISSIONS.includes(permission));

/**
 * Lối vào một Sự kiện được giao: tab đầu tiên có quyền; không có tab nào thì Màn quét (có Soát vé), còn lại là trang
 * "Cần xử lý" của BTC (chỉ có quyền Xử lý "Cần xử lý").
 */
export type EventEntry =
  | { kind: 'event'; organizationId: string; eventId: string; tab: EventTabKey }
  | { kind: 'scan'; eventId: string }
  | { kind: 'review-queue'; organizationId: string; eventId: string };

export function eventEntryOf(
  membership: Pick<EventMembership, 'eventId' | 'organizationId' | 'permissions'>,
): EventEntry {
  const { eventId, organizationId, permissions } = membership;
  const { firstTab } = eventViewOf(permissions);
  if (firstTab) return { kind: 'event', organizationId, eventId, tab: firstTab };
  if (permissions.includes(EventPermission.CHECKIN_SCAN)) return { kind: 'scan', eventId };
  return { kind: 'review-queue', organizationId, eventId };
}

/**
 * Trang đích của một tài khoản (UX-DR34): Owner của ít nhất một BTC → BTC đầu tiên (như trước Story 10.4); không là
 * Owner mà có đúng một Sự kiện được giao → vào thẳng Sự kiện đó (`eventEntryOf`: tab đầu tiên có quyền, hoặc Màn quét
 * khi chỉ Soát vé); từ hai Sự kiện → danh sách "Sự kiện được giao"; không có gì → trạng thái rỗng.
 */
export type Landing =
  | { kind: 'organization'; organizationId: string }
  | { kind: 'list' }
  | { kind: 'empty' }
  | EventEntry;

export function landingOf(memberships: MembershipList): Landing {
  const organization = memberships.organizations[0];
  if (organization) return { kind: 'organization', organizationId: organization.organizationId };
  const [only, ...rest] = memberships.events;
  if (!only) return { kind: 'empty' };
  if (rest.length > 0) return { kind: 'list' };
  return eventEntryOf(only);
}
