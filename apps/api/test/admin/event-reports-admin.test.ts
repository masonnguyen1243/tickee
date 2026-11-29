import { randomBytes, randomUUID } from 'node:crypto';
import {
  ADMIN_EVENT_REPORTS_API_PATH,
  adminEventLockApiPath,
  adminEventReportApiPath,
  adminEventReportCloseApiPath,
  adminOrganizationLockApiPath,
  adminOrganizationUnlockApiPath,
  ErrorResponse,
  EVENT_REPORT_REASONS,
  EventDetail,
  EventReportGroupDetail,
  EventReportGroupList,
  EventReportsCloseResult,
  eventReportApiPath,
  IDEMPOTENCY_KEY_HEADER,
  REPORTER_IP_LABEL_LENGTH,
  type EventReportGroup,
  type EventReportRequest,
} from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EventReportsService } from '../../src/modules/admin/event-reports.service.js';
import { listEventReportGroups } from '../../src/modules/admin/event-reports-admin.service.js';
import type { PlatformAdminReader } from '../../src/platform/access/index.js';
import { DATABASE, type Database } from '../../src/platform/db/index.js';
import { createHarness, signIn, signUp, type Harness } from '../identity/harness.js';
import { signUpPlatformAdmin } from './platform-admin.js';

/*
 * Story 7.4-a: mục Báo cáo của Quản trị Tingee (`GET /v1/admin/event-reports`, `GET /v1/admin/event-reports/:eventId`,
 * `POST /v1/admin/event-reports/:eventId/close`) trên Postgres thật. Dòng I/O Matrix "Danh sách", "Đóng báo cáo", quyền và
 * đối tượng của mục Báo cáo; nhãn nhóm IP thay cho người báo cáo; audit `platform_admin.read` mỗi request đọc,
 * `event_report.closed` mỗi báo cáo được đóng. DB dùng chung giữa các lần chạy (không truncate): test so trên Sự kiện của
 * chính nó; ca "chưa có báo cáo" chạy trong một transaction xóa hết báo cáo rồi rollback. Khóa/mở khóa ở
 * `moderation.test.ts`.
 */

type User = Awaited<ReturnType<typeof signUp>>;

let h: Harness;
let admin: Awaited<ReturnType<typeof signUpPlatformAdmin>>;
let owner: User;
let orgId: string;
let orgName: string;

const draft = {
  name: 'Đêm nhạc kiểm mục Báo cáo',
  startsAt: '2099-11-16T19:00:00+07:00',
  endsAt: '2099-11-16T22:00:00+07:00',
  refundPolicy: 'Không hoàn vé.',
};

beforeAll(async () => {
  h = await createHarness({ TRUST_PROXY_HOPS: 1 });
  admin = await signUpPlatformAdmin(h);
  owner = await signUp(h);
  orgName = `BTC bị báo cáo ${randomUUID().slice(0, 8)}`;
  orgId = (await h.http.post('/v1/orgs').set('cookie', owner.cookie).send({ name: orgName }).expect(201)).body.id as string;
});
afterAll(async () => {
  await h.close();
});

const randomIp = () => `2001:db8:${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}::7`;
const errorOf = (res: Response) => ErrorResponse.parse(res.body).error;

function expectError(res: Response, status: number, code: string) {
  expect(res.status, res.text).toBe(status);
  expect(errorOf(res).code).toBe(code);
}

/** Sự kiện mới của BTC `org` (mặc định `orgId`): nháp qua API, rồi `published` (hoặc giữ nháp) bằng SQL. */
async function newEvent(state: 'draft' | 'published' = 'published', org = orgId): Promise<EventDetail> {
  const event = EventDetail.parse(
    (await h.http.post(`/v1/orgs/${org}/events`).set('cookie', owner.cookie).send(draft).expect(201)).body,
  );
  if (state === 'published') await h.db.orm.execute(sql`UPDATE events SET status = 'published' WHERE id = ${event.id}`);
  return event;
}

