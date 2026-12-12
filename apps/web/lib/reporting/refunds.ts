import {
  ErrorCode,
  EVENT_REFUNDS_CSV_FALLBACK_FILENAME,
  EventOrderRefundResult,
  eventOrderRefundApiPath,
  EventRefundLineKind,
  EventRefundList,
  eventRefundsApiPath,
  eventRefundsExportApiPath,
  formatVnd,
  IDEMPOTENCY_KEY_HEADER,
  refundLineLabel,
  type EventRefundLine,
  type EventRefundOrder,
  type EventRefundOrderLine,
  type EventRefundReviewLine,
  type EventRefundSummary,
} from '@tickee/contracts';

import type { StatusTone } from '@/components/tickee/tone';
import { apiDownload, apiRequest } from '@/lib/api/client';

import { csvFilenameOf } from './orders';
import { orderTimeLabel } from './overview';
import { refundDescription } from './review-queue';

/*
 * Danh sách hoàn tiền của Sự kiện đã hủy trên Tổng quan (Story 7.2, FR-33, UX-DR40): hàm tải, khóa TanStack Query, tải
 * CSV, gọi "Đã hoàn tay" phần 1, câu chữ banner và dòng, khóa đóng banner neutral. Hàm thuần (trừ hàm gọi api), kiểm bằng
 * Vitest môi trường node; giờ theo giờ Việt Nam.
 */

// ---------------------------------------------------------------------------------------------------------------
// Tải danh sách
// ---------------------------------------------------------------------------------------------------------------

/**
 * Gốc khóa TanStack Query của danh sách hoàn tiền một Sự kiện (mọi trang). Không nằm dưới khóa Tổng quan: tín hiệu của
 * stream Tổng quan làm mới cả hai bằng hai lệnh riêng (`onSignal` invalidate gốc này, không `exact`).
 */
export const eventRefundsQueryPrefix = (orgId: string, eventId: string) =>
  ['reporting', 'event-refunds', orgId, eventId] as const;

/** Một trang: `cursor` `null` = trang đầu. */
export const eventRefundsQueryKey = (orgId: string, eventId: string, cursor: string | null) =>
  [...eventRefundsQueryPrefix(orgId, eventId), cursor] as const;

/** `GET /v1/orgs/:orgId/events/:eventId/refunds[?cursor=]`: tóm tắt và một trang Đơn. */
export const fetchEventRefunds = (orgId: string, eventId: string, cursor: string | null, signal?: AbortSignal) =>
  apiRequest(eventRefundsApiPath(orgId, eventId, cursor === null ? {} : { cursor }), {
    schema: EventRefundList,
    init: { signal },
  });

/** Polling danh sách khi stream Tổng quan chưa kết nối (như Tổng quan: 10 giây). */
export const EVENT_REFUNDS_POLL_MS = 10_000;

// ---------------------------------------------------------------------------------------------------------------
// Banner
// ---------------------------------------------------------------------------------------------------------------

/** Banner của Sự kiện đã hủy: tone, tiêu đề, đóng được hay không. */
export interface RefundBanner {
  tone: StatusTone;
  title: string;
  dismissible: boolean;
}

/** Còn Đơn cần hoàn (`n > 0`): danger, không đóng được. */
export const refundsPendingTitle = (orders: number): string => `Sự kiện đã hủy · ${orders} Đơn cần hoàn tiền`;
/** Hết dòng sau khi đã hoàn ít nhất một Đơn. */
export const REFUNDS_ALL_DONE = 'Đã hoàn tay mọi Đơn.';
/** Hết dòng mà chưa từng hoàn Đơn nào (vd. Sự kiện không có Đơn trả tiền, hay chỉ "Bỏ qua" mục). */
export const REFUNDS_NOTHING_LEFT = 'Không còn khoản tiền nào cần hoàn.';

/**
 * Banner theo `summary`: `n > 0` → danger "Sự kiện đã hủy · {n} Đơn cần hoàn tiền", không đóng được; `n = 0` → neutral
 * đóng được, "Đã hoàn tay mọi Đơn." khi đã hoàn ít nhất một Đơn, còn lại "Không còn khoản tiền nào cần hoàn.".
 */
export function refundBannerOf(summary: EventRefundSummary): RefundBanner {
  if (summary.orders > 0) return { tone: 'danger', title: refundsPendingTitle(summary.orders), dismissible: false };
  return {
    tone: 'neutral',
    title: summary.refundedOrders > 0 ? REFUNDS_ALL_DONE : REFUNDS_NOTHING_LEFT,
    dismissible: true,
  };
}

/**
 * Dòng phụ của banner `n > 0`: tổng số tiền đã biết (khoản không rõ số tiền không tính) và cách đánh dấu.
 */
export const refundsPendingDescription = (amount: number): string =>
  `Tổng ${formatVnd(amount)}. Chuyển trả ngoài Tickee rồi bấm "Đã hoàn tay" ở từng khoản.`;

