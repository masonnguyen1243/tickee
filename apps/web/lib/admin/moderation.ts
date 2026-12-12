import {
  ADMIN_EVENT_REPORTS_API_PATH,
  ADMIN_PATH,
  adminEventCancelApiPath,
  adminEventCancelPreviewApiPath,
  adminEventLockApiPath,
  adminEventRefundsExportApiPath,
  adminEventReportApiPath,
  adminEventReportCloseApiPath,
  adminEventUnlockApiPath,
  adminOrganizationEventsApiPath,
  adminOrganizationLockApiPath,
  adminOrganizationUnlockApiPath,
  ModeratedOrganizationEventList,
  ErrorCode,
  EVENT_REFUNDS_CSV_FALLBACK_FILENAME,
  EVENT_REPORT_REASON_LABEL,
  EventCancelPreview,
  EventStatus as EventStatusValue,
  EventReportGroupDetail,
  EventReportGroupFilter,
  EventReportGroupList,
  EventReportsCloseResult,
  IDEMPOTENCY_KEY_HEADER,
  LOCK_REASON_MAX,
  LOCK_REASON_MIN,
  LockedEventCancelResult,
  LockStatus,
  ModerationTarget,
  type AdminEventReport,
  type EventReportGroupStatus,
  type EventReportReasonCount,
  type EventStatus,
  type ModeratedEvent,
  type ModeratedOrganization,
  type ModerationAction,
  type ModerationLogEntry,
} from '@tickee/contracts';

import type { StatusTone } from '@/components/tickee/tone';
import { apiDownload, apiRequest } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { hasErrorCode } from '@/lib/auth/api';
import { csvFilenameOf } from '@/lib/reporting/orders';

import { ADMIN_QUERY_KEY, EVENT_REPORTS_QUERY_KEY } from './api';

/*
 * Mục Báo cáo của Quản trị Tingee (Story 7.4-b, FR-35, R-1): hàm tải danh sách nhóm và chi tiết một nhóm, khóa TanStack
 * Query, gọi khóa/mở khóa Sự kiện hoặc BTC và "Đánh dấu đã xử lý" (header `Idempotency-Key`), kiểm lý do ở máy khách và
 * câu chữ của bảng, trang chi tiết và các `Dialog`. Hàm thuần (trừ hàm gọi api), kiểm bằng Vitest môi trường node.
 */

// ---------------------------------------------------------------------------------------------------------------
// Đường dẫn và khóa query
// ---------------------------------------------------------------------------------------------------------------

/** Giá trị `?tab=` của tab "Báo cáo" ở `/admin`. */
export const EVENT_REPORTS_TAB = 'bao-cao';

/** Tab "Báo cáo" của `/admin`: đích của "Quay lại" ở trang chi tiết. */
export const ADMIN_EVENT_REPORTS_TAB_PATH = `${ADMIN_PATH}?tab=${EVENT_REPORTS_TAB}`;

/** Danh sách nhóm theo bộ lọc (`pending` mặc định, hoặc `all`). */
export const eventReportGroupsQueryKey = (filter: EventReportGroupFilter) =>
  [...EVENT_REPORTS_QUERY_KEY, 'list', filter] as const;

/** Chi tiết nhóm báo cáo của một Sự kiện. */
export const eventReportGroupQueryKey = (eventId: string) => [...EVENT_REPORTS_QUERY_KEY, 'detail', eventId] as const;

/**
 * Số liệu xem trước lệnh hủy của admin (Story 7.5). Cố ý nằm ngoài gốc `ADMIN_QUERY_KEY`: `refresh()` sau khi hủy (hay
 * sau `409` đã chốt) invalidate gốc đó khi observer của `Dialog` còn `enabled`, nên khóa dưới gốc sẽ gọi lại
 * `cancel-preview` và ghi thêm một dòng `platform_admin.read`. `Dialog` vẫn tải mới mỗi lần mở (`staleTime: 0`,
 * `gcTime: 0`, `key` của `Dialog` đổi mỗi lần mở), nên không cần invalidate.
 */
export const adminEventCancelPreviewQueryKey = (eventId: string) => ['admin-event-cancel-preview', eventId] as const;

/** Sự kiện `published`/`hidden`/`cancelled` của một BTC ở thẻ BTC (Story 7.5, Quyết định 7). */
export const adminOrganizationEventsQueryKey = (organizationId: string) =>
  [...ADMIN_QUERY_KEY, 'organization-events', organizationId] as const;