/** Người mua mới (hoặc `reporter`) gửi báo cáo cho Sự kiện từ một IP ngẫu nhiên. */
async function report(
  event: Pick<EventDetail, 'slug'>,
  body: EventReportRequest = { reason: 'scam', description: `Báo cáo ${randomUUID()}` },
  options: { reporter?: User; ip?: string } = {},
): Promise<{ reporter: User; ip: string }> {
  const reporter = options.reporter ?? (await signUp(h));
  const ip = options.ip ?? randomIp();
  const res = await h.http
    .post(`/v1${eventReportApiPath(event.slug)}`)
    .set('x-forwarded-for', ip)
    .set('cookie', reporter.cookie)
    .set(IDEMPOTENCY_KEY_HEADER, randomUUID())
    .send(body);
  expect(res.status, res.text).toBe(201);
  return { reporter, ip };
}

async function list(query: Record<string, string> = {}, cookie = admin.cookie): Promise<EventReportGroup[]> {
  const res = await h.http.get(`/v1${ADMIN_EVENT_REPORTS_API_PATH}`).query(query).set('cookie', cookie);
  expect(res.status, res.text).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return EventReportGroupList.parse(res.body);
}

async function detail(eventId: string, cookie = admin.cookie): Promise<EventReportGroupDetail> {
  const res = await h.http.get(`/v1${adminEventReportApiPath(eventId)}`).set('cookie', cookie);
  expect(res.status, res.text).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return EventReportGroupDetail.parse(res.body);
}

function close(eventId: string, options: { cookie?: string; key?: string | null } = {}) {
  let req = h.http.post(`/v1${adminEventReportCloseApiPath(eventId)}`).set('cookie', options.cookie ?? admin.cookie);
  if (options.key !== null) req = req.set(IDEMPOTENCY_KEY_HEADER, options.key ?? randomUUID());
  return req.send();
}

const groupOf = (groups: EventReportGroup[], eventId: string) => groups.find((g) => g.event.id === eventId);

async function auditRows(action: string, where: { actor?: string; targetId?: string } = {}) {
  const { rows } = await h.db.pool.query<{
    actor_user_id: string | null;
    organization_id: string | null;
    target_type: string;
    target_id: string;
    changed_fields: string[];
  }>(
    `SELECT actor_user_id, organization_id, target_type, target_id, changed_fields FROM audit_events
      WHERE action = $1 AND ($2::uuid IS NULL OR actor_user_id = $2) AND ($3::text IS NULL OR target_id = $3)
      ORDER BY created_at, id`,
    [action, where.actor ?? null, where.targetId ?? null],
  );
  return rows;
}

const lockBody = (reason: string) => ({ reason });
const moderate = (path: string, reason: string) =>
  h.http
    .post(`/v1${path}`)
    .set('cookie', admin.cookie)
    .set(IDEMPOTENCY_KEY_HEADER, randomUUID())
    .send(lockBody(reason))
    .expect(200);

describe('quyền và đối tượng', () => {
  it('chưa đăng nhập → 401; tài khoản thường (kể cả Owner) → 403 FORBIDDEN_ROLE; chưa step-up → TOTP_REQUIRED; không audit, không đóng gì', async () => {
    const event = await newEvent();
    await report(event);
    const routes = [
      () => h.http.get(`/v1${ADMIN_EVENT_REPORTS_API_PATH}`),
      () => h.http.get(`/v1${adminEventReportApiPath(event.id)}`),
      () => h.http.post(`/v1${adminEventReportCloseApiPath(event.id)}`).set(IDEMPOTENCY_KEY_HEADER, randomUUID()),
    ];
    for (const route of routes) expectError(await route(), 401, 'UNAUTHENTICATED');
    for (const route of routes) expectError(await route().set('cookie', owner.cookie), 403, 'FORBIDDEN_ROLE');
    const fresh = await signIn(h, admin.email);
    for (const route of routes) expectError(await route().set('cookie', fresh), 403, 'TOTP_REQUIRED');
    expect(await auditRows('platform_admin.read', { actor: owner.userId })).toEqual([]);
    expect((await detail(event.id)).openCount).toBe(1);
  });

  it('chi tiết hay đóng: Sự kiện nháp, id lạ, sai dạng → 404 EVENT_NOT_FOUND', async () => {
    const draftEvent = await newEvent('draft');
    for (const id of [draftEvent.id, randomUUID(), 'khong-phai-uuid']) {
      expectError(await h.http.get(`/v1${adminEventReportApiPath(id)}`).set('cookie', admin.cookie), 404, 'EVENT_NOT_FOUND');
      expectError(await close(id), 404, 'EVENT_NOT_FOUND');
    }
  });

  it('bộ lọc sai → 400 VALIDATION_FAILED; đóng thiếu hay sai Idempotency-Key → 400, không đóng gì', async () => {
    const res = await h.http.get(`/v1${ADMIN_EVENT_REPORTS_API_PATH}`).query({ status: 'open' }).set('cookie', admin.cookie);
    expectError(res, 400, 'VALIDATION_FAILED');
    const event = await newEvent();
    await report(event);
    expectError(await close(event.id, { key: null }), 400, 'VALIDATION_FAILED');
    expectError(await close(event.id, { key: 'khong-phai-uuid' }), 400, 'VALIDATION_FAILED');
    expect((await detail(event.id)).openCount).toBe(1);
  });
});