/** Câu thêm ở banner khi Quản trị Tingee đã hủy Sự kiện (Story 7.5, `EventDetail.cancelledByPlatform`). */
export const CANCELLED_BY_TINGEE = 'Tingee đã hủy Sự kiện này.';

/**
 * Dòng phụ của banner hoàn tiền: `n > 0` → tổng tiền và cách đánh dấu (`refundsPendingDescription`); `n = 0` → không có.
 * Sự kiện do Quản trị Tingee hủy (Story 7.5) thì đứng đầu thêm "Tingee đã hủy Sự kiện này.", ở cả banner danger lẫn
 * neutral.
 */
export function refundBannerDescription(summary: EventRefundSummary, cancelledByPlatform: boolean): string | undefined {
  const parts = [
    ...(cancelledByPlatform ? [CANCELLED_BY_TINGEE] : []),
    ...(summary.orders > 0 ? [refundsPendingDescription(summary.amount)] : []),
  ];
  return parts.length > 0 ? parts.join(' ') : undefined;
}

const DISMISSED_PREFIX = 'tickee:hoan-tien-da-dong:';

/** Khóa `sessionStorage` của banner neutral đã đóng: theo BTC + Sự kiện. */
export const refundBannerDismissKey = (orgId: string, eventId: string): string =>
  `${DISMISSED_PREFIX}${orgId}:${eventId}`;

/** Banner neutral đã đóng trong phiên trình duyệt này chưa; storage bị chặn thì coi như chưa (banner vẫn hiện). */
export function isRefundBannerDismissed(orgId: string, eventId: string): boolean {
  try {
    return window.sessionStorage.getItem(refundBannerDismissKey(orgId, eventId)) === '1';
  } catch {
    return false;
  }
}

