import { randomBytes, randomUUID } from 'node:crypto';
import { DiscoveryModule } from '@nestjs/core';
import {
  adminEventLockApiPath,
  adminEventReportApiPath,
  adminEventUnlockApiPath,
  adminOrganizationLockApiPath,
  adminOrganizationUnlockApiPath,
  CreatedCheckerInvite,
  ErrorResponse,
  EventAvailability,
  EventDetail,
  EventReportGroupDetail,
  eventReportApiPath,
  IDEMPOTENCY_KEY_HEADER,
  JobQueue,
  LOCK_REASON_MAX,
  LockStatus,
  NotOnSaleDetails,
  PublishReadiness,
  RealtimeTopic,
  StatusNoticeList,
  type BuyerTicket,
} from '@tickee/contracts';
import pg from 'pg';
import type { PgBoss } from 'pg-boss';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lockEvent, lockOrganization } from '../../src/flows/index.js';
import type { PlatformAdminContext } from '../../src/platform/access/index.js';
import { DATABASE, type Database } from '../../src/platform/db/index.js';
import { BOSS } from '../../src/platform/jobs/index.js';
import { REALTIME_CHANNEL } from '../../src/platform/realtime/index.js';
import { databaseUrl } from '../helpers.js';
import { createHarness, signIn, signUp, type Harness } from '../identity/harness.js';
import {
  eventOnSale,
  eventsPath,
  inventory,
  ipnKeyOf,
  orderBody,
  paidReadyOrg,
  parseOrder,
  postOrder,
  resetOrderRateLimit,
  type Org,
  type PayoutSpec,
  type SaleEvent,
  type User,
} from '../ordering/order-fixtures.js';
import { discoverRoutes, ORG_ROUTE } from '../organizer/routes.js';
import { orderState, postIpn, reviewItemsOf } from '../payment/ipn-fixtures.js';
import { sleep } from '../platform/sse-client.js';
import {
  fakeAccount,
  fakeIpnPayload,
  fakeStatusIpnPayload,
  signIpn,
  startTingeeFake,
  type FakeIpnPayload,
  type TingeeFake,
} from '../tingee-fake/server.js';
import type { TingeeCredential } from '../../src/modules/tingee/index.js';
import { signUpPlatformAdmin } from './platform-admin.js';

/*
 * Story 7.4-a: khóa/mở khóa Sự kiện và BTC của Quản trị Tingee (`POST /v1/admin/events/:eventId/lock|unlock`,
 * `POST /v1/admin/organizations/:orgId/lock|unlock`, `flows/moderation.flow.ts`) trên Postgres thật và Tingee fake. Mọi
 * dòng của I/O Matrix về khóa: khóa, khóa lặp, khóa BTC (Sự kiện `published`, `hidden`, nháp), đóng băng lệnh ghi của BTC
 * (kể cả thứ tự `EVENT_CANCELLED` > `EVENT_LOCKED` > `ORGANIZATION_LOCKED`), tạo Sự kiện khi BTC bị khóa, BTC bị khóa vẫn
 * làm việc, tiền về khi khóa (IPN Đơn `pending`/`expired`), mở khóa, body/khóa sai, không đủ quyền, không có đối tượng,
 * rollback; AC 1–3. Mục Báo cáo (danh sách, chi tiết, đóng) ở `event-reports-admin.test.ts`; giới hạn IP ở
 * `admin-ip.test.ts`. Mỗi test dùng Sự kiện (và khi khóa BTC, BTC) mới.
 */

const MAIN: TingeeCredential = { clientId: 'tg-moderation-7a4c', secretToken: 'tg-moderation-secret-Lk9Mn8Bv7' };
const account = fakeAccount({ accountName: 'TRAN VAN BINH' });
const PAYOUT: PayoutSpec = {
  vaAccountNumber: String(account.vaAccountNumber),
  accountName: String(account.accountName),
  bankName: String(account.bankName),
};
const PRICE = 120_000;
const REASON = 'Nhiều báo cáo lừa đảo chưa được làm rõ';

let fake: TingeeFake;
let h: Harness;
let org: Org;
let admin: Awaited<ReturnType<typeof signUpPlatformAdmin>>;
let boss: PgBoss;
let db: Database;
let listener: pg.Client;
/** Mọi tín hiệu realtime đã commit (kết nối `LISTEN` riêng của test). */
const signals: Record<string, unknown>[] = [];

beforeAll(async () => {
  fake = await startTingeeFake({ merchants: [{ ...MAIN, accounts: [account] }] });
  // Một hop proxy tin cậy: mỗi báo cáo mang IP ngẫu nhiên (`X-Forwarded-For`), nên giới hạn theo IP của báo cáo (đếm trên
  // DB dùng chung giữa các lần chạy) không chặn lần chạy sau.
  h = await createHarness({ TINGEE_BASE_URL: fake.url, TRUST_PROXY_HOPS: 1 }, { imports: [DiscoveryModule] });
  listener = new pg.Client({ connectionString: databaseUrl() });
  await listener.connect();
  listener.on('notification', (message) => signals.push(JSON.parse(message.payload ?? '{}') as Record<string, unknown>));
  await listener.query(`LISTEN ${REALTIME_CHANNEL}`);
  org = await newOrg('CLB Cầu lông Quận 10');
  admin = await signUpPlatformAdmin(h);
  boss = h.app.get<PgBoss>(BOSS);
  db = h.app.get<Database>(DATABASE);
});
beforeEach(async () => {
  await resetOrderRateLimit(h);
});
afterAll(async () => {
  await listener.end();
  await h.close();
  await fake.close();
});

/**
 * BTC mới, đã duyệt Closed Beta, có tài khoản nhận tiền khớp merchant của Tingee fake. Chờ tín hiệu `org_status_changed`
 * của lần duyệt Closed Beta tới (NOTIFY không đồng bộ) để test đếm tín hiệu từ một mốc ổn định.
 */
async function newOrg(name: string): Promise<Org> {
  const created = await paidReadyOrg(h, { name, credential: MAIN, payout: PAYOUT });
  // Vòng chờ tay: `expect.poll` không dùng được trong `beforeAll`.
  for (let waited = 0; statusSignalsOf(created.orgId).length < 1; waited += 50) {
    if (waited > 2_000) throw new Error('Không nhận được org_status_changed của lần duyệt Closed Beta');
    await sleep(50);
  }
  return created;
}

const errorOf = (res: Response) => ErrorResponse.parse(res.body).error;

function expectError(res: Response, status: number, code: string) {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  expect(errorOf(res).code).toBe(code);
}

/** Sự kiện mới của `owner` đã mở bán: Hạng vé có phí và Hạng vé 0đ. */
const saleEvent = (owner: Org = org) =>
  eventOnSale(owner, [
    { name: 'Vé thường', price: PRICE, capacity: 20 },
    { name: 'Vé mời', price: 0, capacity: 20 },
  ]);

interface Placed {
  code: string;
  orderId: string;
  total: number;
  buyer: User;
  tickets: BuyerTicket[];
}