describe('danh sách nhóm', () => {
  it('chưa có báo cáo nào → []', async () => {
    const db = h.app.get<Database>(DATABASE);
    class Rollback extends Error {}
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(sql`DELETE FROM event_reports`);
        for (const filter of ['pending', 'all'] as const) {
          expect(await listEventReportGroups(tx as PlatformAdminReader, filter)).toEqual([]);
        }
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });

  it('nhóm theo Sự kiện: tên, slug, BTC, số báo cáo, số open, lý do kèm số lượng (nhiều trước), báo cáo mới nhất, khóa, trạng thái; mới nhất trước', async () => {
    const older = await newEvent();
    const newer = await newEvent();
    await report(older, { reason: 'misleading', description: null });
    await report(newer, { reason: 'impersonation', description: null });
    await report(newer, { reason: 'scam', description: null });
    await report(newer, { reason: 'impersonation', description: null });

    const groups = await list();
    const ids = groups.map((g) => g.event.id);
    expect(ids.indexOf(newer.id)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(newer.id)).toBeLessThan(ids.indexOf(older.id));
    const group = groupOf(groups, newer.id)!;
    expect(group).toEqual({
      event: { id: newer.id, name: draft.name, slug: newer.slug, status: 'published', lock: null },
      organization: { id: orgId, name: orgName, lock: null },
      reportCount: 3,
      openCount: 3,
      reasons: [
        { reason: 'impersonation', count: 2 },
        { reason: 'scam', count: 1 },
      ],
      latestReportAt: expect.stringMatching(/Z$/),
      status: 'pending',
    });
    // Không có người báo cáo hay nội dung trong danh sách.
    expect(Object.keys(group).sort()).toEqual(
      ['event', 'latestReportAt', 'openCount', 'organization', 'reasons', 'reportCount', 'status'].sort(),
    );
    // Cùng số lượng thì theo thứ tự danh mục (`EVENT_REPORT_REASONS`), không theo thứ tự gửi.
    const tied = await newEvent();
    await report(tied, { reason: 'other', description: 'Lý do khác được gửi trước.' });
    await report(tied, { reason: 'impersonation', description: null });
    await report(tied, { reason: 'scam', description: null });
    const tiedReasons = groupOf(await list(), tied.id)!.reasons.map((r) => r.reason);
    expect(tiedReasons).toEqual(EVENT_REPORT_REASONS.filter((reason) => tiedReasons.includes(reason)));
    expect(tiedReasons).toEqual(['scam', 'impersonation', 'other']);
    // Sự kiện không có báo cáo không có nhóm.
    const quiet = await newEvent();
    expect(groupOf(await list({ status: 'all' }), quiet.id)).toBeUndefined();
  });

  it('khóa Sự kiện và BTC hiện ở nhóm và chi tiết (nhật ký của cả hai, mới trước); khóa không tự đóng báo cáo (vẫn Chờ xử lý)', async () => {
    // BTC riêng: nhật ký khóa BTC hiện ở chi tiết mọi nhóm của BTC đó.
    const locked = (await h.http.post('/v1/orgs').set('cookie', owner.cookie).send({ name: 'BTC bị khóa' }).expect(201)).body
      .id as string;
    const event = await newEvent('published', locked);
    await report(event);
    await moderate(adminEventLockApiPath(event.id), 'Khóa để kiểm danh sách');
    await moderate(adminOrganizationLockApiPath(locked), 'Khóa BTC để kiểm danh sách');
    const group = groupOf(await list(), event.id)!;
    expect(group).toMatchObject({
      status: 'pending',
      openCount: 1,
      event: { lock: { reason: 'Khóa để kiểm danh sách', lockedAt: expect.any(String) } },
      organization: { id: locked, lock: { reason: 'Khóa BTC để kiểm danh sách', lockedAt: expect.any(String) } },
    });
    await moderate(adminOrganizationUnlockApiPath(locked), 'Mở khóa sau khi kiểm');
    const after = await detail(event.id);
    expect(after.organization.lock).toBeNull();
    expect(after.event.lock).toMatchObject({ reason: 'Khóa để kiểm danh sách' });
    expect(after.log.map((l) => [l.target, l.action, l.reason, l.actorEmail])).toEqual([
      ['organization', 'unlocked', 'Mở khóa sau khi kiểm', admin.email],
      ['organization', 'locked', 'Khóa BTC để kiểm danh sách', admin.email],
      ['event', 'locked', 'Khóa để kiểm danh sách', admin.email],
    ]);
    // Nhật ký của BTC khác hay Sự kiện khác không lẫn vào.
    const other = await newEvent('published', locked);
    expect((await detail(other.id)).log.map((l) => l.target)).toEqual(['organization', 'organization']);
  });

  it('mỗi request đọc ghi đúng một dòng audit platform_admin.read (không thuộc BTC, không có PII)', async () => {
    const reader = await signUpPlatformAdmin(h);
    const event = await newEvent();
    await report(event);
    await list({}, reader.cookie);
    await list({ status: 'all' }, reader.cookie);
    await detail(event.id, reader.cookie);
    // "Đánh dấu đã xử lý" đọc Sự kiện của một BTC: cũng một dòng, kể cả khi không còn báo cáo nào để đóng.
    await close(event.id, { cookie: reader.cookie }).expect(200);
    await close(event.id, { cookie: reader.cookie }).expect(200);
    const group = { actor_user_id: reader.userId, organization_id: null, target_type: 'event_report_group', target_id: event.id, changed_fields: [] };
    expect(await auditRows('platform_admin.read', { actor: reader.userId })).toEqual([
      { actor_user_id: reader.userId, organization_id: null, target_type: 'event_report_groups', target_id: 'pending', changed_fields: [] },
      { actor_user_id: reader.userId, organization_id: null, target_type: 'event_report_groups', target_id: 'all', changed_fields: [] },
      group,
      group,
      group,
    ]);
  });
});

