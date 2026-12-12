import type { Page, Request } from '@playwright/test';

import { apiError, EMAIL, WEB_ORIGIN, type Call, type Handler, type Reply } from './identity-mock';

/** Chặn trước mọi route admin: trả `Reply` để thay phản hồi, `undefined` để đi tiếp tới API giả có trạng thái. */
export type Gate = (request: Request) => Reply | undefined;

/**
 * Api chặn `/v1/admin/*` vì IP client nằm ngoài `ADMIN_ALLOWED_CIDRS` (Story 4.7-a): 403 trước mọi guard, cả với request
 * chưa đăng nhập. Dùng làm `gate`.
 */
export const adminIpNotAllowed = (): Reply => apiError(403, 'ADMIN_IP_NOT_ALLOWED');

/*
 * API Quản trị Tingee giả bằng `page.route` cho `/v1/admin/**`. Khóa handler gồm cả query (vd.
 * `GET /admin/event-reports?status=pending`) vì mỗi bộ lọc là một query khác nhau; lời gọi không có handler → 500.
 */

/** Một BTC đang bị ngắt dịch vụ thanh toán (tab "Tạm ngừng bán", Story 4.2-b). */
export type SuspendedOrganization = {
  id: string;
  name: string;
  reason:
    | 'token'
    | 'tingee_disabled'
    | 'credential_invalid'
    | 'gateway_permission_missing'
    | 'payout_account_not_allowed';
  since: string;
  checkedAt: string | null;
};

export const SUSPENDED_KEY = 'GET /admin/organizations/payment-service/suspended';
export const resumeKey = (id: string) => `POST /admin/organizations/${id}/payment-service/resume`;

/** Một job trong dead-letter của pg-boss (tab "Dead-letter", Story 4.6-d). */
export type DeadLetterJob = {
  id: string;
  queue: string;
  sourceQueue: string | null;
  sourceJobId: string | null;
  retryCount: number | null;
  createdAt: string;
  reason: string | null;
  payload: string;
};

export const deadLetterJob = (overrides: Partial<DeadLetterJob> & Pick<DeadLetterJob, 'id'>): DeadLetterJob => ({
  queue: 'ordering.send-buyer-email.dead-letter',
  sourceQueue: 'ordering.send-buyer-email',
  sourceJobId: '019a3b2c-0f01-7abc-8def-0123456789ab',
  retryCount: 8,
  createdAt: '2026-11-17T03:00:00.000Z',
  reason: 'Không gửi được email (SmtpError)',
  payload: '{"orderId":"019a3b2c-0e01-7abc-8def-0123456789ab"}',
  ...overrides,
});

// ---------------------------------------------------------------------------------------------------------------
// Mục Báo cáo, khóa/mở khóa (Story 7.4-b)
// ---------------------------------------------------------------------------------------------------------------

/** Khóa đang có của Sự kiện hay BTC (`LockState`); `null` khi không bị khóa. */
export type ModerationLock = { lockedAt: string; reason: string } | null;

export type ModeratedEventFixture = {
  id: string;
  name: string;
  slug: string;
  status: 'draft' | 'published' | 'hidden' | 'cancelled';
  organizationId: string;
  lock: ModerationLock;
  /** Số Vé `valid` (xem trước lệnh hủy, bảng Sự kiện của BTC; Story 7.5); mặc định 0. Hủy → 0. */
  validTickets?: number;
  /** Số Người mua sẽ nhận email nếu hủy (xem trước lệnh hủy; Story 7.5); mặc định 0. */
  emailBuyers?: number;
};

export type ModeratedOrganizationFixture = { id: string; name: string; lock: ModerationLock };

export type EventReportReason = 'scam' | 'misleading' | 'impersonation' | 'prohibited' | 'other';

export type AdminReportFixture = {
  id: string;
  eventId: string;
  reason: EventReportReason;
  description: string | null;
  createdAt: string;
  status: 'open' | 'closed';
  closedAt: string | null;
  reporterIpLabel: string;
};