/** Người mua mới đặt `quantity` Vé Hạng vé thứ `tier` (0: có phí, Đơn `pending` có link; 1: 0đ, `paid`). */
async function place(sale: SaleEvent, tier: 0 | 1, quantity = 1): Promise<Placed> {
  const buyer = await signUp(h);
  const res = await postOrder(h, buyer, sale.event.slug, orderBody([{ ticketTypeId: sale.tiers[tier]!.id, quantity }]));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const order = parseOrder(res.body);
  return {
    code: order.code,
    orderId: (await orderState(h, order.code)).id,
    total: order.totalAmount,
    buyer,
    tickets: order.tickets,
  };
}

/** IPN đã ký tới URL IPN của BTC `owner`: 200. */
async function ipn(payload: FakeIpnPayload, owner: Org = org): Promise<void> {
  await postIpn(h, await ipnKeyOf(h, owner.orgId), signIpn(MAIN.secretToken, payload)).expect(200);
}

type Kind = 'event' | 'organization';
type Direction = 'lock' | 'unlock';

const PATH: Record<Kind, Record<Direction, (id: string) => string>> = {
  event: { lock: adminEventLockApiPath, unlock: adminEventUnlockApiPath },
  organization: { lock: adminOrganizationLockApiPath, unlock: adminOrganizationUnlockApiPath },
};

/** Gửi lệnh khóa/mở khóa. `key` mặc định uuid mới; `null` = không gửi header. */
function moderate(
  kind: Kind,
  direction: Direction,
  id: string,
  body: unknown = { reason: REASON },
  options: { cookie?: string; key?: string | null } = {},
) {
  let req = h.http.post(`/v1${PATH[kind][direction](id)}`).set('cookie', options.cookie ?? admin.cookie);
  if (options.key !== null) req = req.set(IDEMPOTENCY_KEY_HEADER, options.key ?? randomUUID());
  return req.send(body as object);
}

/** Lệnh khóa/mở khóa thành công: `200 LockStatus`, `no-store`. */
async function moderateOk(kind: Kind, direction: Direction, id: string, reason = REASON): Promise<LockStatus> {
  const res = await moderate(kind, direction, id, { reason });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return LockStatus.parse(res.body);
}

interface LockColumns {
  locked_at: Date | null;
  locked_by: string | null;
  lock_reason: string | null;
}

async function lockColumnsOf(table: 'events' | 'organizations', id: string): Promise<LockColumns & { status?: string }> {
  const { rows } = await h.db.pool.query<LockColumns & { status?: string }>(
    `SELECT locked_at, locked_by, lock_reason${table === 'events' ? ', status' : ''} FROM ${table} WHERE id = $1`,
    [id],
  );
  return rows[0]!;
}

interface LogRow {
  organization_id: string;
  event_id: string | null;
  target: string;
  action: string;
  reason: string;
  actor_user_id: string;
}

async function logRowsOf(where: { eventId?: string; organizationId?: string; target: Kind }): Promise<LogRow[]> {
  const { rows } = await h.db.pool.query<LogRow>(
    `SELECT organization_id, event_id, target, action, reason, actor_user_id FROM moderation_log
      WHERE target = $1 AND ($2::uuid IS NULL OR event_id = $2) AND ($3::uuid IS NULL OR organization_id = $3)
      ORDER BY created_at, id`,
    [where.target, where.eventId ?? null, where.organizationId ?? null],
  );
  return rows;
}

async function auditsOf(targetType: string, targetId: string, actions: readonly string[]) {
  const { rows } = await h.db.pool.query<{
    action: string;
    actor_user_id: string | null;
    organization_id: string | null;
    changed_fields: string[];
  }>(
    `SELECT action, actor_user_id, organization_id, changed_fields FROM audit_events
      WHERE target_type = $1 AND target_id = $2 AND action = ANY($3) ORDER BY created_at, id`,
    [targetType, targetId, actions],
  );
  return rows;
}

const LOCK_AUDIT_ACTIONS = ['event.locked', 'event.unlocked', 'organization.locked', 'organization.unlocked'];

const revalidateJobsOf = (slug: string) => boss.findJobs(JobQueue.EVENT_REVALIDATE_PUBLIC_PAGE, { data: { slug } });

/** Tín hiệu `org_status_changed` đã nhận của BTC. */
const statusSignalsOf = (organizationId: string) =>
  signals.filter((s) => s.type === RealtimeTopic.ORG_STATUS_CHANGED && s.organizationId === organizationId);

/** `eventReason` của trang công khai (memo 2 giây trong process: chờ tới khi khớp). */
async function expectAvailability(slug: string, eventReason: string | null): Promise<void> {
  await expect
    .poll(
      async () => EventAvailability.parse((await h.http.get(`/v1/events/${slug}/availability`).expect(200)).body).eventReason,
      { timeout: 4_000, interval: 250 },
    )
    .toBe(eventReason);
}

async function noticesOf(owner: Org, cookie = owner.owner.cookie) {
  const res = await h.http.get(`/v1/orgs/${owner.orgId}/notices`).set('cookie', cookie).expect(200);
  return StatusNoticeList.parse(res.body);
}

async function eventDetailOf(owner: Org, eventId: string): Promise<EventDetail> {
  return EventDetail.parse((await h.http.get(eventsPath(owner, eventId)).set('cookie', owner.owner.cookie).expect(200)).body);
}

/** Đặt Đơn có phí bị từ chối vì Sự kiện không bán: `409 NOT_ON_SALE` `locked`. */
async function expectOrderRejected(sale: SaleEvent): Promise<void> {
  const res = await postOrder(h, await signUp(h), sale.event.slug, orderBody([{ ticketTypeId: sale.tiers[0]!.id, quantity: 1 }]));
  expectError(res, 409, 'NOT_ON_SALE');
  expect(NotOnSaleDetails.parse(errorOf(res).details)).toEqual({ reason: 'locked' });
}

/** Người mua gửi một báo cáo cho Sự kiện. */
async function report(slug: string, description = `Báo cáo ${randomUUID()}`) {
  const reporter = await signUp(h);
  await h.http
    .post(`/v1${eventReportApiPath(slug)}`)
    .set('x-forwarded-for', `2001:db8:${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}::7`)
    .set('cookie', reporter.cookie)
    .set(IDEMPOTENCY_KEY_HEADER, randomUUID())
    .send({ reason: 'scam', description })
    .expect(201);
  return { reporter, description };
}

// ---------------------------------------------------------------------------------------------------------------
// Quyền, body, đối tượng
// ---------------------------------------------------------------------------------------------------------------