// ---------------------------------------------------------------------------------------------------------------
// Gọi api
// ---------------------------------------------------------------------------------------------------------------

/**
 * `GET /v1/admin/event-reports?status=pending|all`: nhóm có báo cáo mới nhất trước; `[]` khi chưa có (mỗi lần gọi api ghi
 * một dòng audit `platform_admin.read`).
 */
export const fetchEventReportGroups = (filter: EventReportGroupFilter, signal?: AbortSignal) =>
  apiRequest(`${ADMIN_EVENT_REPORTS_API_PATH}?status=${encodeURIComponent(filter)}`, {
    schema: EventReportGroupList,
    init: { signal },
  });

/** `GET /v1/admin/event-reports/:eventId`: báo cáo, khóa của Sự kiện và BTC, nhật ký. Nháp hay id sai → `EVENT_NOT_FOUND`. */
export const fetchEventReportGroup = (eventId: string, signal?: AbortSignal) =>
  apiRequest(adminEventReportApiPath(eventId), { schema: EventReportGroupDetail, init: { signal } });

/** Khóa hay mở khóa. */
export const ModerationKind = {
  LOCK: 'lock',
  UNLOCK: 'unlock',
} as const;
export type ModerationKind = (typeof ModerationKind)[keyof typeof ModerationKind];

/** Một thao tác khóa/mở khóa: đối tượng (`id` của Sự kiện hoặc BTC) và lý do người dùng nhập. */
export type ModerationRequest = { kind: ModerationKind; target: ModerationTarget; id: string; reason: string };

/** Đường API (sau `/v1`) của thao tác. */
export function moderationApiPath({ kind, target, id }: Pick<ModerationRequest, 'kind' | 'target' | 'id'>): string {
  if (target === ModerationTarget.EVENT) {
    return kind === ModerationKind.LOCK ? adminEventLockApiPath(id) : adminEventUnlockApiPath(id);
  }
  return kind === ModerationKind.LOCK ? adminOrganizationLockApiPath(id) : adminOrganizationUnlockApiPath(id);
}

/**
 * `POST /v1/admin/events/:eventId/lock|unlock` hoặc `/v1/admin/organizations/:orgId/lock|unlock`, body `{ reason }` (đã
 * `trim`), header `Idempotency-Key`: nơi gọi sinh một khóa mỗi lần mở `Dialog` và giữ nguyên khi gửi lại ("Thử
 * lại"). Đối tượng đã ở kết quả đó → `200` trạng thái hiện tại.
 */
export const postModeration = (request: ModerationRequest, idempotencyKey: string) =>
  apiRequest(moderationApiPath(request), {
    schema: LockStatus,
    init: {
      method: 'POST',
      headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey },
      body: JSON.stringify({ reason: request.reason.trim() }),
    },
  });

/**
 * "Đánh dấu đã xử lý": `POST /v1/admin/event-reports/:eventId/close`, header `Idempotency-Key`, không body. Mọi báo cáo
 * `open` của Sự kiện → `closed`; không còn báo cáo `open` → `200` với `closedCount` 0.
 */
export const postCloseEventReports = (eventId: string, idempotencyKey: string) =>
  apiRequest(adminEventReportCloseApiPath(eventId), {
    schema: EventReportsCloseResult,
    init: { method: 'POST', headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey } },
  });

/**
 * Lỗi đã chốt của một thao tác (`404` đối tượng không còn, `400` dữ liệu sai): gửi lại cùng khóa cũng hỏng y vậy, nên bỏ
 * khóa, đóng `Dialog`, báo bằng toast và tải lại. Lỗi khác (mạng, 5xx) giữ `Dialog` và khóa để "Thử lại".
 */
export const isSettledModerationError = (error: unknown): boolean =>
  error instanceof ApiError && (error.status === 404 || error.status === 400);

// ---------------------------------------------------------------------------------------------------------------
// Hủy Sự kiện đang bị khóa (Story 7.5)
// ---------------------------------------------------------------------------------------------------------------

/**
 * `GET /v1/admin/events/:eventId/cancel-preview`: số Vé `valid` và số Người mua sẽ nhận email nếu hủy lúc này (cùng cách
 * đếm với `cancel-preview` của BTC). Nháp hay id sai → `EVENT_NOT_FOUND`.
 */
