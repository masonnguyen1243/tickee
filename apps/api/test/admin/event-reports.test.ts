import { randomBytes, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DiscoveryModule } from '@nestjs/core';
import {
  ErrorResponse,
  EVENT_REPORT_DESCRIPTION_MAX,
  EVENT_REPORT_RATE_LIMITS,
  EventReportRateLimitedDetails,
  EventReportResult,
  eventReportApiPath,
  IDEMPOTENCY_KEY_HEADER,
  type EventReportRequest,
} from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EVENT_REPORT_CREATED,
  EVENT_REPORT_LIMITED,
  EventReportsService,
} from '../../src/modules/admin/event-reports.service.js';
import { createHarness, signIn, signUp, newEmail, type Harness } from '../identity/harness.js';
import { discoverRoutes, ORG_ROUTE } from '../organizer/routes.js';
import { uniquePhone } from '../helpers.js';
import { createOrg } from '../organizer/org-fixtures.js';

/*
 * Story 7.3: Người mua báo cáo Sự kiện (`POST /v1/events/:slug/reports`). Mỗi dòng của I/O Matrix trên Postgres thật:
 * gửi lần đầu, đã có báo cáo mở, gửi song song, Sự kiện không bán, không có Sự kiện, chưa đăng nhập, body sai, thiếu khóa,
 * vượt giới hạn theo tài khoản và theo IP. BTC không thấy gì (mọi route `/v1/orgs/:orgId/*` của Owner), log không có mô
 * tả, IP hay email.
 *
 * DB dùng chung giữa các lần chạy (không truncate) và giới hạn theo IP đếm trên chính `event_reports`: harness tin một hop
 * proxy (`TRUST_PROXY_HOPS: 1`) và mỗi request mang một IP ngẫu nhiên (`X-Forwarded-For`, dải tài liệu `2001:db8::/32`),
 * nên lần chạy trước không làm lần chạy sau chạm trần theo IP. Mỗi test dùng tài khoản và Sự kiện mới.
 */

const { windowSeconds: WINDOW, perUser: PER_USER, perIp: PER_IP } = EVENT_REPORT_RATE_LIMITS;

type User = Awaited<ReturnType<typeof signUp>>;

let h: Harness;
let owner: User;
let orgId: string;

const draft = {
  name: 'Đêm nhạc kiểm báo cáo',
  startsAt: '2099-11-16T19:00:00+07:00',
  endsAt: '2099-11-16T22:00:00+07:00',
  refundPolicy: 'Không hoàn vé.',
};

beforeAll(async () => {
  h = await createHarness({ TRUST_PROXY_HOPS: 1 }, { imports: [DiscoveryModule] });
  owner = await signUp(h);
  orgId = (await createOrg(h, owner, { name: 'BTC bị báo cáo' }))
    .id as string;
});
afterAll(async () => {
  await h.close();
});

const randomIp = () => `2001:db8:${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}::7`;

interface TestEvent {
  id: string;
  slug: string;
}

type EventState = 'draft' | 'published' | 'hidden' | 'cancelled' | 'locked' | 'ended';

/** Sự kiện mới của `orgId` ở trạng thái cho trước (nháp tạo qua API, trạng thái khác đặt bằng SQL). */
async function newEvent(state: EventState = 'published'): Promise<TestEvent> {
  const res = await h.http.post(`/v1/orgs/${orgId}/events`).set('cookie', owner.cookie).send(draft).expect(201);
  const event = { id: res.body.id as string, slug: res.body.slug as string };
  if (state === 'draft') return event;
  const status = state === 'hidden' || state === 'cancelled' ? state : 'published';
  await h.db.orm.execute(sql`UPDATE events SET status = ${status}, cancelled_at = CASE WHEN ${status} = 'cancelled' THEN now() END WHERE id = ${event.id}`);
  if (state === 'locked') {
    await h.db.orm.execute(
      sql`UPDATE events SET locked_at = now(), locked_by = ${randomUUID()}, lock_reason = 'Kiểm báo cáo' WHERE id = ${event.id}`,
    );
  }
  if (state === 'ended') {
    await h.db.orm.execute(sql`
      UPDATE events SET starts_at = now() - interval '3 hours', ends_at = now() - interval '1 hour',
        effective_end_at = now() - interval '1 hour'
      WHERE id = ${event.id}`);
  }
  return event;
}