export type ModerationLogFixture = {
  id: string;
  target: 'event' | 'organization';
  action: 'locked' | 'unlocked' | 'cancelled';
  reason: string;
  actorEmail: string | null;
  createdAt: string;
  /** Dòng của Sự kiện; `null` cho dòng của BTC. */
  eventId: string | null;
  organizationId: string;
};

/** Dữ liệu có trạng thái của mục Báo cáo: Sự kiện, BTC, báo cáo, nhật ký (mới thêm ở cuối). */
export type ModerationState = {
  events: ModeratedEventFixture[];
  organizations: ModeratedOrganizationFixture[];
  reports: AdminReportFixture[];
  log: ModerationLogFixture[];
};

/** Thứ tự danh mục lý do (như `EVENT_REPORT_REASONS`): hòa số lượng thì theo thứ tự này. */
const REASON_ORDER: EventReportReason[] = ['scam', 'misleading', 'impersonation', 'prohibited', 'other'];

export const EVENT_REPORTS_KEY = (status: 'pending' | 'all') => `GET /admin/event-reports?status=${status}`;
export const eventReportKey = (eventId: string) => `GET /admin/event-reports/${eventId}`;
export const closeReportsKey = (eventId: string) => `POST /admin/event-reports/${eventId}/close`;
export const eventLockKey = (eventId: string, action: 'lock' | 'unlock') => `POST /admin/events/${eventId}/${action}`;
export const organizationLockKey = (organizationId: string, action: 'lock' | 'unlock') =>
  `POST /admin/organizations/${organizationId}/${action}`;
export const eventCancelKey = (eventId: string) => `POST /admin/events/${eventId}/cancel`;
export const eventCancelPreviewKey = (eventId: string) => `GET /admin/events/${eventId}/cancel-preview`;
export const organizationEventsKey = (organizationId: string) => `GET /admin/organizations/${organizationId}/events`;
export const eventRefundsExportKey = (eventId: string) => `GET /admin/events/${eventId}/refunds/export`;

/** Tên file CSV hoàn tiền API giả trả ở `Content-Disposition` (Story 7.5). */
export const refundsCsvFilename = (slug: string) => `hoan-tien-${slug}-20261212-1200.csv`;

/** Header `Idempotency-Key` hợp lệ (uuid), như api kiểm. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Id của dòng nhật ký thứ `n` do API giả ghi (uuid v7 hợp lệ). */
const logId = (n: number) => `019a3b2c-0e${String(n).padStart(2, '0')}-7abc-8def-0123456789ab`;

/** Phản hồi của API giả: JSON, hoặc một file CSV (`csv`, kèm `Content-Disposition`). */
type AdminReply = Reply & { csv?: { body: string; filename: string } };

