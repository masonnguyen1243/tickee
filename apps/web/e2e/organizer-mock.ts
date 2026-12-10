import type { Page, Request } from '@playwright/test';
import type { EventSaleReason } from '@tickee/contracts';

import { hasCheckinMock } from './checkin-mock';
import { apiError, WEB_ORIGIN, type Call, type Handler } from './identity-mock';

/*
 * API BTC giả bằng `page.route`: `/v1/orgs`, `/v1/orgs/**`, `/v1/me/memberships`, `/v1/me/events/:eventId/leave` ("Rời Sự
 * kiện", Story 10.5-b; không có mặc định), `/v1/event-invitations/*`,
 * `/v1/ownership-transfers/*`, và số liệu
 * check-in của tab Check-in (Story 5.7) `GET /v1/checkin/events/:eventId` cùng SSE `…/live` (xem `identity-mock.ts`;
 * spec nào cài thêm `mockCheckinApi`, trước hay sau, thì API CTV giả đó nhận mọi `/v1/checkin/**`). Mặc định
 * `GET /me/memberships` (→ `{ organizations: [], events: [] }`), `GET /orgs/:id/notices` (dashboard luôn tải dải banner) và
 * `GET /orgs/:id/events` (trang đích luôn tải danh sách Sự kiện), `GET /orgs/:id/events/:eventId/ticket-types` → `[]`,
 * `GET /orgs/:id/event-sale-status` (thẻ Sự kiện và badge Tổng quan, Story 4.2-c) → `{ events: [] }` (mọi nhãn tính ở
 * máy khách như trước),
 * `GET /orgs/:id/events/:eventId/form` → `{ questions: [] }`, `GET /orgs/:id/events/:eventId/publish-readiness` → bốn
 * điều kiện luôn có, đều đạt (`readyConditions`), `GET /orgs/:id/events/:eventId/overview` → chưa có Đơn
 * (`emptyOverview`), SSE `GET /orgs/:id/events/:eventId/overview/live` → 503 (không realtime: polling 10 giây),
 * `GET /orgs/:id/events/:eventId/orders` (tab Đơn, Story 6.1) → chưa có Đơn (`emptyOrderPage`),
 * `GET /orgs/:id/events/:eventId/orders/:code` → 404 `ORDER_NOT_FOUND`, `GET /orgs/:id/events/:eventId/refunds`
 * (Tổng quan Sự kiện đã hủy, Story 7.2) → không còn khoản nào (`emptyRefundList`), SSE cấp
 * BTC `GET /orgs/:id/live` (khung dashboard luôn mở, Story 4.2-b) → 503 (dải banner polling 10 giây),
 * `GET /orgs/:id/review-items/summary` (badge "Cần xử lý" của khung, Story 4.3) → `{ openCount: 0 }`,
 * `GET /orgs/:id/review-items` (trang Cần xử lý) → hàng trống không lọc, `GET /orgs/:id/dashboard[?days=]` (trang "Tổng
 * quan" cấp BTC) → chưa có số liệu (`emptyOrganizationDashboard` theo `days`), `GET /orgs/:id/orders` (mục "Đơn hàng") →
 * chưa có Đơn (`emptyOrderPage`),
 * `GET /orgs/:id/events/:eventId/checkers` (tab Check-in, Story 5.6) → chưa có CTV, `GET /checkin/events/:eventId` (khối
 * `checkin-progress` của tab Check-in, Story 5.7) → chưa có Hạng vé, Vé nào (`emptyCheckinEvent`), SSE
 * `GET /checkin/events/:eventId/live` → 503 (không realtime: polling 10 giây), `GET /orgs/:id/events/:eventId/google-sheets`
 * (mục "Google Sheets" của tab Cài đặt, Story 6.4) → chưa kết nối (`{ connection: null }`),
 * `GET /orgs/:id/events/:eventId/members` (tab Thành viên, Story 10.2) → chưa gán ai,
 * `GET /orgs/:id/events/:eventId/checkers/assignable` (ô gán người soát vé, Story 11.3) → BTC chưa có tài khoản,
 * `GET /orgs/:id/member-accounts` (ô gán của tab Thành viên, Story 11.3) → chưa có tài khoản nào, `GET /orgs/:id/ownership-transfer`
 * (Cài đặt BTC, Story 10.5-a) → không có lời mời đang chờ, `GET /orgs/:id/event-members` (trang Thành viên cấp BTC, Story
 * 10.5-c) → chưa có ai ở Sự kiện nào; lời gọi không có handler → 500.
 * Trang nhận lời mời Sự kiện (`/v1/event-invitations/*`, Story 10.2) và trang nhận quyền Owner
 * (`/v1/ownership-transfers/*`, Story 10.5-a) cũng đi qua đây, không có mặc định.
 *
 * Ảnh Sự kiện (Story 4.8-b): `presignReply` cho handler `POST /orgs/:id/event-images`, `mockImageStorage` giả object
 * storage (host riêng, không qua api) cho PUT của trình duyệt và ảnh công khai.
 */