const BODY: EventReportRequest = { reason: 'scam', description: 'Thu tiền rồi không liên lạc được.' };

function report(
  user: Pick<User, 'cookie'> | null,
  slug: string,
  body: unknown = BODY,
  options: { key?: string | null; ip?: string } = {},
) {
  let req = h.http.post(`/v1${eventReportApiPath(slug)}`).set('x-forwarded-for', options.ip ?? randomIp());
  if (user) req = req.set('cookie', user.cookie);
  if (options.key !== null) req = req.set(IDEMPOTENCY_KEY_HEADER, options.key ?? randomUUID());
  return req.send(body as object);
}

const errorOf = (res: Response) => ErrorResponse.parse(res.body).error;

function expectError(res: Response, status: number, code: string) {
  expect(res.status, res.text).toBe(status);
  expect(errorOf(res).code).toBe(code);
}

function expectResult(res: Response, status: 200 | 201, result: EventReportResult['result']) {
  expect(res.status, res.text).toBe(status);
  expect(EventReportResult.parse(res.body)).toEqual({ result });
  // Chỉ kết quả của chính người gửi: không id, không nội dung.
  expect(Object.keys(res.body)).toEqual(['result']);
  expect(res.headers['cache-control']).toBe('no-store');
}

interface ReportRow {
  id: string;
  event_id: string;
  organization_id: string;
  reporter_user_id: string;
  reporter_ip_hmac: string;
  reason: string;
  description: string | null;
  status: string;
}

async function reportsOf(filter: { eventId?: string; userId?: string }): Promise<ReportRow[]> {
  const { rows } = await h.db.pool.query<ReportRow>(
    `SELECT id, event_id, organization_id, reporter_user_id, reporter_ip_hmac, reason, description, status
       FROM event_reports
      WHERE ($1::uuid IS NULL OR event_id = $1) AND ($2::uuid IS NULL OR reporter_user_id = $2)
      ORDER BY created_at, id`,
    [filter.eventId ?? null, filter.userId ?? null],
  );
  return rows;
}

/** Chèn `n` báo cáo `closed` (không đụng unique báo cáo mở) cách đây `ageSeconds` giây, để làm đầy cửa sổ đếm. */
async function seed(
  event: TestEvent,
  n: number,
  who: { userId?: string; ipHmac?: string },
  ageSeconds = 600,
): Promise<void> {
  await h.db.orm.execute(sql`
    INSERT INTO event_reports
      (event_id, organization_id, reporter_user_id, reporter_ip_hmac, reason, status, created_at, closed_at, closed_by)
    SELECT ${event.id}::uuid, ${orgId}::uuid, coalesce(${who.userId ?? null}::uuid, uuidv7()),
      coalesce(${who.ipHmac ?? null}::text, 'hat-giong'), 'other', 'closed', now() - make_interval(secs => ${ageSeconds}),
      now(), uuidv7()
    FROM generate_series(1, ${n}::int)`);
}

const linesOf = (res: Response) => h.logs.lines.filter((l) => l.requestId === res.headers['x-request-id']);