function moderationApi(state: ModerationState) {
  let nextLog = 50;
  const org = (id: string) => state.organizations.find((o) => o.id === id)!;
  const visibleEvent = (id: string) => state.events.find((e) => e.id === id && e.status !== 'draft');
  const moderatedEvent = (e: ModeratedEventFixture) => ({
    id: e.id,
    name: e.name,
    slug: e.slug,
    status: e.status,
    lock: e.lock,
  });
  const moderatedOrganization = (o: ModeratedOrganizationFixture) => ({ id: o.id, name: o.name, lock: o.lock });
  const reportsOf = (eventId: string) =>
    state.reports
      .filter((r) => r.eventId === eventId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  const groupOf = (e: ModeratedEventFixture) => {
    const reports = reportsOf(e.id);
    const counts = new Map<EventReportReason, number>();
    for (const r of reports) counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1);
    const openCount = reports.filter((r) => r.status === 'open').length;
    return {
      event: moderatedEvent(e),
      organization: moderatedOrganization(org(e.organizationId)),
      reportCount: reports.length,
      openCount,
      reasons: [...counts.entries()]
        .sort(([a, x], [b, y]) => y - x || REASON_ORDER.indexOf(a) - REASON_ORDER.indexOf(b))
        .map(([reason, count]) => ({ reason, count })),
      latestReportAt: reports[0]!.createdAt,
      status: openCount > 0 ? 'pending' : 'resolved',
    };
  };
  const now = () => new Date().toISOString();
  const appendLog = (entry: Omit<ModerationLogFixture, 'id' | 'createdAt' | 'actorEmail'>) =>
    state.log.push({ ...entry, id: logId(nextLog++), createdAt: now(), actorEmail: EMAIL });

  return (key: string, request: Request): AdminReply | undefined => {
    const list = /^GET \/admin\/event-reports(?:\?status=(pending|all))?$/.exec(key);
    const detail = /^GET \/admin\/event-reports\/([^/?]+)$/.exec(key);
    const close = /^POST \/admin\/event-reports\/([^/]+)\/close$/.exec(key);
    const eventLock = /^POST \/admin\/events\/([^/]+)\/(lock|unlock)$/.exec(key);
    const orgLock = /^POST \/admin\/organizations\/([^/]+)\/(lock|unlock)$/.exec(key);
    const cancel = /^POST \/admin\/events\/([^/]+)\/cancel$/.exec(key);
    const cancelPreview = /^GET \/admin\/events\/([^/]+)\/cancel-preview$/.exec(key);
    const orgEvents = /^GET \/admin\/organizations\/([^/]+)\/events$/.exec(key);
    const refundsExport = /^GET \/admin\/events\/([^/]+)\/refunds\/export$/.exec(key);
    if (list) {
      const all = list[1] === 'all';
      const groups = state.events
        .filter((e) => e.status !== 'draft' && reportsOf(e.id).length > 0)
        .map(groupOf)
        .filter((g) => all || g.openCount > 0)
        .sort((a, b) => b.latestReportAt.localeCompare(a.latestReportAt));
      return { status: 200, body: groups };
    }
    if (detail) {
      const e = visibleEvent(decodeURIComponent(detail[1]!));
      if (!e) return apiError(404, 'EVENT_NOT_FOUND');
      const reports = reportsOf(e.id);
      const openCount = reports.filter((r) => r.status === 'open').length;
      return {
        status: 200,
        body: {
          event: moderatedEvent(e),
          organization: moderatedOrganization(org(e.organizationId)),
          status: openCount > 0 ? 'pending' : 'resolved',
          openCount,
          reports: reports.map(({ eventId: _eventId, ...r }) => r),
          log: state.log
            .filter((l) => l.eventId === e.id || (l.eventId === null && l.organizationId === e.organizationId))
            .slice()
            .reverse()
            .map(({ eventId: _eventId, organizationId: _organizationId, ...l }) => l),
        },
      };
    }
    if (close) {
      const e = visibleEvent(decodeURIComponent(close[1]!));
      if (!e) return apiError(404, 'EVENT_NOT_FOUND');
      const open = state.reports.filter((r) => r.eventId === e.id && r.status === 'open');
      for (const r of open) Object.assign(r, { status: 'closed', closedAt: now() });
      return { status: 200, body: { eventId: e.id, status: 'resolved', closedCount: open.length } };
    }
    if (cancelPreview) {
      const e = visibleEvent(decodeURIComponent(cancelPreview[1]!));
      if (!e) return apiError(404, 'EVENT_NOT_FOUND');
      return { status: 200, body: { validTickets: e.validTickets ?? 0, emailBuyers: e.emailBuyers ?? 0 } };
    }
    if (orgEvents) {
      const id = decodeURIComponent(orgEvents[1]!);
      if (!state.organizations.some((o) => o.id === id)) return apiError(404, 'NOT_FOUND');
      return {
        status: 200,
        body: state.events
          .filter((e) => e.organizationId === id && e.status !== 'draft')
          .map((e) => ({ ...moderatedEvent(e), validTickets: e.validTickets ?? 0 })),
      };
    }
    if (cancel) {
      // Như api: 400 (`Idempotency-Key` rồi lý do) → 404 EVENT_NOT_FOUND → 409 EVENT_STATUS_CONFLICT (đã hủy) → 409
      // EVENT_NOT_LOCKED.
      const idempotencyKey = request.headers()['idempotency-key'];
      if (idempotencyKey === undefined || !UUID.test(idempotencyKey)) {
        const code = idempotencyKey === undefined ? 'invalid_type' : 'invalid_format';
        return apiError(400, 'VALIDATION_FAILED', { issues: [{ path: 'headers.idempotency-key', code }] });
      }
      const reason = String((request.postDataJSON() as { reason?: unknown } | null)?.reason ?? '').trim();
      if (reason.length < 5 || reason.length > 500) {
        return apiError(400, 'VALIDATION_FAILED', { issues: [{ path: 'reason', code: 'too_small' }] });
      }
      const e = visibleEvent(decodeURIComponent(cancel[1]!));
      if (!e) return apiError(404, 'EVENT_NOT_FOUND');
      if (e.status === 'cancelled') return apiError(409, 'EVENT_STATUS_CONFLICT', { status: 'cancelled' });
      if (e.lock === null && org(e.organizationId).lock === null) return apiError(409, 'EVENT_NOT_LOCKED');
      e.status = 'cancelled';
      e.validTickets = 0;
      appendLog({ target: 'event', action: 'cancelled', reason, eventId: e.id, organizationId: e.organizationId });
      return { status: 200, body: moderatedEvent(e) };
    }
    if (refundsExport) {
      const e = visibleEvent(decodeURIComponent(refundsExport[1]!));
      if (!e) return apiError(404, 'EVENT_NOT_FOUND');
      if (e.status !== 'cancelled') return apiError(409, 'EVENT_NOT_CANCELLED');
      return {
        status: 200,
        csv: { body: '\uFEFFTên người mua,Mã Đơn\r\n', filename: refundsCsvFilename(e.slug) },
      };
    }
    if (eventLock || orgLock) {
      const [, rawId, action] = (eventLock ?? orgLock)!;
      const id = decodeURIComponent(rawId!);
      const target = eventLock ? 'event' : 'organization';
      const subject = eventLock ? visibleEvent(id) : state.organizations.find((o) => o.id === id);
      if (!subject) return apiError(404, eventLock ? 'EVENT_NOT_FOUND' : 'NOT_FOUND');
      const reason = String((request.postDataJSON() as { reason?: unknown } | null)?.reason ?? '').trim();
      if (reason.length < 5 || reason.length > 500) {
        return apiError(400, 'VALIDATION_FAILED', { issues: [{ path: 'reason', code: 'too_small' }] });
      }
      const organizationId = eventLock ? (subject as ModeratedEventFixture).organizationId : id;
      if (action === 'lock' && subject.lock === null) {
        subject.lock = { lockedAt: now(), reason };
        appendLog({ target, action: 'locked', reason, eventId: eventLock ? id : null, organizationId });
      } else if (action === 'unlock' && subject.lock !== null) {
        subject.lock = null;
        appendLog({ target, action: 'unlocked', reason, eventId: eventLock ? id : null, organizationId });
      }
      return { status: 200, body: { target, id, lock: subject.lock } };
    }
    return undefined;
  };
}