export const ORG_ID = '019a3b2c-5678-7abc-8def-0123456789ab';
export const OTHER_ORG_ID = '019a3b2c-9999-7abc-8def-0123456789ab';

const ORGANIZER_PATH = /\/v1\/(orgs(\/|$)|me\/memberships$|me\/events\/[^/]+\/leave$|event-invitations\/|ownership-transfers\/|checkin\/events\/[^/]+(\/live)?$)/;
const CHECKIN_PATH = /\/v1\/checkin\//;
const NOTICES_KEY = /^GET \/orgs\/[^/]+\/notices$/;
const EVENTS_KEY = /^GET \/orgs\/[^/]+\/events$/;
const TICKET_TYPES_KEY = /^GET \/orgs\/[^/]+\/events\/[^/]+\/ticket-types$/;
const EVENT_FORM_KEY = /^GET \/orgs\/[^/]+\/events\/[^/]+\/form$/;
const READINESS_KEY = /^GET \/orgs\/[^/]+\/events\/[^/]+\/publish-readiness$/;
const OVERVIEW_KEY = /^GET \/orgs\/[^/]+\/events\/[^/]+\/overview$/;
const OVERVIEW_LIVE_KEY = /^GET \/orgs\/[^/]+\/events\/[^/]+\/overview\/live$/;
const EVENT_ORDERS_KEY = /^GET \/orgs\/[^/]+\/events\/[^/]+\/orders$/;
const EVENT_ORDER_KEY = /^GET \/orgs\/[^/]+\/events\/[^/]+\/orders\/[^/]+$/;
const EVENT_REFUNDS_KEY = /^GET \/orgs\/[^/]+\/events\/[^/]+\/refunds$/;
const ORG_LIVE_KEY = /^GET \/orgs\/[^/]+\/live$/;
const SALE_STATUS_KEY = /^GET \/orgs\/[^/]+\/event-sale-status$/;
const REVIEW_SUMMARY_KEY = /^GET \/orgs\/[^/]+\/review-items\/summary$/;
const REVIEW_ITEMS_KEY = /^GET \/orgs\/[^/]+\/review-items$/;
const ORG_DASHBOARD_KEY = /^GET \/orgs\/[^/]+\/dashboard$/;
const ORG_ORDERS_KEY = /^GET \/orgs\/[^/]+\/orders$/;
const CHECKERS_KEY = /^GET \/orgs\/[^/]+\/events\/[^/]+\/checkers$/;
const CHECKIN_EVENT_KEY = /^GET \/checkin\/events\/([^/]+)$/;
const CHECKIN_EVENT_LIVE_KEY = /^GET \/checkin\/events\/[^/]+\/live$/;
const EVENT_MEMBERS_KEY = /^GET \/orgs\/[^/]+\/events\/[^/]+\/members$/;
const ASSIGNABLE_CHECKERS_KEY = /^GET \/orgs\/[^/]+\/events\/[^/]+\/checkers\/assignable$/;
const MEMBER_ACCOUNTS_KEY = /^GET \/orgs\/[^/]+\/member-accounts$/;
const OWNERSHIP_TRANSFER_KEY = /^GET \/orgs\/[^/]+\/ownership-transfer$/;
const ORG_EVENT_MEMBERS_KEY = /^GET \/orgs\/[^/]+\/event-members$/;
const GOOGLE_SHEETS_KEY = /^GET \/orgs\/[^/]+\/events\/[^/]+\/google-sheets$/;