describe('gửi lần đầu', () => {
  it('201 created; một dòng open đúng Sự kiện, BTC, người gửi, lý do, mô tả đã trim; HMAC IP (không IP thô); không header Retry-After', async () => {
    const reporter = await signUp(h);
    const event = await newEvent();
    const ip = randomIp();

    const res = await report(reporter, event.slug, { reason: 'misleading', description: '  Giờ ghi sai.  ' }, { ip });
    expectResult(res, 201, 'created');
    expect(res.headers['retry-after']).toBeUndefined();

    const rows = await reportsOf({ eventId: event.id });
    expect(rows).toEqual([
      {
        id: expect.any(String),
        event_id: event.id,
        organization_id: orgId,
        reporter_user_id: reporter.userId,
        reporter_ip_hmac: h.app.get(EventReportsService).ipHmac(ip),
        reason: 'misleading',
        description: 'Giờ ghi sai.',
        status: 'open',
      },
    ]);
    expect(rows[0]!.reporter_ip_hmac).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.reporter_ip_hmac).not.toContain(ip);
  });

  it('mô tả tùy chọn: thiếu, null hay toàn khoảng trắng → lưu null', async () => {
    const event = await newEvent();
    for (const body of [{ reason: 'scam' }, { reason: 'impersonation', description: null }, { reason: 'prohibited', description: '   ' }]) {
      const reporter = await signUp(h);
      expectResult(await report(reporter, event.slug, body), 201, 'created');
      expect((await reportsOf({ eventId: event.id, userId: reporter.userId }))[0]).toMatchObject({
        reason: body.reason,
        description: null,
      });
    }
  });

  it('log: một dòng info marker chỉ có id; không mô tả, IP hay email trong mọi dòng log của request', async () => {
    const reporter = await signUp(h);
    const event = await newEvent();
    const ip = randomIp();
    const description = `Mô tả riêng tư ${randomUUID()} gọi 0912345678`;

    const res = await report(reporter, event.slug, { reason: 'other', description }, { ip });
    expectResult(res, 201, 'created');
    const [row] = await reportsOf({ eventId: event.id });
    const lines = linesOf(res);
    const created = lines.filter((l) => l.marker === EVENT_REPORT_CREATED);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ level: 30, reportId: row!.id, eventId: event.id, organizationId: orgId });
    const text = JSON.stringify(lines);
    expect(text).not.toContain(description);
    expect(text).not.toContain('0912345678');
    expect(text).not.toContain(ip);
    expect(text).not.toContain(reporter.email);
    expect(text).not.toContain(row!.reporter_ip_hmac);
  });

  it('Owner của chính BTC tổ chức Sự kiện cũng báo cáo được', async () => {
    const event = await newEvent();
    expectResult(await report(owner, event.slug), 201, 'created');
    expect(await reportsOf({ eventId: event.id, userId: owner.userId })).toHaveLength(1);
  });
});

describe('đã có báo cáo mở', () => {
  it('200 already_open; không thêm dòng, không đổi dòng cũ; không tính vào giới hạn', async () => {
    const reporter = await signUp(h);
    const event = await newEvent();
    expectResult(await report(reporter, event.slug), 201, 'created');
    const before = await reportsOf({ userId: reporter.userId });

    // Đã có 4 báo cáo khác trong cửa sổ: tổng 5 = đúng trần; các lần "đã có báo cáo mở" không đếm.
    await seed(event, PER_USER - 1, { userId: reporter.userId });
    for (let i = 0; i < 3; i++) {
      expectResult(
        await report(reporter, event.slug, { reason: 'other', description: 'Nội dung khác hẳn lần trước.' }),
        200,
        'already_open',
      );
    }
    const after = await reportsOf({ eventId: event.id, userId: reporter.userId });
    expect(after.filter((r) => r.status === 'open')).toEqual(before);
    expect(after).toHaveLength(PER_USER);
    // Báo cáo đã đóng (Story 7.4) thì gửi lại tạo báo cáo mới: lần này mới chạm giới hạn theo tài khoản.
    await h.db.pool.query(`UPDATE event_reports SET status = 'closed', closed_at = now(), closed_by = $2 WHERE id = $1`, [
      before[0]!.id,
      randomUUID(),
    ]);
    expectError(await report(reporter, event.slug), 429, 'EVENT_REPORT_RATE_LIMITED');
  });

  it('gửi lại cùng Idempotency-Key sau khi dòng đã tạo (mất phản hồi) → 200 already_open', async () => {
    const reporter = await signUp(h);
    const event = await newEvent();
    const key = randomUUID();
    expectResult(await report(reporter, event.slug, BODY, { key }), 201, 'created');
    expectResult(await report(reporter, event.slug, BODY, { key }), 200, 'already_open');
    expect(await reportsOf({ eventId: event.id })).toHaveLength(1);
  });

  it('báo cáo mở ở Sự kiện khác không chặn; người khác ở cùng Sự kiện không bị chặn', async () => {
    const reporter = await signUp(h);
    const other = await signUp(h);
    const [a, b] = [await newEvent(), await newEvent()];
    expectResult(await report(reporter, a.slug), 201, 'created');
    expectResult(await report(reporter, b.slug), 201, 'created');
    expectResult(await report(other, a.slug), 201, 'created');
    expect(await reportsOf({ eventId: a.id })).toHaveLength(2);
  });
});