describe('quyền, body và đối tượng', () => {
  it('chưa đăng nhập → 401; tài khoản thường (kể cả Owner, đã bật 2FA) → 403 FORBIDDEN_ROLE; không đổi gì', async () => {
    const sale = await saleEvent();
    for (const [kind, id] of [['event', sale.event.id], ['organization', org.orgId]] as const) {
      for (const direction of ['lock', 'unlock'] as const) {
        const anonymous = await h.http
          .post(`/v1${PATH[kind][direction](id)}`)
          .set(IDEMPOTENCY_KEY_HEADER, randomUUID())
          .send({ reason: REASON });
        expectError(anonymous, 401, 'UNAUTHENTICATED');
        expectError(await moderate(kind, direction, id, undefined, { cookie: org.owner.cookie }), 403, 'FORBIDDEN_ROLE');
      }
    }
    expect(await lockColumnsOf('events', sale.event.id)).toMatchObject({ locked_at: null, locked_by: null, lock_reason: null });
    expect(await lockColumnsOf('organizations', org.orgId)).toMatchObject({ locked_at: null });
    expect(await logRowsOf({ eventId: sale.event.id, target: 'event' })).toEqual([]);
  });

  it('Quản trị Tingee chưa step-up trong phiên → 403 TOTP_REQUIRED, không đổi gì', async () => {
    const sale = await saleEvent();
    const fresh = await signIn(h, admin.email);
    const res = await moderate('event', 'lock', sale.event.id, undefined, { cookie: fresh });
    expectError(res, 403, 'TOTP_REQUIRED');
    expect(await lockColumnsOf('events', sale.event.id)).toMatchObject({ locked_at: null });
  });

  it('thiếu/sai Idempotency-Key, lý do thiếu, rỗng, ngoài 5–500 ký tự sau trim → 400 VALIDATION_FAILED, không đổi gì', async () => {
    const sale = await saleEvent();
    for (const kind of ['event', 'organization'] as const) {
      const id = kind === 'event' ? sale.event.id : org.orgId;
      expectError(await moderate(kind, 'lock', id, { reason: REASON }, { key: null }), 400, 'VALIDATION_FAILED');
      expectError(await moderate(kind, 'lock', id, { reason: REASON }, { key: 'khong-phai-uuid' }), 400, 'VALIDATION_FAILED');
      for (const body of [{}, { reason: '' }, { reason: '   ' }, { reason: '  abcd  ' }, { reason: 'x'.repeat(LOCK_REASON_MAX + 1) }, { reason: 42 }]) {
        expectError(await moderate(kind, 'lock', id, body), 400, 'VALIDATION_FAILED');
        expectError(await moderate(kind, 'unlock', id, body), 400, 'VALIDATION_FAILED');
      }
    }
    expect(await lockColumnsOf('events', sale.event.id)).toMatchObject({ locked_at: null });
    expect(await lockColumnsOf('organizations', org.orgId)).toMatchObject({ locked_at: null });
    expect(await logRowsOf({ eventId: sale.event.id, target: 'event' })).toEqual([]);
    expect(await logRowsOf({ organizationId: org.orgId, target: 'organization' })).toEqual([]);
  });

  it('lý do đúng biên (5 ký tự sau trim, 500 ký tự) được nhận và lưu đã trim', async () => {
    const sale = await saleEvent();
    expect((await moderateOk('event', 'lock', sale.event.id, '  abcde  ')).lock?.reason).toBe('abcde');
    const long = 'y'.repeat(LOCK_REASON_MAX);
    expect((await moderateOk('event', 'unlock', sale.event.id, long)).lock).toBeNull();
    expect((await logRowsOf({ eventId: sale.event.id, target: 'event' })).map((r) => r.reason)).toEqual(['abcde', long]);
  });

  it('Sự kiện nháp, id lạ hay sai dạng → 404 EVENT_NOT_FOUND; BTC lạ hay sai dạng → 404 NOT_FOUND', async () => {
    const draft = EventDetail.parse(
      (
        await h.http
          .post(eventsPath(org))
          .set('cookie', org.owner.cookie)
          .send({ name: 'Nháp', startsAt: '2099-11-16T07:00:00+07:00', endsAt: '2099-11-16T17:00:00+07:00' })
          .expect(201)
      ).body,
    );
    for (const direction of ['lock', 'unlock'] as const) {
      for (const id of [draft.id, randomUUID(), 'khong-phai-uuid']) {
        expectError(await moderate('event', direction, id), 404, 'EVENT_NOT_FOUND');
      }
      for (const id of [randomUUID(), 'khong-phai-uuid']) {
        expectError(await moderate('organization', direction, id), 404, 'NOT_FOUND');
      }
    }
    expect(await lockColumnsOf('events', draft.id)).toMatchObject({ locked_at: null });
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Khóa và mở khóa Sự kiện
// ---------------------------------------------------------------------------------------------------------------

describe('khóa và mở khóa Sự kiện', () => {
  it('AC 1: khóa → availability locked, tạo Đơn bị từ chối; mở khóa → vẫn published và bán lại; chi tiết nhóm có hai dòng nhật ký', async () => {
    const sale = await saleEvent();
    await report(sale.event.slug);
    const revalidatesBefore = (await revalidateJobsOf(sale.event.slug)).length;
    const signalsBefore = statusSignalsOf(org.orgId).length;

    const locked = await moderateOk('event', 'lock', sale.event.id);
    expect(locked).toEqual({
      target: 'event',
      id: sale.event.id,
      lock: { lockedAt: expect.stringMatching(/Z$/), reason: REASON },
    });
    expect(await lockColumnsOf('events', sale.event.id)).toEqual({
      locked_at: new Date(locked.lock!.lockedAt),
      locked_by: admin.userId,
      lock_reason: REASON,
      status: 'published',
    });
    expect(await logRowsOf({ eventId: sale.event.id, target: 'event' })).toEqual([
      {
        organization_id: org.orgId,
        event_id: sale.event.id,
        target: 'event',
        action: 'locked',
        reason: REASON,
        actor_user_id: admin.userId,
      },
    ]);
    expect(await auditsOf('event', sale.event.id, LOCK_AUDIT_ACTIONS)).toEqual([
      {
        action: 'event.locked',
        actor_user_id: admin.userId,
        organization_id: org.orgId,
        changed_fields: ['locked_at', 'locked_by', 'lock_reason'],
      },
    ]);
    expect(await revalidateJobsOf(sale.event.slug)).toHaveLength(revalidatesBefore + 1);
    await expect.poll(() => statusSignalsOf(org.orgId).length, { timeout: 2_000 }).toBe(signalsBefore + 1);
    expect(statusSignalsOf(org.orgId).at(-1)).toEqual({ type: 'org_status_changed', id: org.orgId, organizationId: org.orgId });
    await expectAvailability(sale.event.slug, 'locked');
    await expectOrderRejected(sale);
    // Bề mặt BTC: EventDetail có lúc khóa (không lý do), notices có EVENT_LOCKED kèm lý do.
    const detail = await eventDetailOf(org, sale.event.id);
    expect(detail).toMatchObject({ status: 'published', lock: { lockedAt: expect.any(String) }, organizationLocked: false });
    expect(JSON.stringify(detail)).not.toContain(REASON);
    expect((await noticesOf(org)).filter((n) => n.code === 'EVENT_LOCKED' && n.data.eventId === sale.event.id)).toEqual([
      {
        code: 'EVENT_LOCKED',
        severity: 'danger',
        blocking: true,
        dismissible: false,
        scope: 'event',
        audience: ['owner', 'admin'],
        data: { eventId: sale.event.id, eventName: sale.event.name, reason: REASON },
        version: locked.lock!.lockedAt,
      },
    ]);

    // Khóa lặp: 200 trạng thái hiện tại, giữ lý do cũ, không thêm nhật ký, audit, tín hiệu hay job.
    const again = await moderateOk('event', 'lock', sale.event.id, 'Lý do khác hẳn');
    expect(again).toEqual(locked);
    expect(await logRowsOf({ eventId: sale.event.id, target: 'event' })).toHaveLength(1);
    expect(await auditsOf('event', sale.event.id, LOCK_AUDIT_ACTIONS)).toHaveLength(1);
    expect(await revalidateJobsOf(sale.event.slug)).toHaveLength(revalidatesBefore + 1);
    expect((await lockColumnsOf('events', sale.event.id)).lock_reason).toBe(REASON);

    // Mở khóa: lý do bắt buộc; status giữ nguyên; bán lại.
    const UNLOCK_REASON = 'BTC đã gửi giấy phép tổ chức hợp lệ';
    expect(await moderateOk('event', 'unlock', sale.event.id, UNLOCK_REASON)).toEqual({
      target: 'event',
      id: sale.event.id,
      lock: null,
    });
    expect(await lockColumnsOf('events', sale.event.id)).toEqual({
      locked_at: null,
      locked_by: null,
      lock_reason: null,
      status: 'published',
    });
    expect((await auditsOf('event', sale.event.id, LOCK_AUDIT_ACTIONS)).map((a) => a.action)).toEqual([
      'event.locked',
      'event.unlocked',
    ]);
    expect(await revalidateJobsOf(sale.event.slug)).toHaveLength(revalidatesBefore + 2);
    await expect.poll(() => statusSignalsOf(org.orgId).length, { timeout: 2_000 }).toBe(signalsBefore + 2);
    await expectAvailability(sale.event.slug, null);
    await place(sale, 0);
    expect((await eventDetailOf(org, sale.event.id)).lock).toBeNull();
    expect((await noticesOf(org)).some((n) => n.code === 'EVENT_LOCKED' && n.data.eventId === sale.event.id)).toBe(false);

    // Mở khóa lặp: 200, không thêm gì.
    await moderateOk('event', 'unlock', sale.event.id, UNLOCK_REASON);
    expect(await logRowsOf({ eventId: sale.event.id, target: 'event' })).toHaveLength(2);

    // Chi tiết nhóm báo cáo: hai dòng nhật ký, mới trước, kèm email Quản trị Tingee, thời điểm, lý do.
    const res = await h.http.get(`/v1${adminEventReportApiPath(sale.event.id)}`).set('cookie', admin.cookie).expect(200);
    const group = EventReportGroupDetail.parse(res.body);
    expect(group.log).toEqual([
      expect.objectContaining({ target: 'event', action: 'unlocked', reason: UNLOCK_REASON, actorEmail: admin.email }),
      expect.objectContaining({ target: 'event', action: 'locked', reason: REASON, actorEmail: admin.email }),
    ]);
    expect(Date.parse(group.log[1]!.createdAt)).toBeLessThanOrEqual(Date.parse(group.log[0]!.createdAt));
    // Khóa/mở khóa không tự đóng báo cáo.
    expect(group).toMatchObject({ status: 'pending', openCount: 1, event: { lock: null } });
  });

  it('Sự kiện hidden, cancelled, đã kết thúc vẫn khóa được; status không đổi', async () => {
    const hidden = await saleEvent();
    await h.http.post(`${eventsPath(org, hidden.event.id)}/hide`).set('cookie', org.owner.cookie).expect(200);
    const cancelled = await saleEvent();
    await h.http.post(`${eventsPath(org, cancelled.event.id)}/cancel`).set('cookie', org.owner.cookie).expect(200);
    const ended = await saleEvent();
    await h.db.pool.query(
      "UPDATE events SET starts_at = now() - interval '3 hours', ends_at = now() - interval '1 hour', effective_end_at = now() - interval '1 hour' WHERE id = $1",
      [ended.event.id],
    );
    for (const [sale, status] of [
      [hidden, 'hidden'],
      [cancelled, 'cancelled'],
      [ended, 'published'],
    ] as const) {
      expect((await moderateOk('event', 'lock', sale.event.id)).lock?.reason).toBe(REASON);
      expect(await lockColumnsOf('events', sale.event.id)).toMatchObject({ status, lock_reason: REASON });
      await moderateOk('event', 'unlock', sale.event.id);
      expect(await lockColumnsOf('events', sale.event.id)).toMatchObject({ status, locked_at: null });
    }
  });

  it('hai Quản trị Tingee khóa cùng lúc → đều 200 cùng một khóa, đúng một dòng nhật ký và một audit', async () => {
    const second = await signUpPlatformAdmin(h);
    const sale = await saleEvent();
    const results = await Promise.all(
      [admin.cookie, second.cookie, admin.cookie, second.cookie].map((cookie, i) =>
        moderate('event', 'lock', sale.event.id, { reason: `${REASON} ${i}` }, { cookie }),
      ),
    );
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    const locks = results.map((r) => LockStatus.parse(r.body).lock);
    expect(new Set(locks.map((l) => JSON.stringify(l))).size).toBe(1);
    expect(await logRowsOf({ eventId: sale.event.id, target: 'event' })).toHaveLength(1);
    expect(await auditsOf('event', sale.event.id, LOCK_AUDIT_ACTIONS)).toHaveLength(1);
  });

  it('đóng băng: mọi lệnh ghi của BTC lên Sự kiện bị khóa → 409 EVENT_LOCKED, không ghi gì; mở khóa thì ghi được', async () => {
    const sale = await eventOnSale(org, [{ name: 'Vé mời', price: 0, capacity: 20 }], {
      questions: [{ label: 'Cỡ áo', kind: 'text', required: false }],
    });
    await moderateOk('event', 'lock', sale.event.id);
    const before = await eventRowOf(sale.event.id);
    const attempts = writeAttempts(org, sale);
    for (const [label, attempt] of attempts) {
      const res = await attempt();
      expect(res.status, `${label}: ${JSON.stringify(res.body)}`).toBe(409);
      expect(errorOf(res).code, label).toBe('EVENT_LOCKED');
    }
    expect(await eventRowOf(sale.event.id)).toEqual(before);
    expect(await tierAndFormOf(org, sale)).toEqual({ tiers: 1, questions: 1 });

    await moderateOk('event', 'unlock', sale.event.id);
    await h.http.patch(`${eventsPath(org, sale.event.id)}/order-limit`).set('cookie', org.owner.cookie).send({ maxTicketsPerOrder: 4 }).expect(200);
    await h.http.post(`${eventsPath(org, sale.event.id)}/hide`).set('cookie', org.owner.cookie).expect(200);
  });

  it('đóng băng: Hiện lại Sự kiện hidden bị khóa → 409 EVENT_LOCKED, vẫn hidden, không ghi gì', async () => {
    const sale = await saleEvent();
    const base = eventsPath(org, sale.event.id);
    await h.http.post(`${base}/hide`).set('cookie', org.owner.cookie).expect(200);
    await moderateOk('event', 'lock', sale.event.id);
    const before = await eventRowOf(sale.event.id);
    expectError(await h.http.post(`${base}/unhide`).set('cookie', org.owner.cookie), 409, 'EVENT_LOCKED');
    expect(await eventRowOf(sale.event.id)).toEqual(before);
    expect(before.status).toBe('hidden');
    expect((await auditsOf('event', sale.event.id, ['event.unhidden'])).length).toBe(0);
  });

  it('thứ tự kiểm: Sự kiện đã hủy và bị khóa → mã của Sự kiện đã hủy (EVENT_CANCELLED, EVENT_STATUS_CONFLICT) trước EVENT_LOCKED', async () => {
    const sale = await eventOnSale(org, [{ name: 'Vé mời', price: 0, capacity: 20 }]);
    const base = eventsPath(org, sale.event.id);
    await h.http.post(`${base}/cancel`).set('cookie', org.owner.cookie).expect(200);
    await moderateOk('event', 'lock', sale.event.id);
    const owner = org.owner.cookie;
    expectError(
      await h.http.post(`${base}/ticket-types`).set('cookie', owner).send({ name: 'Mới', price: 0, capacity: 5 }),
      409,
      'EVENT_CANCELLED',
    );
    expectError(await h.http.patch(`${base}/order-limit`).set('cookie', owner).send({ maxTicketsPerOrder: 5 }), 409, 'EVENT_CANCELLED');
    expectError(await h.http.post(`${base}/hide`).set('cookie', owner), 409, 'EVENT_STATUS_CONFLICT');
    expectError(await h.http.post(`${base}/cancel`).set('cookie', owner), 409, 'EVENT_STATUS_CONFLICT');
    expectError(await h.http.post(`${base}/publish`).set('cookie', owner), 409, 'EVENT_NOT_DRAFT');
    // Danh sách hoàn tiền của Sự kiện đã hủy rồi bị khóa: 200 như khi chưa khóa (Quyết định 2).
    await h.http.get(`${base}/refunds`).set('cookie', owner).expect(200);
    await h.http.get(`${base}/refunds/export`).set('cookie', owner).expect(200);
  });

  it('BTC vẫn làm việc với Sự kiện bị khóa: danh sách và xuất Đơn, quét check-in, tra tay, mời và thu hồi CTV, danh sách hoàn tiền', async () => {
    const sale = await saleEvent();
    const free = await place(sale, 1);
    await moderateOk('event', 'lock', sale.event.id);
    await expectBtcStillWorks(org, sale, free);
  });

  it('rollback: lỗi enqueue sau khi ghi khóa → không còn cột khóa, nhật ký, audit, tín hiệu hay job', async () => {
    const sale = await saleEvent();
    const revalidatesBefore = (await revalidateJobsOf(sale.event.slug)).length;
    const signalsBefore = statusSignalsOf(org.orgId).length;
    await expect(lockEvent(db, failingBoss(), adminCtx(), sale.event.id, REASON)).rejects.toThrow('enqueue lỗi thử');
    expect(await lockColumnsOf('events', sale.event.id)).toMatchObject({ locked_at: null, locked_by: null, lock_reason: null });
    expect(await logRowsOf({ eventId: sale.event.id, target: 'event' })).toEqual([]);
    expect(await auditsOf('event', sale.event.id, LOCK_AUDIT_ACTIONS)).toEqual([]);
    expect(await revalidateJobsOf(sale.event.slug)).toHaveLength(revalidatesBefore);
    await sleep(300);
    expect(statusSignalsOf(org.orgId)).toHaveLength(signalsBefore);
    // Lần sau thành công bình thường.
    await moderateOk('event', 'lock', sale.event.id);
    await moderateOk('event', 'unlock', sale.event.id);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Khóa và mở khóa BTC
// ---------------------------------------------------------------------------------------------------------------

describe('khóa và mở khóa BTC', () => {
  it('BTC có Sự kiện published, hidden, nháp: khóa → mọi Sự kiện không nháp bán locked, revalidate từng Sự kiện không nháp, notices ORGANIZATION_LOCKED kèm lý do', async () => {
    const owner = await newOrg('CLB bị khóa toàn bộ');
    const published = await saleEvent(owner);
    const hidden = await saleEvent(owner);
    await h.http.post(`${eventsPath(owner, hidden.event.id)}/hide`).set('cookie', owner.owner.cookie).expect(200);
    const draft = EventDetail.parse(
      (
        await h.http
          .post(eventsPath(owner))
          .set('cookie', owner.owner.cookie)
          .send({ name: 'Nháp', startsAt: '2099-11-16T07:00:00+07:00', endsAt: '2099-11-16T17:00:00+07:00' })
          .expect(201)
      ).body,
    );
    const jobsBefore = new Map(
      await Promise.all(
        [published, hidden].map(async (s) => [s.event.slug, (await revalidateJobsOf(s.event.slug)).length] as const),
      ),
    );
    const signalsBefore = statusSignalsOf(owner.orgId).length;

    const locked = await moderateOk('organization', 'lock', owner.orgId);
    expect(locked).toEqual({ target: 'organization', id: owner.orgId, lock: { lockedAt: expect.any(String), reason: REASON } });
    expect(await lockColumnsOf('organizations', owner.orgId)).toEqual({
      locked_at: new Date(locked.lock!.lockedAt),
      locked_by: admin.userId,
      lock_reason: REASON,
    });
    // Khóa BTC không đổi status hay khóa của Sự kiện nào.
    expect(await lockColumnsOf('events', published.event.id)).toMatchObject({ status: 'published', locked_at: null });
    expect(await lockColumnsOf('events', hidden.event.id)).toMatchObject({ status: 'hidden', locked_at: null });
    expect(await logRowsOf({ organizationId: owner.orgId, target: 'organization' })).toEqual([
      {
        organization_id: owner.orgId,
        event_id: null,
        target: 'organization',
        action: 'locked',
        reason: REASON,
        actor_user_id: admin.userId,
      },
    ]);
    expect(await auditsOf('organization', owner.orgId, LOCK_AUDIT_ACTIONS)).toEqual([
      {
        action: 'organization.locked',
        actor_user_id: admin.userId,
        organization_id: owner.orgId,
        changed_fields: ['locked_at', 'locked_by', 'lock_reason'],
      },
    ]);
    for (const s of [published, hidden]) {
      expect(await revalidateJobsOf(s.event.slug), s.event.slug).toHaveLength(jobsBefore.get(s.event.slug)! + 1);
    }
    expect(await revalidateJobsOf(draft.slug)).toEqual([]);
    await expect.poll(() => statusSignalsOf(owner.orgId).length, { timeout: 2_000 }).toBe(signalsBefore + 1);
    await expectAvailability(published.event.slug, 'locked');
    await expectAvailability(hidden.event.slug, 'locked');
    await expectOrderRejected(published);

    const admins = await signUp(h);
    await h.db.pool.query("INSERT INTO members (organization_id, user_id, role) VALUES ($1, $2, 'admin')", [
      owner.orgId,
      admins.userId,
    ]);
    for (const cookie of [owner.owner.cookie, admins.cookie]) {
      const notices = await noticesOf(owner, cookie);
      expect(notices[0]).toEqual({
        code: 'ORGANIZATION_LOCKED',
        severity: 'danger',
        blocking: true,
        dismissible: false,
        scope: 'organization',
        audience: ['owner', 'admin'],
        data: { reason: REASON },
        version: locked.lock!.lockedAt,
      });
    }
    expect((await eventDetailOf(owner, published.event.id)).organizationLocked).toBe(true);
    expect((await eventDetailOf(owner, draft.id)).organizationLocked).toBe(true);

    // Khóa lặp: 200, giữ lý do cũ, không ghi thêm.
    expect(await moderateOk('organization', 'lock', owner.orgId, 'Lý do khác hẳn')).toEqual(locked);
    expect(await logRowsOf({ organizationId: owner.orgId, target: 'organization' })).toHaveLength(1);
    expect(await auditsOf('organization', owner.orgId, LOCK_AUDIT_ACTIONS)).toHaveLength(1);

    // Mở khóa: bán lại, revalidate lần nữa, notices hết khóa.
    expect(await moderateOk('organization', 'unlock', owner.orgId, 'Đã xác minh BTC')).toEqual({
      target: 'organization',
      id: owner.orgId,
      lock: null,
    });
    expect(await lockColumnsOf('organizations', owner.orgId)).toEqual({ locked_at: null, locked_by: null, lock_reason: null });
    for (const s of [published, hidden]) {
      expect(await revalidateJobsOf(s.event.slug)).toHaveLength(jobsBefore.get(s.event.slug)! + 2);
    }
    await expectAvailability(published.event.slug, null);
    await expectAvailability(hidden.event.slug, 'hidden');
    await place(published, 0);
    expect((await noticesOf(owner)).some((n) => n.code === 'ORGANIZATION_LOCKED')).toBe(false);
    expect((await auditsOf('organization', owner.orgId, LOCK_AUDIT_ACTIONS)).map((a) => a.action)).toEqual([
      'organization.locked',
      'organization.unlocked',
    ]);
  });

  it('đóng băng: BTC bị khóa → lệnh ghi lên Sự kiện (kể cả nháp) và tạo Sự kiện → 409 ORGANIZATION_LOCKED; readiness ORGANIZATION_NOT_LOCKED chưa đạt', async () => {
    const owner = await newOrg('CLB đóng băng');
    const sale = await eventOnSale(owner, [{ name: 'Vé mời', price: 0, capacity: 20 }], {
      questions: [{ label: 'Cỡ áo', kind: 'text', required: false }],
    });
    const draftBody = { name: 'Nháp', startsAt: '2099-11-16T07:00:00+07:00', endsAt: '2099-11-16T17:00:00+07:00', refundPolicy: 'Không hoàn.' };
    const draft = EventDetail.parse((await h.http.post(eventsPath(owner)).set('cookie', owner.owner.cookie).send(draftBody).expect(201)).body);
    await h.http
      .post(`${eventsPath(owner, draft.id)}/ticket-types`)
      .set('cookie', owner.owner.cookie)
      .send({ name: 'Vé mời', price: 0, capacity: 5 })
      .expect(201);
    // Sự kiện hidden (cho "Hiện lại") và Sự kiện đã hủy (danh sách hoàn tiền vẫn xem được).
    const hidden = await saleEvent(owner);
    await h.http.post(`${eventsPath(owner, hidden.event.id)}/hide`).set('cookie', owner.owner.cookie).expect(200);
    const cancelled = await saleEvent(owner);
    await h.http.post(`${eventsPath(owner, cancelled.event.id)}/cancel`).set('cookie', owner.owner.cookie).expect(200);
    await moderateOk('organization', 'lock', owner.orgId);

    const hiddenBefore = await eventRowOf(hidden.event.id);
    expectError(
      await h.http.post(`${eventsPath(owner, hidden.event.id)}/unhide`).set('cookie', owner.owner.cookie),
      409,
      'ORGANIZATION_LOCKED',
    );
    expect(await eventRowOf(hidden.event.id)).toEqual(hiddenBefore);
    await h.http.get(`${eventsPath(owner, cancelled.event.id)}/refunds`).set('cookie', owner.owner.cookie).expect(200);
    await h.http.get(`${eventsPath(owner, cancelled.event.id)}/refunds/export`).set('cookie', owner.owner.cookie).expect(200);

    const before = await eventRowOf(sale.event.id);
    for (const [label, attempt] of writeAttempts(owner, sale)) {
      const res = await attempt();
      expect(res.status, `${label}: ${JSON.stringify(res.body)}`).toBe(409);
      expect(errorOf(res).code, label).toBe('ORGANIZATION_LOCKED');
    }
    expect(await eventRowOf(sale.event.id)).toEqual(before);

    const draftBefore = await eventRowOf(draft.id);
    const draftBase = eventsPath(owner, draft.id);
    for (const [label, attempt] of [
      ['sửa nháp', () => h.http.patch(draftBase).set('cookie', owner.owner.cookie).send({ ...draftBody, name: 'Đổi tên' })],
      ['mở bán', () => h.http.post(`${draftBase}/publish`).set('cookie', owner.owner.cookie)],
      ['Hạng vé của nháp', () => h.http.post(`${draftBase}/ticket-types`).set('cookie', owner.owner.cookie).send({ name: 'Mới', price: 0, capacity: 5 })],
      ['hủy nháp', () => h.http.post(`${draftBase}/cancel`).set('cookie', owner.owner.cookie)],
      ['tạo Sự kiện', () => h.http.post(eventsPath(owner)).set('cookie', owner.owner.cookie).send(draftBody)],
    ] as const) {
      const res = await attempt();
      expect(res.status, `${label}: ${JSON.stringify(res.body)}`).toBe(409);
      expect(errorOf(res).code, label).toBe('ORGANIZATION_LOCKED');
    }
    expect(await eventRowOf(draft.id)).toEqual(draftBefore);
    const { rows } = await h.db.pool.query<{ n: number }>('SELECT count(*)::int AS n FROM events WHERE organization_id = $1', [owner.orgId]);
    expect(rows[0]!.n).toBe(4);
    const readiness = PublishReadiness.parse(
      (await h.http.get(`${draftBase}/publish-readiness`).set('cookie', owner.owner.cookie).expect(200)).body,
    );
    expect(readiness.conditions.find((c) => c.code === 'ORGANIZATION_NOT_LOCKED')).toEqual({
      code: 'ORGANIZATION_NOT_LOCKED',
      satisfied: false,
    });

    await moderateOk('organization', 'unlock', owner.orgId);
    await h.http.post(`${draftBase}/publish`).set('cookie', owner.owner.cookie).expect(200);
    await h.http.post(eventsPath(owner)).set('cookie', owner.owner.cookie).send(draftBody).expect(201);
  });

  it('thứ tự kiểm: Sự kiện bị khóa và BTC bị khóa → EVENT_LOCKED; mở khóa BTC không xóa khóa Sự kiện', async () => {
    const owner = await newOrg('CLB khóa hai trục');
    const sale = await saleEvent(owner);
    await moderateOk('event', 'lock', sale.event.id);
    await moderateOk('organization', 'lock', owner.orgId);
    const base = eventsPath(owner, sale.event.id);
    expectError(await h.http.post(`${base}/hide`).set('cookie', owner.owner.cookie), 409, 'EVENT_LOCKED');

    await moderateOk('organization', 'unlock', owner.orgId);
    expect((await lockColumnsOf('events', sale.event.id)).lock_reason).toBe(REASON);
    await expectAvailability(sale.event.slug, 'locked');
    expectError(await h.http.post(`${base}/hide`).set('cookie', owner.owner.cookie), 409, 'EVENT_LOCKED');
    const notices = await noticesOf(owner);
    expect(notices.map((n) => n.code)).toContain('EVENT_LOCKED');
    expect(notices.map((n) => n.code)).not.toContain('ORGANIZATION_LOCKED');
  });

  it('BTC bị khóa vẫn làm việc: danh sách và xuất Đơn, quét check-in, tra tay, mời và thu hồi CTV, danh sách hoàn tiền, hàng Cần xử lý', async () => {
    const owner = await newOrg('CLB vẫn làm việc');
    const sale = await saleEvent(owner);
    const free = await place(sale, 1);
    await moderateOk('organization', 'lock', owner.orgId);
    await expectBtcStillWorks(owner, sale, free);
    await h.http.get(`/v1/orgs/${owner.orgId}/review-items`).set('cookie', owner.owner.cookie).expect(200);
  });

  it('AC 2: BTC bị khóa, tiền về muộn cho Đơn expired → không bán lại, mục orphan event_locked; Đơn pending khác → paid và có Vé', async () => {
    const owner = await newOrg('CLB tiền về khi khóa');
    const sale = await saleEvent(owner);
    const pending = await place(sale, 0, 2);
    const expired = await place(sale, 0, 1);
    await ipn(fakeStatusIpnPayload(expired.code, expired.total, 'expired'), owner);
    expect((await orderState(h, expired.code)).status).toBe('expired');
    await moderateOk('organization', 'lock', owner.orgId);

    const expiredPayload = fakeIpnPayload(expired.code, expired.total);
    await ipn(expiredPayload, owner);
    expect(await orderState(h, expired.code)).toMatchObject({ status: 'review', tickets: 0 });
    expect(await reviewItemsOf(h, { orderId: expired.orderId })).toEqual([
      expect.objectContaining({ type: 'orphan', reason: 'event_locked', status: 'open' }),
    ]);

    await ipn(fakeIpnPayload(pending.code, pending.total), owner);
    expect(await orderState(h, pending.code)).toMatchObject({ status: 'paid', tickets: 2 });
    expect(await reviewItemsOf(h, { orderId: pending.orderId })).toEqual([]);
    expect(await inventory(h, sale.tiers[0]!.id)).toMatchObject({ sold: 2, held: 0 });
  });

  it('AC 3: Owner của BTC bị khóa gọi mọi route /v1/orgs/:orgId/*: không phản hồi nào có người báo cáo, nội dung báo cáo hay nhật ký khóa; lý do khóa chỉ ở notices', async () => {
    const owner = await newOrg('CLB kiểm lộ thông tin');
    const sale = await saleEvent(owner);
    const { reporter, description } = await report(sale.event.slug);
    // Nhật ký có một lần khóa/mở khóa cũ (lý do riêng), rồi khóa hiện tại.
    const OLD_LOCK = `Lý do khóa cũ ${randomUUID()}`;
    const OLD_UNLOCK = `Lý do mở khóa cũ ${randomUUID()}`;
    const CURRENT = `Lý do khóa hiện tại ${randomUUID()}`;
    await moderateOk('event', 'lock', sale.event.id, OLD_LOCK);
    await moderateOk('event', 'unlock', sale.event.id, OLD_UNLOCK);
    await moderateOk('organization', 'lock', owner.orgId, CURRENT);
    const { rows: reportRows } = await h.db.pool.query<{ id: string; reporter_ip_hmac: string }>(
      'SELECT id, reporter_ip_hmac FROM event_reports WHERE event_id = $1',
      [sale.event.id],
    );
    const { rows: logRows } = await h.db.pool.query<{ id: string }>(
      'SELECT id FROM moderation_log WHERE organization_id = $1',
      [owner.orgId],
    );
    const secrets = [
      description,
      reporter.email,
      reporter.userId,
      ...reportRows.flatMap((r) => [r.id, r.reporter_ip_hmac]),
      ...logRows.map((r) => r.id),
      OLD_LOCK,
      OLD_UNLOCK,
      admin.email,
      admin.userId,
    ];

    const routes = discoverRoutes(h.app).filter(
      (r) => ORG_ROUTE.test(r.path) && !(r.method === 'GET' && r.path.endsWith('/live')),
    );
    expect(routes.length).toBeGreaterThan(30);
    let currentReasonSeen = 0;
    for (const route of routes) {
      // GET đọc với Sự kiện thật; lệnh ghi dùng id ngẫu nhiên và body rỗng (như bộ cách ly) để không đổi Sự kiện.
      const read = route.method === 'GET';
      const path = route.path
        .replace(/:orgId\b/g, owner.orgId)
        .replace(/:eventId\b/g, read ? sale.event.id : randomUUID())
        .replace(/:[A-Za-z0-9_]+/g, () => randomUUID());
      const method = route.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
      const req = h.http[method](path).set('cookie', owner.owner.cookie);
      const res = await (method === 'get' || method === 'delete' ? req : req.send({}));
      const label = `${route.method} ${route.path}`;
      expect(res.status, label).toBeLessThan(500);
      for (const secret of secrets) expect(res.text, label).not.toContain(secret);
      if (res.text.includes(CURRENT)) {
        expect(label).toBe('GET /v1/orgs/:orgId/notices');
        currentReasonSeen += 1;
      }
    }
    expect(currentReasonSeen).toBe(1);
  });

  it('rollback: lỗi enqueue sau khi ghi khóa BTC → không còn cột khóa, nhật ký, audit, tín hiệu hay job', async () => {
    const owner = await newOrg('CLB rollback');
    const sale = await saleEvent(owner);
    const revalidatesBefore = (await revalidateJobsOf(sale.event.slug)).length;
    const signalsBefore = statusSignalsOf(owner.orgId).length;
    await expect(lockOrganization(db, failingBoss(), adminCtx(), owner.orgId, REASON)).rejects.toThrow('enqueue lỗi thử');
    expect(await lockColumnsOf('organizations', owner.orgId)).toEqual({ locked_at: null, locked_by: null, lock_reason: null });
    expect(await logRowsOf({ organizationId: owner.orgId, target: 'organization' })).toEqual([]);
    expect(await auditsOf('organization', owner.orgId, LOCK_AUDIT_ACTIONS)).toEqual([]);
    expect(await revalidateJobsOf(sale.event.slug)).toHaveLength(revalidatesBefore);
    await sleep(300);
    expect(statusSignalsOf(owner.orgId)).toHaveLength(signalsBefore);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Ràng buộc DB
// ---------------------------------------------------------------------------------------------------------------

describe('ràng buộc DB', () => {
  const pgCode = (err: unknown) => (err as { code?: string }).code;

  it('ba cột khóa của events và organizations cùng có hoặc cùng NULL (CHECK)', async () => {
    const sale = await saleEvent();
    for (const [table, id] of [['events', sale.event.id], ['organizations', org.orgId]] as const) {
      for (const set of [
        'locked_at = now()',
        `locked_at = now(), locked_by = '${admin.userId}'`,
        "lock_reason = 'thiếu cột'",
        `locked_by = '${admin.userId}', lock_reason = 'thiếu lúc khóa'`,
      ]) {
        await expect(h.db.pool.query(`UPDATE ${table} SET ${set} WHERE id = $1`, [id]), `${table}: ${set}`).rejects.toSatisfy(
          (err) => pgCode(err) === '23514',
        );
      }
    }
  });

  it('moderation_log chỉ thêm: tickee_app không UPDATE, DELETE được; target khớp event_id (CHECK)', async () => {
    const sale = await saleEvent();
    await moderateOk('event', 'lock', sale.event.id);
    await moderateOk('event', 'unlock', sale.event.id);
    const { rows } = await h.db.pool.query<{ id: string }>('SELECT id FROM moderation_log WHERE event_id = $1', [sale.event.id]);
    expect(rows).toHaveLength(2);
    for (const statement of [
      "UPDATE moderation_log SET reason = 'sửa' WHERE id = $1",
      'UPDATE moderation_log SET created_at = now() WHERE id = $1',
      'DELETE FROM moderation_log WHERE id = $1',
    ]) {
      await expect(h.db.pool.query(statement, [rows[0]!.id]), statement).rejects.toSatisfy((err) => pgCode(err) === '42501');
    }
    for (const [target, eventId] of [
      ['event', null],
      ['organization', sale.event.id],
    ] as const) {
      await expect(
        h.db.pool.query(
          `INSERT INTO moderation_log (organization_id, event_id, target, action, reason, actor_user_id)
           VALUES ($1, $2, $3, 'locked', 'Kiểm CHECK', $4)`,
          [org.orgId, eventId, target, admin.userId],
        ),
        target,
      ).rejects.toSatisfy((err) => pgCode(err) === '23514');
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Helper dùng chung
// ---------------------------------------------------------------------------------------------------------------

const adminCtx = (): PlatformAdminContext => ({ userId: admin.userId, stepUpAt: new Date() });

/** pg-boss ném lỗi ở lần enqueue revalidate trang công khai (bước cuối của flow, sau mọi lệnh ghi khác). */
function failingBoss(): PgBoss {
  return new Proxy(boss, {
    get(target, property, receiver) {
      if (property === 'send') {
        return async (name: string, ...rest: unknown[]) => {
          if (name === JobQueue.EVENT_REVALIDATE_PUBLIC_PAGE) throw new Error('enqueue lỗi thử');
          return (target.send as (...args: unknown[]) => Promise<unknown>).call(target, name, ...rest);
        };
      }
      const value: unknown = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    },
  });
}

/** Dòng `events` đầy đủ (so trước/sau lệnh bị chặn). */
async function eventRowOf(eventId: string): Promise<Record<string, unknown>> {
  const { rows } = await h.db.pool.query<Record<string, unknown>>('SELECT * FROM events WHERE id = $1', [eventId]);
  return rows[0]!;
}

async function tierAndFormOf(owner: Org, sale: SaleEvent) {
  const base = eventsPath(owner, sale.event.id);
  const tiers = await h.http.get(`${base}/ticket-types`).set('cookie', owner.owner.cookie).expect(200);
  const form = await h.http.get(`${base}/form`).set('cookie', owner.owner.cookie).expect(200);
  return { tiers: (tiers.body as unknown[]).length, questions: (form.body as { questions: unknown[] }).questions.length };
}

/** Mọi lệnh ghi của BTC lên một Sự kiện đã mở bán (Quyết định 2 của Story 7.4). */
function writeAttempts(owner: Org, sale: SaleEvent): [string, () => Promise<Response>][] {
  const base = eventsPath(owner, sale.event.id);
  const cookie = owner.owner.cookie;
  const tier = sale.tiers[0]!;
  const question = sale.questions[0];
  return [
    [
      'sửa thông tin',
      () =>
        h.http
          .patch(base)
          .set('cookie', cookie)
          .send({ name: 'Đổi tên', startsAt: sale.event.startsAt, endsAt: sale.event.endsAt, refundPolicy: 'Không hoàn.' }),
    ],
    ['thêm Hạng vé', () => h.http.post(`${base}/ticket-types`).set('cookie', cookie).send({ name: 'Mới', price: 0, capacity: 5 })],
    [
      'sửa Hạng vé',
      () => h.http.patch(`${base}/ticket-types/${tier.id}`).set('cookie', cookie).send({ name: 'Đổi', price: tier.price, capacity: 20 }),
    ],
    ['xóa Hạng vé', () => h.http.delete(`${base}/ticket-types/${tier.id}`).set('cookie', cookie)],
    ['thêm câu hỏi', () => h.http.post(`${base}/form/questions`).set('cookie', cookie).send({ label: 'Mới', kind: 'text', required: false })],
    ...(question
      ? ([
          [
            'sửa câu hỏi',
            () => h.http.patch(`${base}/form/questions/${question.id}`).set('cookie', cookie).send({ label: 'Đổi', kind: 'text', required: true }),
          ],
          ['xóa câu hỏi', () => h.http.delete(`${base}/form/questions/${question.id}`).set('cookie', cookie)],
          ['sắp xếp câu hỏi', () => h.http.put(`${base}/form/order`).set('cookie', cookie).send({ questionIds: [question.id] })],
        ] as [string, () => Promise<Response>][])
      : []),
    ['giới hạn Đơn', () => h.http.patch(`${base}/order-limit`).set('cookie', cookie).send({ maxTicketsPerOrder: 5 })],
    ['mở bán', () => h.http.post(`${base}/publish`).set('cookie', cookie)],
    ['Ẩn', () => h.http.post(`${base}/hide`).set('cookie', cookie)],
    ['Kết thúc', () => h.http.post(`${base}/end`).set('cookie', cookie)],
    ['Hủy', () => h.http.post(`${base}/cancel`).set('cookie', cookie)],
  ];
}

/**
 * BTC bị khóa (hay Sự kiện bị khóa) vẫn: xem và xuất Đơn, quét check-in, tra tay, mời và thu hồi CTV, xem danh sách hoàn
 * tiền (sau khi Sự kiện bị hủy trước đó thì không — ở đây kiểm route trả như khi chưa khóa: `409 EVENT_NOT_CANCELLED`).
 */
async function expectBtcStillWorks(owner: Org, sale: SaleEvent, free: Placed): Promise<void> {
  const base = eventsPath(owner, sale.event.id);
  const cookie = owner.owner.cookie;
  const orders = await h.http.get(`${base}/orders`).set('cookie', cookie).expect(200);
  expect(orders.text).toContain(free.code);
  const csv = await h.http.get(`${base}/orders/export`).set('cookie', cookie).expect(200);
  expect(csv.text).toContain(free.code);
  // Danh sách hoàn tiền chỉ cho Sự kiện đã hủy: cùng mã như khi chưa khóa.
  expectError(await h.http.get(`${base}/refunds`).set('cookie', cookie), 409, 'EVENT_NOT_CANCELLED');

  const scan = await h.http
    .post(`/v1/checkin/events/${sale.event.id}/scans`)
    .set('cookie', cookie)
    .send({ code: free.tickets[0]!.qr, scanId: randomUUID() });
  expect(scan.status, JSON.stringify(scan.body)).toBe(200);
  expect(scan.body).toMatchObject({ outcome: 'ok' });

  await h.db.pool.query('DELETE FROM checkin_lookup_attempts');
  const lookup = await h.http
    .post(`/v1/checkin/events/${sale.event.id}/lookups`)
    .set('cookie', cookie)
    .send({ query: '0912345678' });
  expect(lookup.status, JSON.stringify(lookup.body)).toBe(200);

  const invite = CreatedCheckerInvite.parse(
    (await h.http.post(`${base}/checker-invite`).set('cookie', cookie).expect(201)).body,
  );
  const checker = await signUp(h);
  await h.http.post('/v1/checkin/invites/accept').set('cookie', checker.cookie).send({ token: invite.token }).expect(200);
  const { rows } = await h.db.pool.query<{ id: string }>('SELECT id FROM checkers WHERE event_id = $1 AND user_id = $2', [
    sale.event.id,
    checker.userId,
  ]);
  await h.http.post(`${base}/checkers/${rows[0]!.id}/revoke`).set('cookie', cookie).expect(204);
}