/** Đường SSE cấp BTC (Story 4.2-b), để `fakeEventSource` chọn đúng stream giữa stream của khung và stream của trang. */
export const ORG_LIVE_URL = /\/v1\/orgs\/[^/]+\/live$/;

/** `CheckinEvent` (Story 5.7) của Sự kiện chưa có Hạng vé, Vé nào: tổng 0/0. */
export const emptyCheckinEvent = (eventId: string) => ({
  eventId,
  eventName: 'Sự kiện',
  checkedInCount: 0,
  validTicketCount: 0,
  ticketTypes: [],
});

/**
 * `EventOverview` của Sự kiện chưa có Đơn nào (Story 3.11), không có mục Cần xử lý (Story 4.3), chưa có Vé hay Hạng vé
 * nào (Story 6.2: check-in 0/0, không có khối "Vé theo Hạng vé").
 */
export const emptyOverview = () => ({
  revenue: { amount: 0, paidOrders: 0 },
  recentOrders: [],
  openReviewCount: 0,
  checkin: { checkedInCount: 0, validTicketCount: 0 },
  ticketTypes: [],
});

/** Số Đơn của từng chip khi chưa có Đơn nào. */
export const emptyOrderCounts = () => ({
  all: 0,
  paid: 0,
  pending: 0,
  needs_action: 0,
  expired: 0,
  cancelled: 0,
  refunded: 0,
});

/** `EventOrderPage` (và `OrganizationOrderPage`) khi chưa có Đơn nào (tab Đơn, Story 6.1; mục "Đơn hàng"). */
export const emptyOrderPage = () => ({ orders: [], total: 0, counts: emptyOrderCounts() });

/** Chip của danh sách Đơn (trừ "Tất cả"), cùng thứ tự với `EventOrderCounts`. */
const ORDER_CHIPS = ['paid', 'pending', 'needs_action', 'expired', 'cancelled', 'refunded'] as const;

/**
 * Một trang danh sách Đơn giả như api thật (tab Đơn của Sự kiện và mục "Đơn hàng"): `scoped` là các Đơn đã khớp ô tìm (và
 * Sự kiện), mới nhất trước; chip `status` của query lọc tiếp ("Cần xử lý" = Đơn có `review`); cắt theo `page`/`limit`
 * (mặc định 1/20). `counts` theo `scoped`, không theo chip; `total` là số Đơn khớp chip.
 */
export function orderPageOf<R extends { status: string; review: unknown }>(params: URLSearchParams, scoped: readonly R[]) {
  const inChip = (r: R, chip: string) => (chip === 'needs_action' ? r.review !== null : r.status === chip);
  const status = params.get('status');
  const rows = status ? scoped.filter((r) => inChip(r, status)) : scoped;
  const page = Number(params.get('page') ?? 1);
  const limit = Number(params.get('limit') ?? 20);
  const counts = {
    all: scoped.length,
    ...Object.fromEntries(ORDER_CHIPS.map((chip) => [chip, scoped.filter((r) => inChip(r, chip)).length])),
  };
  return { orders: rows.slice((page - 1) * limit, page * limit), total: rows.length, counts };
}