describe('gửi song song', () => {
  it('hai request cùng người, cùng Sự kiện, chưa có báo cáo mở → đúng một dòng; một 201 created, một 200 already_open', async () => {
    const reporter = await signUp(h);
    const event = await newEvent();
    const results = await Promise.all([0, 1].map(() => report(reporter, event.slug)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(results.map((r) => EventReportResult.parse(r.body).result).sort()).toEqual(['already_open', 'created']);
    expect(await reportsOf({ eventId: event.id })).toHaveLength(1);
  });

  it('INSERT đua với báo cáo mở của giao dịch khác (chưa commit lúc tra, commit khi đang chờ unique) → lỗi unique thành 200 already_open; đúng một dòng open', async () => {
    const reporter = await signUp(h);
    const event = await newEvent();
    const client = await h.db.pool.connect();
    let committed = false;
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO event_reports (event_id, organization_id, reporter_user_id, reporter_ip_hmac, reason)
         VALUES ($1, $2, $3, 'giao-dich-khac', 'scam')`,
        [event.id, orgId, reporter.userId],
      );
      // Request tra báo cáo mở không thấy dòng chưa commit, rồi INSERT chờ unique index của giao dịch trên.
      const pending = report(reporter, event.slug).then((res) => res);
      await expect
        .poll(
          async () => {
            const { rows } = await h.db.pool.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM pg_stat_activity
                WHERE wait_event_type = 'Lock' AND query ILIKE 'insert into "event_reports"%'`,
            );
            return rows[0]!.n;
          },
          { timeout: 10_000, interval: 50 },
        )
        .toBe(1);
      await client.query('COMMIT');
      committed = true;
      expectResult(await pending, 200, 'already_open');
    } finally {
      if (!committed) await client.query('ROLLBACK');
      client.release();
    }
    const rows = await reportsOf({ eventId: event.id });
    expect(rows).toEqual([expect.objectContaining({ status: 'open', reporter_ip_hmac: 'giao-dich-khac' })]);
  });

  it('nhiều request song song cùng người ở các Sự kiện khác nhau không vượt trần theo tài khoản', async () => {
    const reporter = await signUp(h);
    const events = await Promise.all(Array.from({ length: PER_USER + 2 }, () => newEvent()));
    const results = await Promise.all(events.map((e) => report(reporter, e.slug)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(PER_USER);
    expect(results.filter((r) => r.status === 429)).toHaveLength(2);
    expect(await reportsOf({ userId: reporter.userId })).toHaveLength(PER_USER);
  });
});

describe('Sự kiện mà trang công khai vẫn hiện', () => {
  it.each(['hidden', 'cancelled', 'locked', 'ended'] as const)('%s → 201 created', async (state) => {
    const reporter = await signUp(h);
    const event = await newEvent(state);
    expectResult(await report(reporter, event.slug), 201, 'created');
    expect(await reportsOf({ eventId: event.id })).toHaveLength(1);
  });
});

