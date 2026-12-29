import {
  checkinScanPath,
  DASHBOARD_EVENT_PERMISSIONS,
  eventEntryOf,
  eventPath,
  eventViewOf,
  organizationDashboardPath,
  reviewQueuePath,
  Role,
  roleHasPermission,
  type EventEntry,
  type EventMembership,
  type EventPermission,
  type EventTabKey,
  type EventView,
  type EventViewer,
  type Landing,
  type MembershipList,
  type OrgPermission,
} from '@tickee/contracts';

/*
 * Người xem dashboard của một BTC (Story 10.4, AD-26): Owner, hoặc Thành viên Sự kiện (`member`) với tập quyền theo
 * từng Sự kiện được giao. Mọi quyết định hiện/ẩn của web đi qua các hàm ở đây và `eventViewOf` / `landingOf` của
 * contracts; component không so vai, không viết tay danh sách quyền. Api vẫn là nơi chặn thật.
 */

export type Viewer = 'owner' | 'member';

/** Người xem có quyền cấp BTC `permission` không: nhóm quyền này chỉ Owner có (FR-4, `roleHasPermission` của contracts). */
export const viewerHasOrgPermission = (viewer: Viewer, permission: OrgPermission): boolean =>
  viewer === Role.OWNER && roleHasPermission(Role.OWNER, permission);

/**
 * BTC đang mở trong dashboard và quyền của người xem ở đó. Owner: `events` rỗng (có sẵn mọi quyền ở mọi Sự kiện).
 * Thành viên: `events` là các Sự kiện được giao ở BTC này (`GET /v1/me/memberships`).
 */
export type OrganizationAccess = {
  id: string;
  name: string;
  viewer: Viewer;
  events: readonly EventMembership[];
};

const sameId = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/**
 * Quyền của tài khoản ở BTC `orgId` theo memberships: Owner của BTC → `owner`; có Sự kiện được giao ở BTC → `member`
 * (tên BTC lấy từ memberships); không có gì → `null`. `id` là id api trả (so với `orgId` trên URL không phân biệt hoa thường).
 */
export function organizationAccessOf(memberships: MembershipList, orgId: string): OrganizationAccess | null {
  const owned = memberships.organizations.find((m) => sameId(m.organizationId, orgId));
  if (owned) return { id: owned.organizationId, name: owned.name, viewer: 'owner', events: [] };
  const events = memberships.events.filter((event) => sameId(event.organizationId, orgId));
  const first = events[0];
  return first ? { id: first.organizationId, name: first.organizationName, viewer: 'member', events } : null;
}

/** Sự kiện được giao `eventId` của thành viên ở BTC đang mở (`undefined`: Owner, hoặc Sự kiện không được giao). */
export const assignedEventOf = (access: OrganizationAccess, eventId: string): EventMembership | undefined =>
  access.events.find((event) => sameId(event.eventId, eventId));

/**
 * Người xem của Sự kiện `eventId` cho `eventViewOf`: `owner`, tập quyền của thành viên ở đúng Sự kiện đó, hoặc `null`
 * khi Sự kiện không được giao (với thành viên, Sự kiện đó như không tồn tại).
 */
export function eventViewerOf(access: OrganizationAccess, eventId: string): EventViewer | null {
  if (access.viewer === 'owner') return 'owner';
  return assignedEventOf(access, eventId)?.permissions ?? null;
}

/** Thứ người xem thấy ở Sự kiện `eventId`; `null` khi Sự kiện không được giao. */
export function eventViewFor(access: OrganizationAccess, eventId: string): EventView | null {
  const viewer = eventViewerOf(access, eventId);
  return viewer === null ? null : eventViewOf(viewer);
}

/** Các quyền cấp Sự kiện thành viên có ở ít nhất một Sự kiện của BTC đang mở (Owner: không dùng, có mọi quyền). */
export function organizationEventPermissions(access: OrganizationAccess): EventPermission[] {
  return [...new Set(access.events.flatMap((event) => event.permissions))];
}

/** Người xem có quyền `permission` ở ít nhất một Sự kiện của BTC đang mở (Owner: luôn có). */
export const hasEventPermissionSomewhere = (access: OrganizationAccess, permission: EventPermission): boolean =>
  access.viewer === 'owner' || access.events.some((event) => event.permissions.includes(permission));

/**
 * Người xem gọi được các route đọc chung của dashboard ở BTC này (thông báo trạng thái, stream cấp BTC, danh sách Sự
 * kiện, trạng thái bán): Owner, hoặc thành viên có một quyền dashboard ở ít nhất một Sự kiện (người chỉ Soát vé thì không).
 */
export const hasDashboardAccess = (access: OrganizationAccess): boolean =>
  access.viewer === 'owner' || DASHBOARD_EVENT_PERMISSIONS.some((p) => hasEventPermissionSomewhere(access, p));