export const fetchAdminEventCancelPreview = (eventId: string, signal?: AbortSignal) =>
  apiRequest(adminEventCancelPreviewApiPath(eventId), { schema: EventCancelPreview, init: { signal } });

/** `GET /v1/admin/organizations/:orgId/events`: Sự kiện `published`/`hidden`/`cancelled` của BTC, mới tạo trước. */
export const fetchAdminOrganizationEvents = (organizationId: string, signal?: AbortSignal) =>
  apiRequest(adminOrganizationEventsApiPath(organizationId), { schema: ModeratedOrganizationEventList, init: { signal } });

/**
 * `POST /v1/admin/events/:eventId/cancel`, body `{ reason }` (đã `trim`), header `Idempotency-Key`: như khóa, nơi gọi
 * sinh một khóa mỗi lần mở `Dialog` và giữ nguyên khi "Thử lại".
 */
export const postLockedEventCancel = (eventId: string, reason: string, idempotencyKey: string) =>
  apiRequest(adminEventCancelApiPath(eventId), {
    schema: LockedEventCancelResult,
    init: {
      method: 'POST',
      headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey },
      body: JSON.stringify({ reason: reason.trim() }),
    },
  });

/**
 * Lỗi đã chốt của lệnh hủy: như khóa (`404`, `400`), thêm `409 EVENT_STATUS_CONFLICT` (Sự kiện vừa bị hủy, kể cả do lần
 * gửi trước đã thành công) và `409 EVENT_NOT_LOCKED` (vừa bị mở khóa): đóng `Dialog`, toast, tải lại.
 */
export const isSettledLockedEventCancelError = (error: unknown): boolean =>
  isSettledModerationError(error) ||
  hasErrorCode(error, ErrorCode.EVENT_STATUS_CONFLICT) ||
  hasErrorCode(error, ErrorCode.EVENT_NOT_LOCKED);

/** Hủy được từ `/admin`: Sự kiện đang bán hoặc ẩn (kể cả đã quá giờ kết thúc) và Sự kiện hoặc BTC đang bị khóa. */
export const canCancelLockedEvent = (
  event: Pick<ModeratedEvent, 'status' | 'lock'>,
  organization: Pick<ModeratedOrganization, 'lock'>,
): boolean =>
  (event.status === EventStatusValue.PUBLISHED || event.status === EventStatusValue.HIDDEN) &&
  (event.lock !== null || organization.lock !== null);

/** Một lần tải CSV: nội dung và tên file. */
export interface AdminRefundsCsv {
  blob: Blob;
  filename: string;
}

/**
 * `GET /v1/admin/events/:eventId/refunds/export`: tải trọn file CSV hoàn tiền (cùng file với CSV của BTC); tên file từ
 * `Content-Disposition`. Sự kiện chưa hủy → `EVENT_NOT_CANCELLED`.
 */
export async function downloadAdminEventRefundsCsv(eventId: string): Promise<AdminRefundsCsv> {
  const { blob, headers } = await apiDownload(adminEventRefundsExportApiPath(eventId));
  return { blob, filename: csvFilenameOf(headers.get('content-disposition'), EVENT_REFUNDS_CSV_FALLBACK_FILENAME) };
}

// ---------------------------------------------------------------------------------------------------------------
// Lý do khóa / mở khóa
// ---------------------------------------------------------------------------------------------------------------

/** Lỗi tại ô "Lý do" (kiểm sau `trim`, như `LockRequest` của api); `null` khi hợp lệ. */
export function lockReasonError(reason: string): string | null {
  const length = reason.trim().length;
  if (length === 0) return 'Nhập lý do.';
  if (length < LOCK_REASON_MIN) return `Lý do cần ít nhất ${LOCK_REASON_MIN} ký tự.`;
  if (length > LOCK_REASON_MAX) return `Lý do tối đa ${LOCK_REASON_MAX} ký tự.`;
  return null;
}

/** Dòng gợi ý kèm bộ đếm dưới ô "Lý do". */
export const lockReasonHint = (reason: string): string =>
  `Bắt buộc, từ ${LOCK_REASON_MIN} đến ${LOCK_REASON_MAX} ký tự · ${reason.trim().length}/${LOCK_REASON_MAX}`;

// ---------------------------------------------------------------------------------------------------------------
// Nhãn
// ---------------------------------------------------------------------------------------------------------------

type Badge = { label: string; tone: StatusTone };

/** Badge danger của Sự kiện hay BTC đang bị khóa. */
export const LOCKED_LABEL = 'Bị khóa';