/** Query của một lần tải danh sách Đơn, bỏ `page`/`limit` (chỉ còn bộ lọc). */
export function filterParamsOf(params: URLSearchParams): URLSearchParams {
  const filter = new URLSearchParams(params);
  filter.delete('page');
  filter.delete('limit');
  return filter;
}

/** `EventRefundList` của Sự kiện đã hủy không còn khoản nào cần hoàn, chưa hoàn Đơn nào (Story 7.2). */
export const emptyRefundList = () => ({ summary: { orders: 0, amount: 0, refundedOrders: 0 }, orders: [], nextCursor: null });

/**
 * `OrganizationDashboard` ("Tổng quan" cấp BTC) của BTC chưa có Đơn nào: `daily` đủ `days` ngày (ngày cũ trước, kết thúc
 * ở `lastDay`), mọi số bằng 0.
 */
export const emptyOrganizationDashboard = (days = 30, lastDay = '2026-11-30') => {
  const end = Date.parse(`${lastDay}T00:00:00Z`);
  const daily = Array.from({ length: days }, (_, index) => ({
    date: new Date(end - (days - 1 - index) * 86_400_000).toISOString().slice(0, 10),
    revenue: 0,
    paidOrders: 0,
    ticketsSold: 0,
  }));
  return {
    days,
    from: `${daily[0]!.date}T00:00:00+07:00`,
    to: `${lastDay}T10:00:00+07:00`,
    totals: { revenue: 0, paidOrders: 0, ticketsSold: 0 },
    previous: { revenue: 0, paidOrders: 0, ticketsSold: 0 },
    daily,
    topEvents: [] as unknown[],
    checkin: { checkedInCount: 0, validTicketCount: 0 },
    pendingOrders: 0,
    recentOrders: [] as unknown[],
  };
};

/** Bốn điều kiện mở bán luôn có (Story 2.10). */
export const ALWAYS_CONDITIONS = ['REFUND_POLICY', 'HAS_TICKET_TYPE', 'EVENT_NOT_ENDED', 'ORGANIZATION_NOT_LOCKED'];

/** `PublishReadiness` với các mã `codes`, đều đạt trừ các mã trong `unmet`. */
export const readiness = (codes: readonly string[] = ALWAYS_CONDITIONS, unmet: readonly string[] = []) => ({
  conditions: codes.map((code) => ({ code, satisfied: !unmet.includes(code) })),
});