describe('không có Sự kiện', () => {
  it('nháp, slug lạ, slug sai dạng → 404 EVENT_NOT_FOUND, không ghi gì', async () => {
    const reporter = await signUp(h);
    const event = await newEvent('draft');
    for (const slug of [event.slug, `khong-co-${randomBytes(3).toString('hex')}`, 'SAI DẠNG!']) {
      expectError(await report(reporter, slug), 404, 'EVENT_NOT_FOUND');
    }
    expect(await reportsOf({ userId: reporter.userId })).toEqual([]);
  });
});

describe('chưa đăng nhập, chưa đồng ý', () => {
  it('không phiên → 401 UNAUTHENTICATED; chưa đồng ý NĐ 13 → 403 CONSENT_REQUIRED; không ghi gì', async () => {
    const event = await newEvent();
    expectError(await report(null, event.slug), 401, 'UNAUTHENTICATED');
    const cookie = await signIn(h, newEmail());
    expectError(await report({ cookie }, event.slug), 403, 'CONSENT_REQUIRED');
    expect(await reportsOf({ eventId: event.id })).toEqual([]);
  });
});

describe('body sai', () => {
  const issuesOf = (res: Response) => (errorOf(res).details as { issues: { path: string }[] }).issues.map((i) => i.path);

  it.each([
    ['lý do ngoài danh mục', { reason: 'spam' }, 'reason'],
    ['thiếu lý do', { description: 'Không chọn lý do nào cả.' }, 'reason'],
    ['mô tả quá 1.000 ký tự', { reason: 'scam', description: 'a'.repeat(EVENT_REPORT_DESCRIPTION_MAX + 1) }, 'description'],
    ['"Lý do khác" không mô tả', { reason: 'other' }, 'description'],
    ['"Lý do khác" mô tả < 10 ký tự sau trim', { reason: 'other', description: '   ngắn quá   ' }, 'description'],
  ])('%s → 400 VALIDATION_FAILED, không ghi gì', async (_label, body, path) => {
    const reporter = await signUp(h);
    const event = await newEvent();
    const res = await report(reporter, event.slug, body);
    expectError(res, 400, 'VALIDATION_FAILED');
    expect(issuesOf(res)).toContain(path);
    expect(res.text).not.toContain('ngắn quá');
    expect(await reportsOf({ userId: reporter.userId })).toEqual([]);
  });

  it('mô tả đúng 1.000 ký tự sau trim, "Lý do khác" đúng 10 ký tự → 201', async () => {
    const event = await newEvent();
    const long = await signUp(h);
    expectResult(
      await report(long, event.slug, { reason: 'scam', description: ` ${'a'.repeat(EVENT_REPORT_DESCRIPTION_MAX)} ` }),
      201,
      'created',
    );
    const other = await signUp(h);
    expectResult(await report(other, event.slug, { reason: 'other', description: '0123456789' }), 201, 'created');
  });

  it('body kiểm trước Sự kiện: body sai trên slug lạ → 400', async () => {
    const reporter = await signUp(h);
    expectError(await report(reporter, 'khong-co-su-kien-nay', { reason: 'spam' }), 400, 'VALIDATION_FAILED');
  });
});

describe('thiếu khóa', () => {
  it('không có hoặc sai Idempotency-Key → 400 VALIDATION_FAILED issue headers.idempotency-key, kiểm trước body và Sự kiện', async () => {
    const reporter = await signUp(h);
    for (const [key, code] of [
      [null, 'invalid_type'],
      ['khong-phai-uuid', 'invalid_format'],
    ] as const) {
      const res = await report(reporter, 'khong-co-su-kien-nay', { reason: 'spam' }, { key });
      expectError(res, 400, 'VALIDATION_FAILED');
      expect(errorOf(res).details).toEqual({ issues: [{ path: `headers.${IDEMPOTENCY_KEY_HEADER}`, code }] });
    }
    expect(await reportsOf({ userId: reporter.userId })).toEqual([]);
  });
});