/** Trạng thái xử lý của một nhóm: "Chờ xử lý" khi còn báo cáo `open`, không thì "Đã xử lý". */
export const EVENT_REPORT_GROUP_STATUS_BADGE: Readonly<Record<EventReportGroupStatus, Badge>> = {
  pending: { label: 'Chờ xử lý', tone: 'warning' },
  resolved: { label: 'Đã xử lý', tone: 'neutral' },
};

/** Trạng thái của một báo cáo trong chi tiết nhóm. */
export const EVENT_REPORT_STATUS_BADGE: Readonly<Record<AdminEventReport['status'], Badge>> = {
  open: EVENT_REPORT_GROUP_STATUS_BADGE.pending,
  closed: EVENT_REPORT_GROUP_STATUS_BADGE.resolved,
};

/** Nhãn của hai bộ lọc danh sách nhóm ("Chờ xử lý" mặc định). */
export const EVENT_REPORT_FILTER_LABEL: Readonly<Record<EventReportGroupFilter, string>> = {
  [EventReportGroupFilter.PENDING]: 'Chờ xử lý',
  [EventReportGroupFilter.ALL]: 'Tất cả',
};

/** Thứ tự hiện của bộ lọc. */
export const EVENT_REPORT_FILTERS: readonly EventReportGroupFilter[] = [
  EventReportGroupFilter.PENDING,
  EventReportGroupFilter.ALL,
];

/** Trạng thái Sự kiện ở trang chi tiết (trục `status`; khóa hiện riêng bằng badge "Bị khóa"). */
export const EVENT_STATUS_LABEL: Readonly<Record<EventStatus, string>> = {
  draft: 'Nháp',
  published: 'Đã mở bán',
  hidden: 'Ẩn',
  cancelled: 'Đã hủy',
};

/** Lý do kèm số báo cáo, vd. "Lừa đảo, thu tiền mà không tổ chức (2)". */
export const reasonCountLabel = ({ reason, count }: EventReportReasonCount): string =>
  `${EVENT_REPORT_REASON_LABEL[reason]} (${count})`;

/** Số báo cáo mở trên tổng số báo cáo của nhóm, vd. "2/3". */
export const reportCountLabel = (openCount: number, reportCount: number): string => `${openCount}/${reportCount}`;

/** Tên đối tượng bị khóa. */
export const MODERATION_TARGET_LABEL: Readonly<Record<ModerationTarget, string>> = {
  event: 'Sự kiện',
  organization: 'BTC',
};

/** Hành động của một dòng nhật ký. */
export const MODERATION_ACTION_LABEL: Readonly<Record<ModerationAction, string>> = {
  locked: 'Khóa',
  unlocked: 'Mở khóa',
  cancelled: 'Hủy Sự kiện',
};

/** Người làm của một dòng nhật ký: email Quản trị Tingee, hoặc câu thay khi tài khoản không còn email. */
export const moderationActorLabel = ({ actorEmail }: Pick<ModerationLogEntry, 'actorEmail'>): string =>
  actorEmail ?? 'Không rõ';

// ---------------------------------------------------------------------------------------------------------------
// Dialog
// ---------------------------------------------------------------------------------------------------------------

/** Hậu quả của khóa Sự kiện. */
export const LOCK_EVENT_CONSEQUENCE =
  'Sự kiện ngừng nhận Đơn ngay. Đơn đang chờ thanh toán vẫn được trả tiền và phát Vé; Vé đã phát vẫn hợp lệ. BTC không sửa được Sự kiện này.';

/** Hậu quả của khóa BTC `organizationName`. */
export const lockOrganizationConsequence = (organizationName: string): string =>
  `Mọi Sự kiện của ${organizationName} ngừng nhận Đơn; BTC không tạo hay sửa Sự kiện nào. BTC vẫn xem Đơn, check-in và xuất danh sách.`;

/** Hậu quả của khóa theo đối tượng đang chọn trong `Dialog`. */
export const lockConsequence = (target: ModerationTarget, organizationName: string): string =>
  target === ModerationTarget.EVENT ? LOCK_EVENT_CONSEQUENCE : lockOrganizationConsequence(organizationName);

/** Hậu quả của mở khóa (Sự kiện hay BTC). */
export const UNLOCK_CONSEQUENCE = 'Sự kiện bán lại nếu còn bán được. Khóa khác (Sự kiện hoặc BTC) vẫn giữ.';