describe('chi tiết nhóm', () => {
  it('báo cáo mới trước: lý do, mô tả, lúc gửi, trạng thái, nhãn nhóm IP ngắn; không email, tên, id người báo cáo hay IP', async () => {
    const event = await newEvent();
    const sharedIp = randomIp();
    const first = await report(event, { reason: 'scam', description: 'Thu tiền rồi không liên lạc được.' }, { ip: sharedIp });
    const second = await report(event, { reason: 'other', description: 'Ảnh Sự kiện lấy của nơi khác hoàn toàn.' }, { ip: sharedIp });
    const third = await report(event, { reason: 'prohibited', description: null });

    const res = await h.http.get(`/v1${adminEventReportApiPath(event.id)}`).set('cookie', admin.cookie).expect(200);
    const group = EventReportGroupDetail.parse(res.body);
    const label = h.app.get(EventReportsService).ipHmac(sharedIp).slice(0, REPORTER_IP_LABEL_LENGTH);
    expect(group).toEqual({
      event: { id: event.id, name: draft.name, slug: event.slug, status: 'published', lock: null },
      organization: { id: orgId, name: orgName, lock: null },
      status: 'pending',
      openCount: 3,
      reports: [
        {
          id: expect.any(String),
          reason: 'prohibited',
          description: null,
          createdAt: expect.stringMatching(/Z$/),
          status: 'open',
          closedAt: null,
          reporterIpLabel: h.app.get(EventReportsService).ipHmac(third.ip).slice(0, REPORTER_IP_LABEL_LENGTH),
        },
        {
          id: expect.any(String),
          reason: 'other',
          description: 'Ảnh Sự kiện lấy của nơi khác hoàn toàn.',
          createdAt: expect.stringMatching(/Z$/),
          status: 'open',
          closedAt: null,
          reporterIpLabel: label,
        },
        {
          id: expect.any(String),
          reason: 'scam',
          description: 'Thu tiền rồi không liên lạc được.',
          createdAt: expect.stringMatching(/Z$/),
          status: 'open',
          closedAt: null,
          reporterIpLabel: label,
        },
      ],
      log: [],
    });
    for (const secret of [first, second, third].flatMap((r) => [r.reporter.email, r.reporter.userId, r.ip])) {
      expect(res.text).not.toContain(secret);
    }
    expect(res.text).not.toContain(h.app.get(EventReportsService).ipHmac(sharedIp));
  });

  it('Sự kiện chưa có báo cáo vẫn có chi tiết (rỗng, Đã xử lý)', async () => {
    const event = await newEvent();
    expect(await detail(event.id)).toMatchObject({ status: 'resolved', openCount: 0, reports: [], log: [] });
  });
});