/** Handler mặc định khi spec không khai báo. */
function defaultHandler(key: string): Handler | undefined {
  if (key === 'GET /me/memberships') return () => memberships();
  if (NOTICES_KEY.test(key)) return () => ({ status: 200, body: [] });
  // Trang đích BTC luôn tải danh sách Sự kiện (Story 2.7): mặc định chưa có Sự kiện nào.
  if (EVENTS_KEY.test(key)) return () => ({ status: 200, body: [] });
  // Wizard bước 2 và tab "Hạng vé" luôn tải Hạng vé (Story 2.8): mặc định chưa có Hạng vé nào.
  if (TICKET_TYPES_KEY.test(key)) return () => ({ status: 200, body: [] });
  // Wizard bước 3–4 và tab "Form mua" luôn tải form mua (Story 2.9): mặc định chưa có câu hỏi riêng.
  if (EVENT_FORM_KEY.test(key)) return () => ({ status: 200, body: { questions: [] } });
  // Wizard bước 4 luôn tải điều kiện mở bán (Story 2.10): mặc định Sự kiện miễn phí đủ điều kiện.
  if (READINESS_KEY.test(key)) return () => ({ status: 200, body: readiness() });
  // Tab Tổng quan của Sự kiện đã rời nháp luôn tải số liệu và mở SSE (Story 3.11): mặc định chưa có Đơn, không realtime.
  if (OVERVIEW_KEY.test(key)) return () => ({ status: 200, body: emptyOverview() });
  if (OVERVIEW_LIVE_KEY.test(key)) return () => apiError(503, 'SERVICE_UNAVAILABLE');
  // Tab Đơn (Story 6.1): mặc định chưa có Đơn nào; chi tiết một Đơn → không tìm thấy.
  if (EVENT_ORDERS_KEY.test(key)) return () => ({ status: 200, body: emptyOrderPage() });
  if (EVENT_ORDER_KEY.test(key)) return () => apiError(404, 'ORDER_NOT_FOUND');
  // Tổng quan của Sự kiện đã hủy luôn tải danh sách hoàn tiền (Story 7.2): mặc định không còn khoản nào.
  if (EVENT_REFUNDS_KEY.test(key)) return () => ({ status: 200, body: emptyRefundList() });
  // Dải banner của khung dashboard mở SSE cấp BTC (Story 4.2-b): mặc định không realtime.
  if (ORG_LIVE_KEY.test(key)) return () => apiError(503, 'SERVICE_UNAVAILABLE');
  // Nhãn trạng thái bán của thẻ Sự kiện và badge Tổng quan (Story 4.2-c): mặc định không có Sự kiện nào → nhãn dự phòng.
  if (SALE_STATUS_KEY.test(key)) return () => ({ status: 200, body: { events: [] } });
  // Khung dashboard luôn tải số mục Cần xử lý cho badge (Story 4.3): mặc định 0 (không badge).
  if (REVIEW_SUMMARY_KEY.test(key)) return () => ({ status: 200, body: { openCount: 0 } });
  if (REVIEW_ITEMS_KEY.test(key)) return () => ({ status: 200, body: { event: null, items: [] } });
  // Trang "Tổng quan" cấp BTC: mặc định chưa có số liệu, đúng số ngày được hỏi (mặc định 30).
  if (ORG_DASHBOARD_KEY.test(key)) {
    return (request) => ({
      status: 200,
      body: emptyOrganizationDashboard(Number(new URL(request.url()).searchParams.get('days') ?? 30)),
    });
  }
  // Mục "Đơn hàng" cấp BTC: mặc định chưa có Đơn nào.
  if (ORG_ORDERS_KEY.test(key)) return () => ({ status: 200, body: emptyOrderPage() });
  // Tab Check-in luôn tải danh sách CTV (Story 5.6): mặc định chưa CTV nào nhận lời mời.
  if (CHECKERS_KEY.test(key)) return () => ({ status: 200, body: { checkers: [] } });
  // Tab Check-in luôn tải số liệu check-in và mở SSE (Story 5.7): mặc định chưa có Vé, không realtime.
  const checkinEvent = CHECKIN_EVENT_KEY.exec(key);
  if (checkinEvent) return () => ({ status: 200, body: emptyCheckinEvent(decodeURIComponent(checkinEvent[1]!)) });
  if (CHECKIN_EVENT_LIVE_KEY.test(key)) return () => apiError(503, 'SERVICE_UNAVAILABLE');
  // Tab Cài đặt luôn tải mục "Google Sheets" (Story 6.4): mặc định chưa kết nối.
  if (GOOGLE_SHEETS_KEY.test(key)) return () => ({ status: 200, body: { connection: null } });
  // Tab Thành viên luôn tải thành viên (Story 10.2, 11.3): mặc định chưa gán ai.
  if (EVENT_MEMBERS_KEY.test(key)) return () => ({ status: 200, body: { members: [], invitations: [] } });
  // Tab Check-in (người có Quản lý CTV) luôn tải ô gán người soát vé (Story 11.3): mặc định BTC chưa có tài khoản nào.
  if (ASSIGNABLE_CHECKERS_KEY.test(key)) {
    return () => ({ status: 200, body: { accounts: [], organizationHasAccounts: false } });
  }
  // Tab Thành viên của Sự kiện tải Tài khoản Thành viên của BTC cho ô gán (Story 11.3): mặc định chưa có tài khoản nào.
  if (MEMBER_ACCOUNTS_KEY.test(key)) {
    return () => ({ status: 200, body: { prefix: null, count: 0, limit: 200, accounts: [] } });
  }
  // Cài đặt BTC luôn tải lời mời chuyển quyền đang chờ (Story 10.5-a): mặc định không có.
  if (OWNERSHIP_TRANSFER_KEY.test(key)) return () => ({ status: 200, body: { transfer: null } });
  // Trang Thành viên cấp BTC luôn tải bảng "ai đang ở Sự kiện nào" (Story 10.5-c): mặc định chưa có ai.
  if (ORG_EVENT_MEMBERS_KEY.test(key)) return () => ({ status: 200, body: { events: [] } });
  return undefined;
}