/** Hậu quả của "Đánh dấu đã xử lý": số báo cáo sẽ đóng. */
export const closeReportsConsequence = (openCount: number): string =>
  `Đóng ${openCount} báo cáo đang chờ xử lý của Sự kiện này. Khóa của Sự kiện và BTC giữ nguyên; báo cáo gửi sau sẽ mở lại nhóm.`;

/** Tiêu đề `Dialog` mở khóa. */
export const unlockTitle = (target: ModerationTarget): string => `Mở khóa ${MODERATION_TARGET_LABEL[target]}?`;

/** Nhãn nút mở khóa ở trang chi tiết (cũng là nhãn trợ năng phân biệt hai nút). */
export const unlockButtonLabel = (target: ModerationTarget): string => `Mở khóa ${MODERATION_TARGET_LABEL[target]}`;

/** Lý do tắt "Khóa" khi cả Sự kiện lẫn BTC đều đang bị khóa. */
export const NOTHING_TO_LOCK = 'Sự kiện và BTC đều đang bị khóa.';

/** Câu của lựa chọn đã bị khóa trong `Dialog` khóa. */
export const ALREADY_LOCKED = 'Đang bị khóa';

/** Tiêu đề banner lỗi trong `Dialog` theo thao tác. */
export const MODERATION_FAILURE_TITLE: Readonly<Record<ModerationKind, string>> = {
  lock: 'Chưa khóa được',
  unlock: 'Chưa mở khóa được',
};
export const CLOSE_REPORTS_FAILURE_TITLE = 'Chưa đánh dấu được';

/** Toast sau khi khóa/mở khóa xong, vd. "Đã khóa Sự kiện.". */
export const moderationDoneToast = ({ kind, target }: Pick<ModerationRequest, 'kind' | 'target'>): string =>
  `${kind === ModerationKind.LOCK ? 'Đã khóa' : 'Đã mở khóa'} ${MODERATION_TARGET_LABEL[target]}.`;

/** Nhãn nút và nút xác nhận của lệnh hủy (Story 7.5). */
export const CANCEL_EVENT_LABEL = 'Hủy Sự kiện';
export const CANCEL_EVENT_TITLE = 'Hủy Sự kiện?';
export const CANCEL_EVENT_FAILURE_TITLE = 'Chưa hủy được Sự kiện';
export const CANCEL_PREVIEW_FAILURE_TITLE = 'Chưa tải được số liệu hủy';
export const CANCEL_PREVIEW_LOADING = 'Đang tải số liệu…';
export const CANCEL_EVENT_TOAST = 'Đã hủy Sự kiện. Email đang được gửi tới Người mua.';

const count = (n: number) => n.toLocaleString('vi-VN');

/** Hậu quả của lệnh hủy theo số liệu xem trước: mỗi câu một dòng. */
export const cancelLockedEventConsequences = ({ validTickets, emailBuyers }: EventCancelPreview): string[] => [
  `Mọi Vé (${count(validTickets)}) sẽ bị hủy, kể cả Vé đã check-in.`,
  `Email gửi tới ${count(emailBuyers)} Người mua, báo Tingee đã hủy và cách đòi lại tiền.`,
  'Không hoàn tác được. Sự kiện vẫn giữ khóa.',
];

/** Thẻ BTC bị khóa: tiêu đề bảng Sự kiện (đang bán, ẩn hoặc đã hủy), câu khi rỗng, lỗi tải. */
export const ORGANIZATION_EVENTS_TITLE = 'Sự kiện của BTC';
export const ORGANIZATION_EVENTS_EMPTY = 'BTC không có Sự kiện nào đang bán, ẩn hay đã hủy.';
export const ORGANIZATION_EVENTS_LOAD_ERROR = 'Chưa tải được Sự kiện của BTC';

/** Nút tải CSV hoàn tiền của Sự kiện đã hủy, và lỗi khi tải. */
export const DOWNLOAD_REFUNDS_CSV_LABEL = 'Tải CSV hoàn tiền';
export const DOWNLOAD_REFUNDS_CSV_ERROR = 'Chưa tải được CSV hoàn tiền. Vui lòng thử lại.';

/** Toast sau "Đánh dấu đã xử lý". */
export const closeReportsToast = (closedCount: number): string =>
  closedCount > 0 ? `Đã đánh dấu đã xử lý ${closedCount} báo cáo.` : 'Không còn báo cáo nào chờ xử lý.';