describe('Đánh dấu đã xử lý', () => {
  it('đóng mọi báo cáo open (người đóng, lúc đóng), audit mỗi báo cáo; nhóm sang Đã xử lý; gửi lại → 200 hiện tại, không ghi thêm', async () => {
    const event = await newEvent();
    const { reporter } = await report(event);
    await report(event, { reason: 'misleading', description: null });

    const res = await close(event.id);
    expect(res.status, res.text).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(EventReportsCloseResult.parse(res.body)).toEqual({ eventId: event.id, status: 'resolved', closedCount: 2 });

    const { rows } = await h.db.pool.query<{ id: string; status: string; closed_at: Date | null; closed_by: string | null }>(
      'SELECT id, status, closed_at, closed_by FROM event_reports WHERE event_id = $1 ORDER BY created_at, id',
      [event.id],
    );
    expect(rows).toEqual([
      { id: expect.any(String), status: 'closed', closed_at: expect.any(Date), closed_by: admin.userId },
      { id: expect.any(String), status: 'closed', closed_at: expect.any(Date), closed_by: admin.userId },
    ]);
    for (const row of rows) {
      expect(await auditRows('event_report.closed', { targetId: row.id })).toEqual([
        {
          actor_user_id: admin.userId,
          organization_id: orgId,
          target_type: 'event_report',
          target_id: row.id,
          changed_fields: ['status', 'closed_at', 'closed_by'],
        },
      ]);
    }
    const closed = await detail(event.id);
    expect(closed).toMatchObject({ status: 'resolved', openCount: 0 });
    expect(closed.reports.every((r) => r.status === 'closed' && r.closedAt !== null)).toBe(true);
    expect(groupOf(await list(), event.id)).toBeUndefined();
    expect(groupOf(await list({ status: 'all' }), event.id)).toMatchObject({ status: 'resolved', openCount: 0, reportCount: 2 });

    // Gửi lại: 200 trạng thái hiện tại, không ghi gì.
    expect(EventReportsCloseResult.parse((await close(event.id).expect(200)).body)).toEqual({
      eventId: event.id,
      status: 'resolved',
      closedCount: 0,
    });
    for (const row of rows) expect(await auditRows('event_report.closed', { targetId: row.id })).toHaveLength(1);

    // Người cũ báo cáo lại được; báo cáo mới mở lại nhóm.
    await report(event, { reason: 'scam', description: null }, { reporter });
    expect(groupOf(await list(), event.id)).toMatchObject({ status: 'pending', openCount: 1, reportCount: 3 });
  });

  it('hai Quản trị Tingee bấm cùng lúc → đều 200, mỗi báo cáo đóng đúng một lần (một dòng audit)', async () => {
    const second = await signUpPlatformAdmin(h);
    const event = await newEvent();
    await report(event);
    const results = await Promise.all([close(event.id), close(event.id, { cookie: second.cookie }), close(event.id)]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(results.map((r) => EventReportsCloseResult.parse(r.body).closedCount).reduce((a, b) => a + b, 0)).toBe(1);
    const [row] = (await h.db.pool.query<{ id: string }>('SELECT id FROM event_reports WHERE event_id = $1', [event.id])).rows;
    expect(await auditRows('event_report.closed', { targetId: row!.id })).toHaveLength(1);
  });
});