/** Một dòng của `GET /orgs/:id/event-sale-status` (Story 4.2-c). */
export const saleStatus = (eventId: string, reason: EventSaleReason | null = null, partial = false) => ({
  eventId,
  reason,
  partial,
});

/**
 * Câu của api cho lệnh ghi của BTC lên Sự kiện bị khóa / thuộc BTC bị khóa (Story 7.4-a), nguyên văn
 * `apps/api/src/modules/event/write-guard.ts`: web toast hoặc hiện đúng câu này.
 */
export const EVENT_LOCKED_MESSAGE = 'Sự kiện đang bị Tingee khóa, không thay đổi được. Liên hệ Tingee.';
export const ORGANIZATION_LOCKED_MESSAGE =
  'BTC đang bị Tingee khóa, không tạo hay thay đổi được Sự kiện. Liên hệ Tingee.';

/** Mức độ và chặn bán mặc định của từng mã, giống api (`reporting.notices`). */
const NOTICE_DEFAULTS: Record<string, { severity: string; blocking: boolean }> = {
  ORGANIZATION_LOCKED: { severity: 'danger', blocking: true },
  EVENT_LOCKED: { severity: 'danger', blocking: true },
  PAYOUT_ACCOUNT_NOT_LINKED: { severity: 'danger', blocking: true },
  PAYMENT_SERVICE_SUSPENDED_TOKEN: { severity: 'danger', blocking: true },
  PAYMENT_SERVICE_SUSPENDED_CREDENTIAL_INVALID: { severity: 'danger', blocking: true },
  PAYMENT_SERVICE_SUSPENDED_GATEWAY_PERMISSION_MISSING: { severity: 'danger', blocking: true },
  PAYMENT_SERVICE_SUSPENDED_PAYOUT_ACCOUNT_NOT_ALLOWED: { severity: 'danger', blocking: true },
  PAYMENT_SERVICE_SUSPENDED_TINGEE_DISABLED: { severity: 'danger', blocking: true },
  token_below_threshold: { severity: 'warning', blocking: false },
};

/** Mã notice theo lý do ngắt dịch vụ thanh toán (như `PAYMENT_SERVICE_NOTICE_CODES` của contracts). */
export const PAYMENT_SERVICE_NOTICE: Record<string, string> = {
  token: 'PAYMENT_SERVICE_SUSPENDED_TOKEN',
  credential_invalid: 'PAYMENT_SERVICE_SUSPENDED_CREDENTIAL_INVALID',
  gateway_permission_missing: 'PAYMENT_SERVICE_SUSPENDED_GATEWAY_PERMISSION_MISSING',
  payout_account_not_allowed: 'PAYMENT_SERVICE_SUSPENDED_PAYOUT_ACCOUNT_NOT_ALLOWED',
  tingee_disabled: 'PAYMENT_SERVICE_SUSPENDED_TINGEE_DISABLED',
};