/** `/btc/{orgId}/su-kien/{eventId}` kèm `?tab=`. */
export const eventTabPath = (organizationId: string, eventId: string, tab: EventTabKey): string =>
  `${eventPath(organizationId, eventId)}?tab=${tab}`;

/** Đường dẫn của một lối vào Sự kiện được giao (`eventEntryOf`). */
export function eventEntryPath(entry: EventEntry): string {
  if (entry.kind === 'scan') return checkinScanPath(entry.eventId);
  if (entry.kind === 'review-queue') return reviewQueuePath(entry.organizationId, entry.eventId);
  return eventTabPath(entry.organizationId, entry.eventId, entry.tab);
}

/** Đường dẫn vào một Sự kiện được giao: tab đầu tiên có quyền, Màn quét, hoặc trang "Cần xử lý". */
export const assignedEventPath = (membership: EventMembership): string => eventEntryPath(eventEntryOf(membership));

/** Đường dẫn của trang đích (`landingOf`); `null` khi trang đích là chính `/btc` (danh sách hoặc trạng thái rỗng). */
export function landingPath(landing: Landing): string | null {
  if (landing.kind === 'list' || landing.kind === 'empty') return null;
  if (landing.kind === 'organization') return organizationDashboardPath(landing.organizationId);
  return eventEntryPath(landing);
}

/** Tài khoản không là Owner của BTC nào mà có Sự kiện được giao: CTA và menu ghi "Sự kiện được giao", trang đích là `/btc`. */
export const landsOnAssignedEvents = (memberships: MembershipList): boolean =>
  memberships.organizations.length === 0 && memberships.events.length > 0;

/**
 * Chữ ký của tập quyền ở BTC đang mở: đổi khi memberships đổi. Dùng làm `key` cho nơi giữ stream SSE (quyền của stream
 * chụp lúc mở, nên memberships đổi thì mở lại) và để biết lần tải lại memberships có đổi quyền không.
 */
export const accessSignature = (access: OrganizationAccess | null): string =>
  access === null
    ? 'none'
    : `${access.viewer}|${access.events.map((event) => `${event.eventId}:${[...event.permissions].sort().join(',')}`).join(';')}`;

/** `eventId` của trang Sự kiện đang mở (`/btc/{orgId}/su-kien/{eventId}[/…]`); không phải trang Sự kiện → `null`. */
export function eventIdOfPath(organizationId: string, pathname: string): string | null {
  const prefix = `${organizationDashboardPath(organizationId)}/su-kien/`.toLowerCase();
  if (!pathname.toLowerCase().startsWith(prefix)) return null;
  const segment = pathname.slice(prefix.length).split('/')[0] ?? '';
  // `tao` là trang tạo Sự kiện, không phải id.
  return segment === '' || segment === 'tao' ? null : segment;
}

const VIEWER_LABELS: Readonly<Record<Viewer, string>> = { owner: 'Owner', member: 'Thành viên Sự kiện' };

/** Nhãn của người xem ở BTC switcher. */
export const viewerLabel = (viewer: Viewer): string => VIEWER_LABELS[viewer];

/** Nhóm thời gian của một Sự kiện được giao (Story 11.1): đang diễn ra, sắp diễn ra, đã kết thúc (kể cả đã hủy). */
export type AssignedEventPhase = 'ongoing' | 'upcoming' | 'ended';

export function assignedEventPhase(
  event: Pick<EventMembership, 'status' | 'ended' | 'startsAt'>,
  now: number = Date.now(),
): AssignedEventPhase {
  if (event.ended || event.status === 'cancelled') return 'ended';
  return new Date(event.startsAt).getTime() <= now ? 'ongoing' : 'upcoming';
}

const PHASE_ORDER: Readonly<Record<AssignedEventPhase, number>> = { ongoing: 0, upcoming: 1, ended: 2 };

/**
 * Thứ tự danh sách "Sự kiện được giao" (EXPERIENCE.md, Story 11.1): đang diễn ra → sắp diễn ra → đã kết thúc. Hai nhóm
 * đầu theo giờ bắt đầu tăng dần (sắp tới trước); nhóm đã kết thúc theo giờ bắt đầu giảm dần (mới kết thúc trước).
 */
export function sortAssignedEvents<T extends Pick<EventMembership, 'status' | 'ended' | 'startsAt'>>(
  events: readonly T[],
  now: number = Date.now(),
): T[] {
  return [...events].sort((a, b) => {
    const pa = assignedEventPhase(a, now);
    const pb = assignedEventPhase(b, now);
    if (pa !== pb) return PHASE_ORDER[pa] - PHASE_ORDER[pb];
    const diff = new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
    return pa === 'ended' ? -diff : diff;
  });
}