export function saveRefundBannerDismissed(orgId: string, eventId: string): void {
  try {
    window.sessionStorage.setItem(refundBannerDismissKey(orgId, eventId), '1');
  } catch {
    // Không lưu được: banner chỉ ẩn tới khi tải lại trang.
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Xuất CSV
// ---------------------------------------------------------------------------------------------------------------

/** Nút xuất trên banner `n > 0`. */
export const EXPORT_REFUNDS_LABEL = 'Xuất danh sách hoàn tiền';
/** Toast khi api lỗi hoặc kết nối đứt giữa chừng (như "Xuất CSV" của tab Đơn). */
export const EXPORT_REFUNDS_ERROR = 'Chưa xuất được danh sách hoàn tiền. Vui lòng thử lại.';

/** File CSV đã tải về đủ: nội dung và tên file. */
export interface RefundsCsv {
  blob: Blob;
  filename: string;
}

/**
 * `GET /v1/orgs/:orgId/events/:eventId/refunds/export`: tải trọn file CSV (kèm cookie); tên file từ `Content-Disposition`,
 * thiếu hoặc lạ → `hoan-tien.csv`. Lỗi của api → `ApiError`; kết nối đứt giữa chừng → `ApiError` lỗi mạng.
 */
export async function downloadEventRefundsCsv(orgId: string, eventId: string): Promise<RefundsCsv> {
  const { blob, headers } = await apiDownload(eventRefundsExportApiPath(orgId, eventId));
  return { blob, filename: csvFilenameOf(headers.get('content-disposition'), EVENT_REFUNDS_CSV_FALLBACK_FILENAME) };
}

// ---------------------------------------------------------------------------------------------------------------
// Danh sách: thẻ Đơn và dòng
// ---------------------------------------------------------------------------------------------------------------

/** Tiêu đề khu danh sách. */
export const REFUNDS_LIST_TITLE = 'Danh sách hoàn tiền';
/** Nút của mỗi dòng. */
export const REFUND_MARK_LABEL = 'Đã hoàn tay';
/** Link của dòng phần 2 sang trang Cần xử lý (lọc theo Sự kiện). */
export const REFUND_OPEN_QUEUE_LINK = 'Mở Cần xử lý';
/** Phân trang 50 Đơn (như tab Đơn): nhãn vùng, hai nút, số trang; nút về trang đầu khi trang sau tải lỗi. */
export const REFUNDS_PAGER_LABEL = 'Phân trang danh sách hoàn tiền';
export const REFUNDS_PREV_PAGE = 'Trang trước';
export const REFUNDS_NEXT_PAGE = 'Trang sau';
export const REFUNDS_FIRST_PAGE = 'Trang đầu';
export const refundsPageLabel = (page: number): string => `Trang ${page}`;
/** Tải danh sách lỗi (lần đầu, hay trang sau). */
export const REFUNDS_LOAD_ERROR = 'Chưa tải được danh sách hoàn tiền';
/** Dòng không rõ số tiền (Tingee không báo). */
export const UNKNOWN_AMOUNT = 'Không rõ số tiền';

/** Số tiền của dòng: "300.000đ", không rõ → "Không rõ số tiền". */
export const refundAmountLabel = (amount: number | null): string => (amount === null ? UNKNOWN_AMOUNT : formatVnd(amount));

/**
 * Một dòng: "{Khoản} · {số tiền} · {lúc}" — "Tiền Đơn" (phần 1) hoặc tên loại mục (phần 2); lúc thanh toán / tiền về
 * theo `orderTimeLabel` ("HH:mm" cùng ngày, còn lại "dd/MM · HH:mm").
 */
export const refundLineText = (line: EventRefundLine, now: number | Date = Date.now()): string =>
  `${refundLineLabel(line)} · ${refundAmountLabel(line.amount)} · ${orderTimeLabel(line.at, now)}`;

/** Khóa React của dòng: mục Cần xử lý theo id mục, dòng phần 1 theo loại (mỗi Đơn tối đa một). */
export const refundLineKey = (line: EventRefundLine): string =>
  line.kind === EventRefundLineKind.ORDER ? EventRefundLineKind.ORDER : line.itemId;

// ---------------------------------------------------------------------------------------------------------------
// "Đã hoàn tay"
// ---------------------------------------------------------------------------------------------------------------

/** Tiêu đề `Dialog` (hai phần dùng chung). */
export const REFUND_DIALOG_TITLE = 'Ghi nhận đã hoàn tay?';
/** Tiêu đề lỗi trong `Dialog`. */
export const REFUND_FAILURE_TITLE = 'Chưa ghi nhận được';
/** Toast info khi khoản vừa được xử lý ở nơi khác (409): danh sách tải lại. */
export const REFUND_RACE_TOAST = 'Khoản này vừa được xử lý hoặc không còn cần hoàn. Đã tải lại danh sách.';

/**
 * Hậu quả của "Đã hoàn tay" phần 1: số tiền, Người mua, mã Đơn, Đơn chuyển "Đã hoàn tay" (khoản khác của Đơn, nếu có, giữ
 * nguyên), "Không hoàn tác được.".
 */
export const orderRefundDescription = (
  order: Pick<EventRefundOrder, 'code' | 'buyerName'>,
  line: Pick<EventRefundOrderLine, 'amount'>,
): string =>
  [
    `Bạn đã chuyển trả ${formatVnd(line.amount)} cho ${order.buyerName} (Đơn ${order.code}) ngoài Tickee.`,
    `Đơn ${order.code} chuyển "Đã hoàn tay"; khoản khác của Đơn (nếu có) vẫn ở danh sách.`,
    'Không hoàn tác được.',
  ].join(' ');

/**
 * Hậu quả của "Đã hoàn tay" phần 2: khoản của ai ("Khoản tiền của {Người mua} (Đơn {mã}, mục {loại})."), rồi câu của
 * hàng Cần xử lý (`refundDescription`, chép luật `closesOnly` của api) theo loại mục, Đơn (mã, trạng thái, lý do hủy) và
 * số tiền.
 */
export const reviewLineRefundDescription = (
  order: Pick<EventRefundOrder, 'code' | 'buyerName' | 'status' | 'cancelReason'>,
  line: Pick<EventRefundReviewLine, 'kind' | 'reviewType' | 'amount'>,
): string =>
  [
    `Khoản tiền của ${order.buyerName} (Đơn ${order.code}, mục ${refundLineLabel(line)}).`,
    refundDescription({
      type: line.reviewType,
      order: { code: order.code, status: order.status, cancelReason: order.cancelReason },
      receivedAmount: line.amount,
    }),
  ].join(' ');

/** Toast sau khi ghi nhận: "Đã ghi nhận hoàn tay {số tiền}." (không rõ số tiền → "Đã ghi nhận hoàn tay."). */
export const refundDoneToast = (amount: number | null): string =>
  amount === null ? 'Đã ghi nhận hoàn tay.' : `Đã ghi nhận hoàn tay ${formatVnd(amount)}.`;

/**
 * Lỗi 409 nghĩa là khoản đã được xử lý ở nơi khác hoặc không còn cần hoàn (thành viên khác vừa bấm, Đơn vừa đổi): toast
 * info và tải lại danh sách, không báo lỗi trong `Dialog`.
 */
export const REFUND_RACE_CODES: readonly ErrorCode[] = [
  ErrorCode.ORDER_REFUND_NOT_ALLOWED,
  ErrorCode.REVIEW_ACTION_NOT_ALLOWED,
  ErrorCode.EVENT_NOT_CANCELLED,
];

/**
 * `POST /v1/orgs/:orgId/events/:eventId/orders/:code/refund` (phần 1) với header `Idempotency-Key`: nơi gọi sinh một
 * khóa mỗi lần mở `Dialog` và giữ nguyên khi thử lại. Đơn đã `refunded` → `200` trạng thái hiện tại.
 */
export const postOrderRefund = (orgId: string, eventId: string, code: string, idempotencyKey: string) =>
  apiRequest(eventOrderRefundApiPath(orgId, eventId, code), {
    schema: EventOrderRefundResult,
    init: { method: 'POST', headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey } },
  });