describe('vượt giới hạn', () => {
  function expectLimited(res: Response): number {
    expectError(res, 429, 'EVENT_REPORT_RATE_LIMITED');
    // Câu trung tính: giới hạn theo IP chặn cả tài khoản chưa gửi báo cáo nào.
    expect(errorOf(res).message).toBe('Có quá nhiều báo cáo được gửi gần đây. Vui lòng thử lại sau.');
    expect(res.headers['retry-after']).toBeUndefined();
    return EventReportRateLimitedDetails.parse(errorOf(res).details).retryAfterSeconds;
  }

  it(`quá ${PER_USER} báo cáo/giờ theo tài khoản → 429 kèm retryAfterSeconds theo lần cũ nhất trong cửa sổ, không ghi; log warn marker chỉ có id`, async () => {
    const reporter = await signUp(h);
    const filler = await newEvent();
    // 5 lần cách đây 10 phút: được gửi lại sau ~50 phút.
    await seed(filler, PER_USER, { userId: reporter.userId }, 600);
    const event = await newEvent();

    const res = await report(reporter, event.slug);
    const retryAfter = expectLimited(res);
    expect(retryAfter).toBeLessThanOrEqual(WINDOW - 600);
    expect(retryAfter).toBeGreaterThan(WINDOW - 600 - 60);
    expect(await reportsOf({ eventId: event.id })).toEqual([]);
    const limited = linesOf(res).filter((l) => l.marker === EVENT_REPORT_LIMITED);
    expect(limited).toEqual([
      expect.objectContaining({ level: 40, userId: reporter.userId, eventId: event.id, retryAfterSeconds: retryAfter }),
    ]);
    expect(JSON.stringify(linesOf(res))).not.toContain(BODY.description!);

    // Người khác cùng Sự kiện vẫn gửi được.
    expectResult(await report(await signUp(h), event.slug), 201, 'created');
  });

  it(`còn một lượt (${PER_USER - 1} lần trong cửa sổ) → vẫn tạo; lần kế tiếp → 429; lần cũ hơn cửa sổ không tính`, async () => {
    const reporter = await signUp(h);
    const filler = await newEvent();
    await seed(filler, PER_USER - 1, { userId: reporter.userId });
    await seed(filler, PER_USER, { userId: reporter.userId }, WINDOW + 1);
    expectResult(await report(reporter, (await newEvent()).slug), 201, 'created');
    expectLimited(await report(reporter, (await newEvent()).slug));
  });

  it(`quá ${PER_IP} báo cáo/giờ theo IP (X-Forwarded-For, TRUST_PROXY_HOPS=1) → 429 cho cả tài khoản mới; IP khác vẫn gửi được`, async () => {
    const ip = randomIp();
    const ipHmac = h.app.get(EventReportsService).ipHmac(ip);
    const filler = await newEvent();
    // Một lần thật + 18 dòng của nhiều tài khoản = 19 < 20: lần thứ 20 (tài khoản khác) vẫn qua.
    expectResult(await report(await signUp(h), (await newEvent()).slug, BODY, { ip }), 201, 'created');
    await seed(filler, PER_IP - 2, { ipHmac });
    expectResult(await report(await signUp(h), (await newEvent()).slug, BODY, { ip }), 201, 'created');

    const event = await newEvent();
    const fresh = await signUp(h);
    const retryAfter = expectLimited(await report(fresh, event.slug, BODY, { ip }));
    expect(retryAfter).toBeLessThanOrEqual(WINDOW);
    expect(await reportsOf({ eventId: event.id })).toEqual([]);
    expectResult(await report(fresh, event.slug, BODY, { ip: randomIp() }), 201, 'created');
  });
});