/** Api chỉ trả tối đa chừng này job dead-letter (như `DEAD_LETTER_JOBS_LIMIT`). */
const DEAD_LETTER_LIMIT = 200;

export const DEAD_LETTERS_KEY = 'GET /admin/dead-letters';
export const requeueKey = (id: string) => `POST /admin/dead-letters/${id}/requeue`;

/** Một lời gọi admin kèm header của request (vd. `idempotency-key` của thao tác khóa, Story 7.4-b). */
export type AdminCall = Call & { headers: Record<string, string> };

/**
 * API admin có trạng thái. Tab "Tạm ngừng bán" đọc `suspended` (theo thứ tự truyền vào, như api: ngắt lâu nhất trước); "Mở lại" gỡ BTC khỏi danh sách (204), BTC không còn trong danh sách → 409
 * `PAYMENT_SERVICE_NOT_SUSPENDED`. Tab "Dead-letter" đọc `deadLetters` (theo thứ tự truyền vào, như api: mới nhất trước;
 * tối đa 200 job kèm `total`); "Requeue" gỡ job khỏi danh sách (204), job không còn → 409 `DEAD_LETTER_JOB_GONE`.
 * Mục Báo cáo (Story 7.4-b) đọc `moderation`: danh sách nhóm theo bộ lọc, chi tiết (Sự kiện nháp/id sai → 404
 * `EVENT_NOT_FOUND`), khóa/mở khóa Sự kiện hay BTC (đã ở kết quả → 200 trạng thái hiện tại, không ghi nhật ký; lý do
 * ngoài 5–500 ký tự → 400) và "Đánh dấu đã xử lý", như api. Story 7.5: xem trước lệnh hủy, Sự kiện đang bán, ẩn hoặc
 * đã hủy của BTC (không nháp), hủy Sự kiện đang bị khóa (400 → 404 → 409 `EVENT_STATUS_CONFLICT` → 409 `EVENT_NOT_LOCKED`; ghi nhật ký
 * `cancelled`) và CSV hoàn tiền (chưa hủy → 409 `EVENT_NOT_CANCELLED`). Mỗi lời gọi ghi cả header của request.
 * `gate` (nếu trả `Reply`) thay mọi phản hồi, để giả lập mạng không được phép (`adminIpNotAllowed`), mất cờ,
 * hết phiên…
 */