/** Một thông báo trạng thái (`StatusNotice`) cho `GET /orgs/:id/notices`. */
export const statusNotice = (code: string, overrides: Record<string, unknown> = {}) => ({
  code,
  severity: NOTICE_DEFAULTS[code]?.severity ?? 'warning',
  blocking: NOTICE_DEFAULTS[code]?.blocking ?? false,
  dismissible: false,
  scope: 'organization',
  // Quyền cần để thấy (Story 10.5-b); api đã lọc theo người gọi, web không đọc trường này để quyết hiện/ẩn.
  permissions: ['org.read'],
  data: {},
  version: '2026-11-02T01:02:03.000Z',
  ...overrides,
});

/**
 * Phản hồi `GET /me/memberships` (`MembershipList`, Story 10.1): `organizations` là các BTC tài khoản là Owner, `events`
 * là các Sự kiện tài khoản là Thành viên Sự kiện.
 */
export const memberships = (organizations: readonly unknown[] = [], events: readonly unknown[] = []) => ({
  status: 200,
  body: { organizations, events },
});

/**
 * Một dòng `events` của `GET /me/memberships` (`EventMembership`, Story 10.4): Sự kiện được giao kèm BTC sở hữu, tập quyền
 * và trạng thái Sự kiện. Mặc định Sự kiện đang mở bán của `ORG_ID`; `accessEndsAt`/`graceEndsAt` (Story 11.4) xa trong tương lai.
 */
export const eventMembership = (eventId: string, permissions: readonly string[], overrides: Record<string, unknown> = {}) => ({
  eventId,
  eventName: 'Giải cờ nhanh',
  status: 'published',
  ended: false,
  startsAt: '2099-11-16T12:00:00.000Z',
  organizationId: ORG_ID,
  organizationName: 'CLB Cờ Vua Quận 3',
  permissions,
  // Story 11.4: mốc hết Soát vé và hết ân hạn (mặc định xa trong tương lai: Sự kiện chưa kết thúc).
  accessEndsAt: '2099-11-16T22:00:00+07:00',
  graceEndsAt: '2099-12-16T22:00:00+07:00',
  ...overrides,
});

export const organization = (overrides: Record<string, unknown> = {}) => ({
  status: 200,
  body: {
    id: ORG_ID,
    name: 'CLB Cờ Vua Quận 3',
    role: 'owner',
    contactPhone: null,
    contactEmail: null,
    contactAddress: null,
    createdAt: '2026-10-29T01:02:03.000Z',
    ...overrides,
  },
});

export async function mockOrganizerApi(page: Page, handlers: Record<string, Handler> = {}): Promise<Call[]> {
  const calls: Call[] = [];
  const cors = {
    'access-control-allow-origin': WEB_ORIGIN,
    'access-control-allow-credentials': 'true',
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    // `x-reauth-token`: lần xác nhận lại của thao tác nhạy cảm (Story 2.13). `idempotency-key`: thao tác trên mục Cần
    // xử lý (Story 4.4).
    'access-control-allow-headers': 'accept, content-type, x-reauth-token, idempotency-key',
  };
  await page.route(
    (url) => ORGANIZER_PATH.test(url.pathname),
    async (route) => {
      const request = route.request();
      // Trang có API CTV giả (cài trước `mockOrganizerApi`): nhường cho nó.
      if (CHECKIN_PATH.test(new URL(request.url()).pathname) && hasCheckinMock(page)) return route.fallback();
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const path = new URL(request.url()).pathname.replace(/^.*\/v1/, '');
      const key = `${request.method()} ${path}`;
      calls.push({ method: request.method(), path, body: request.postDataJSON() as unknown });
      const handler = handlers[key] ?? defaultHandler(key);
      const reply = handler ? await handler(request) : apiError(500, 'INTERNAL_ERROR');
      return route.fulfill({
        status: reply.status,
        headers: { ...cors, 'content-type': 'application/json' },
        body: reply.body === undefined ? '' : JSON.stringify(reply.body),
      });
    },
  );
  return calls;
}

// ---------------------------------------------------------------------------------------------------------------
// Ảnh Sự kiện (Story 4.8-b)
// ---------------------------------------------------------------------------------------------------------------