describe('quyền DB', () => {
  it('tickee_app chỉ UPDATE được status, closed_at, closed_by (Story 7.4): cột khác → 42501; đóng phải kèm người đóng và lúc đóng (CHECK)', async () => {
    const reporter = await signUp(h);
    const event = await newEvent();
    expectResult(await report(reporter, event.slug), 201, 'created');
    const [row] = await reportsOf({ eventId: event.id });
    for (const [column, value] of [
      ['description', 'sửa nội dung'],
      ['reason', 'other'],
      ['reporter_user_id', randomUUID()],
      ['reporter_ip_hmac', 'khac'],
      ['event_id', event.id],
      ['organization_id', orgId],
      ['created_at', new Date(0)],
      ['id', randomUUID()],
    ] as const) {
      await expect(
        h.db.pool.query(`UPDATE event_reports SET ${column} = $2 WHERE id = $1`, [row!.id, value]),
        column,
      ).rejects.toMatchObject({ code: '42501' });
    }
    // CHECK `event_reports_closed_check`: `closed` thiếu người đóng/lúc đóng, hay `open` có người đóng → 23514.
    await expect(
      h.db.pool.query(`UPDATE event_reports SET status = 'closed' WHERE id = $1`, [row!.id]),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      h.db.pool.query(`UPDATE event_reports SET closed_at = now(), closed_by = $2 WHERE id = $1`, [row!.id, randomUUID()]),
    ).rejects.toMatchObject({ code: '23514' });
    await h.db.pool.query(`UPDATE event_reports SET status = 'closed', closed_at = now(), closed_by = $2 WHERE id = $1`, [
      row!.id,
      randomUUID(),
    ]);
    expect((await reportsOf({ eventId: event.id }))[0]!.status).toBe('closed');
  });
});

describe('BTC không thấy người báo cáo', () => {
  it('Owner của BTC tổ chức Sự kiện gọi mọi route /v1/orgs/:orgId/* (Sự kiện thật): không phản hồi nào chứa người báo cáo hay nội dung báo cáo', async () => {
    const reporter = await signUp(h);
    const event = await newEvent();
    const description = `Báo cáo bí mật ${randomUUID()}`;
    expectResult(await report(reporter, event.slug, { reason: 'other', description }), 201, 'created');
    const [row] = await reportsOf({ eventId: event.id });

    const routes = discoverRoutes(h.app).filter(
      (r) => ORG_ROUTE.test(r.path) && !(r.method === 'GET' && r.path.endsWith('/live')),
    );
    expect(routes.length).toBeGreaterThan(30);
    const secrets = [description, reporter.email, reporter.userId, row!.id, row!.reporter_ip_hmac];
    for (const route of routes) {
      // GET đọc với Sự kiện thật; lệnh ghi dùng id ngẫu nhiên và body rỗng (như bộ cách ly) để không đổi Sự kiện.
      const read = route.method === 'GET';
      const path = route.path
        .replace(/:orgId\b/g, orgId)
        .replace(/:eventId\b/g, read ? event.id : randomUUID())
        .replace(/:[A-Za-z0-9_]+/g, () => randomUUID());
      const method = route.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
      const req = h.http[method](path).set('cookie', owner.cookie);
      const res = await (method === 'get' || method === 'delete' ? req : req.send({}));
      const label = `${route.method} ${route.path}`;
      expect(res.status, label).toBeLessThan(500);
      for (const secret of secrets) expect(res.text, label).not.toContain(secret);
    }
  });

  it('chỉ mô-đun admin chạm bảng event_reports và moderation_log (không route BTC hay read model nào đọc được)', () => {
    const srcRoot = fileURLToPath(new URL('../../src', import.meta.url));
    const files = readdirSync(srcRoot, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts'))
      .map((file) => file.split(sep).join('/'));
    // Story 7.4: nhật ký khóa/mở khóa (`moderation_log`) cũng vậy; `flows` ghi qua `admin.appendModerationLog`.
    for (const table of [/event_reports|eventReports\b/, /moderation_log|moderationLog\b/]) {
      const touching = files.filter((file) => table.test(readFileSync(join(srcRoot, file), 'utf8')));
      expect(touching.length, String(table)).toBeGreaterThan(0);
      expect(
        touching.filter((file) => !file.startsWith('modules/admin/') && file !== 'platform/db/grants.ts'),
        String(table),
      ).toEqual([]);
    }
  });
});