export async function mockAdminApi(
  page: Page,
  {
    gate,
    handlers = {},
    suspended = [],
    deadLetters = [],
    moderation = { events: [], organizations: [], reports: [], log: [] },
  }: {
    gate?: Gate;
    handlers?: Record<string, Handler>;
    suspended?: SuspendedOrganization[];
    deadLetters?: DeadLetterJob[];
    moderation?: ModerationState;
  } = {},
): Promise<AdminCall[]> {
  const calls: AdminCall[] = [];
  const cors = {
    'access-control-allow-origin': WEB_ORIGIN,
    'access-control-allow-credentials': 'true',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    // `idempotency-key`: khóa, mở khóa và "Đánh dấu đã xử lý" (Story 7.4-b), hủy Sự kiện (Story 7.5).
    'access-control-allow-headers': 'accept, content-type, idempotency-key',
    // Tên file của CSV hoàn tiền (Story 7.5).
    'access-control-expose-headers': 'content-disposition',
  };
  const moderationReply = moderationApi(moderation);
  await page.route('**/v1/admin/**', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/v1/, '');
    const key = `${request.method()} ${path}${url.search}`;
    calls.push({
      method: request.method(),
      path: `${path}${url.search}`,
      body: request.postDataJSON() as unknown,
      headers: request.headers(),
    });

    let reply: AdminReply | undefined = gate?.(request);
    if (!reply && handlers[key]) reply = await handlers[key](request);
    if (!reply) reply = moderationReply(key, request);
    if (!reply) {
      const resume = /^POST \/admin\/organizations\/([^/]+)\/payment-service\/resume$/.exec(key);
      const requeue = /^POST \/admin\/dead-letters\/([^/]+)\/requeue$/.exec(key);
      if (key === SUSPENDED_KEY) reply = { status: 200, body: suspended };
      else if (resume) {
        const index = suspended.findIndex((o) => o.id === decodeURIComponent(resume[1]!));
        if (index < 0) reply = apiError(409, 'PAYMENT_SERVICE_NOT_SUSPENDED');
        else {
          suspended.splice(index, 1);
          reply = { status: 204 };
        }
      } else if (key === DEAD_LETTERS_KEY) {
        reply = { status: 200, body: { items: deadLetters.slice(0, DEAD_LETTER_LIMIT), total: deadLetters.length } };
      } else if (requeue) {
        const index = deadLetters.findIndex((j) => j.id === decodeURIComponent(requeue[1]!));
        if (index < 0) reply = apiError(409, 'DEAD_LETTER_JOB_GONE');
        else {
          deadLetters.splice(index, 1);
          reply = { status: 204 };
        }
      } else reply = apiError(500, 'INTERNAL_ERROR');
    }
    if (reply.csv) {
      return route.fulfill({
        status: reply.status,
        headers: {
          ...cors,
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="${reply.csv.filename}"`,
        },
        body: reply.csv.body,
      });
    }
    return route.fulfill({
      status: reply.status,
      headers: { ...cors, 'content-type': 'application/json' },
      body: reply.body === undefined ? '' : JSON.stringify(reply.body),
    });
  });
  return calls;
}