/** Object storage giả: host riêng, trình duyệt PUT thẳng vào đây (CORS) rồi đọc ảnh công khai. */
export const STORAGE_ORIGIN = 'http://storage.test';
const STORAGE_BUCKET = `${STORAGE_ORIGIN}/tickee-event-images`;

/** Key ảnh Sự kiện thứ `n` của BTC giả, đúng dạng `orgs/{orgId}/events/{uuid}.{ext}`. */
export const eventImageKey = (n: number, ext: 'jpg' | 'png' | 'webp' = 'png') =>
  `orgs/${ORG_ID}/events/019a3b2c-0a00-7abc-8def-${String(n).padStart(12, '0')}.${ext}`;

/** URL công khai của `key` trên storage giả (`S3_PUBLIC_BASE_URL/{key}`). */
export const eventImageUrl = (key: string) => `${STORAGE_BUCKET}/${key}`;

/** URL upload (presigned PUT) của `key` trên storage giả. */
export const eventImageUploadUrl = (key: string) => `${STORAGE_BUCKET}/${key}?X-Amz-Signature=e2e`;

/** Phản hồi `POST /orgs/:id/event-images`: presign cho `key`, hạn sau `ttlMs` (mặc định 5 phút như api). */
export const presignReply = (key: string, ttlMs = 5 * 60_000) => ({
  status: 200,
  body: { key, uploadUrl: eventImageUploadUrl(key), expiresAt: new Date(Date.now() + ttlMs).toISOString() },
});

/** PNG 1×1 hợp lệ: storage giả trả cho mọi `GET` ảnh có trong `objects` lúc khởi tạo hoặc đã PUT. */
export const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/** Một lần PUT trình duyệt gửi lên storage giả. */
export type StoragePut = { key: string; contentType: string | undefined; body: Buffer | null };

export type ImageStorageOptions = {
  /** Key đã có trên storage (ảnh hiện có của Sự kiện): `GET` trả PNG. Key khác chưa PUT → 404. */
  objects?: string[];
  /** Mã trạng thái của PUT (mặc định 200); `'abort'` = mất mạng. Gọi trước khi ghi nhận object. */
  put?: (request: Request) => number | 'abort' | Promise<number | 'abort'>;
};

/**
 * Giả object storage bằng `page.route` theo host: `OPTIONS` (preflight của PUT) → 204 cho phép `PUT` và `content-type`;
 * `PUT` ghi lại `content-type` và byte nhận được; `GET` trả PNG nhỏ cho object đã có. Trả danh sách lần PUT.
 */
export async function mockImageStorage(page: Page, { objects = [], put }: ImageStorageOptions = {}): Promise<StoragePut[]> {
  const puts: StoragePut[] = [];
  const stored = new Set(objects);
  const cors = {
    'access-control-allow-origin': WEB_ORIGIN,
    'access-control-allow-methods': 'PUT',
    'access-control-allow-headers': 'content-type',
  };
  await page.route(
    (url) => url.origin === STORAGE_ORIGIN,
    async (route) => {
      const request = route.request();
      const key = decodeURIComponent(new URL(request.url()).pathname.replace(/^\/tickee-event-images\//, ''));
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (request.method() === 'PUT') {
        const status = put ? await put(request) : 200;
        if (status === 'abort') return route.abort('internetdisconnected');
        puts.push({ key, contentType: request.headers()['content-type'], body: request.postDataBuffer() });
        if (status < 300) stored.add(key);
        // PUT bị giữ có thể đã bị trình duyệt hủy (chọn ảnh khác, "Gỡ ảnh"): trả lời muộn thì bỏ qua lỗi.
        return route.fulfill({ status, headers: cors, body: '' }).catch(() => undefined);
      }
      if (request.method() === 'GET' && stored.has(key)) {
        return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'image/png' }, body: TINY_PNG });
      }
      return route.fulfill({ status: 404, headers: cors, body: '' });
    },
  );
  return puts;
}
