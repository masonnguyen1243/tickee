import 'reflect-metadata';
import { createHash, randomUUID } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EventInvitationPreview, JobQueue, Permission } from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildEventInvitationEmail } from '../../src/modules/event-access/invitation-email.js';
import { EVENT_INVITATION_QUEUE_OPTIONS, sendEventInvitation } from '../../src/modules/event-access/invitation-jobs.js';
import { Database } from '../../src/platform/db/index.js';
import { EMAIL_TRANSPORT } from '../../src/platform/email/index.js';
import { BOSS } from '../../src/platform/jobs/index.js';
import { WorkerModule } from '../../src/worker.module.js';
import { migrationDatabaseUrl, TEST_WEB_ORIGIN, workerConfig } from '../helpers.js';
import { createHarness, FakeEmailTransport, newEmail, signUp, type Harness } from '../identity/harness.js';
import { createOrg } from '../organizer/org-fixtures.js';
import { MANAGER, SCANNER } from '../support/event-members.js';
import { inviteByEmail, tokenInEmail } from '../support/event-invitations.js';

/*
 * Job `event-access.send-invitation` (Story 10.2): worker sinh token, lưu hash, gửi email tiếng Việt nêu tên Sự kiện, tên
 * BTC, danh sách quyền, hạn theo giờ Việt Nam và link `/loi-moi-su-kien#<token>`; idempotent; gửi lỗi thì retry và không
 * lộ email hay token. Email đi qua transport giả.
 */

const QUEUE = JobQueue.EVENT_ACCESS_SEND_INVITATION;
const DEAD_LETTER = JobQueue.EVENT_ACCESS_SEND_INVITATION_DEAD_LETTER;
const ORG_NAME = 'Giải Chạy <Bộ> & "Sáng"';
const EVENT_NAME = 'Đêm nhạc <Thu> & "Gió"';

let h: Harness;
let owner: Awaited<ReturnType<typeof signUp>>;
let orgId: string;
let eventId: string;
let email: FakeEmailTransport;

beforeAll(async () => {
  h = await createHarness();
  owner = await signUp(h);
  orgId = (await createOrg(h, owner, { name: ORG_NAME })).id;
  eventId = (
    await h.http
      .post(`/v1/orgs/${orgId}/events`)
      .set('cookie', owner.cookie)
      .send({ name: EVENT_NAME, startsAt: '2099-11-16T07:00:00+07:00', endsAt: '2099-11-16T17:00:00+07:00', refundPolicy: 'Không hoàn vé.' })
      .expect(201)
  ).body.id;
});
afterAll(async () => {
  await h.close();
});
beforeEach(() => {
  email = new FakeEmailTransport();
});

const sender = () => ({ db: h.db, email, webOrigin: TEST_WEB_ORIGIN });
const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
const invite = (to = newEmail(), permissions = MANAGER) => inviteByEmail(h, { orgId, eventId, owner, email: to, permissions });
const payload = (invitationId: string) => ({ invitationId, organizationName: ORG_NAME });

async function invitationRow(id: string) {
  const { rows } = await h.db.pool.query<{ token_hash: string | null; email_sent_at: Date | null }>(
    'SELECT token_hash, email_sent_at FROM event_invitations WHERE id = $1',
    [id],
  );
  return rows[0]!;
}

describe('buildEventInvitationEmail', () => {
  it('nêu tên Sự kiện, tên BTC, danh sách quyền bằng tiếng Việt, hạn theo giờ Việt Nam và link; HTML được escape', () => {
    const message = buildEventInvitationEmail({
      eventName: EVENT_NAME,
      organizationName: ORG_NAME,
      permissions: [Permission.ORDERS_VIEW, Permission.CHECKIN_SCAN, Permission.CHECKIN_LOOKUP, Permission.REVIEW_QUEUE_HANDLE],
      link: `${TEST_WEB_ORIGIN}/loi-moi-su-kien#token`,
      expiresAt: new Date('2026-12-13T03:00:00.000Z'),
    });
    expect(message.subject).toBe(`Lời mời vào Sự kiện ${EVENT_NAME} trên Tickee`);
    expect(message.text).toContain(`${ORG_NAME} mời bạn vào Sự kiện ${EVENT_NAME} trên Tickee.`);
    // Soát vé là một mục (hai quyền `checkin.*`); thứ tự theo danh mục quyền.
    expect(message.text).toContain('- Xem Đơn\n- Xử lý "Cần xử lý"\n- Soát vé\n');
    expect(message.text).not.toMatch(/checkin\.|orders\.view/);
    expect(message.text).toContain('Link có hiệu lực tới 10:00 13/12/2026 (giờ Việt Nam) và chỉ dùng được một lần.');
    expect(message.text).toContain(`${TEST_WEB_ORIGIN}/loi-moi-su-kien#token`);
    expect(message.html).toContain('Link có hiệu lực tới 10:00 13/12/2026 (giờ Việt Nam) và chỉ dùng được một lần.');
    expect(message.text).not.toMatch(/\d+ ngày/);
    expect(message.html).toContain('Giải Chạy &lt;Bộ&gt; &amp; &quot;Sáng&quot;');
    expect(message.html).toContain('Đêm nhạc &lt;Thu&gt; &amp; &quot;Gió&quot;');
    expect(message.html).toContain('<li>Xử lý &quot;Cần xử lý&quot;</li>');
    expect(message.html).not.toContain('<Bộ>');
    expect(message.html).not.toContain('<Thu>');
  });
});

describe('sendEventInvitation', () => {
  it('gửi một email tới đúng người, link {WEB_ORIGIN}/loi-moi-su-kien#token mở được; DB chỉ lưu hash; chạy lại không gửi nữa', async () => {
    const invitation = await invite(newEmail(), SCANNER);
    expect((await invitationRow(invitation.id)).token_hash).toBeNull();
    expect(await sendEventInvitation(sender(), payload(invitation.id))).toBe('sent');
    expect(await sendEventInvitation(sender(), payload(invitation.id))).toBe('skipped');

    expect(email.sent).toHaveLength(1);
    const [message] = email.sent;
    expect(message!.to).toBe(invitation.email);
    expect(message!.text).toContain(EVENT_NAME);
    expect(message!.text).toContain(ORG_NAME);
    expect(message!.text).toContain('- Soát vé');
    const token = tokenInEmail(message!.text)!;
    // 128 bit ngẫu nhiên, base64url.
    expect(token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(message!.text).toContain(`${TEST_WEB_ORIGIN}/loi-moi-su-kien#${token}`);
    const row = await invitationRow(invitation.id);
    expect(row.token_hash).toBe(sha256(token));
    expect(row.email_sent_at).toBeInstanceOf(Date);
    // Token thô không nằm ở đâu trong DB: dòng lời mời, payload job, audit.
    const { rows: leaks } = await h.db.pool.query(
      `SELECT 1 FROM event_invitations WHERE row_to_json(event_invitations)::text LIKE $1
       UNION ALL SELECT 1 FROM pgboss.job WHERE data::text LIKE $1
       UNION ALL SELECT 1 FROM audit_events WHERE row_to_json(audit_events)::text LIKE $1`,
      [`%${token}%`],
    );
    expect(leaks).toEqual([]);
    const preview = await h.http.post('/v1/event-invitations/preview').send({ token }).expect(200);
    expect(EventInvitationPreview.parse(preview.body)).toMatchObject({ eventName: EVENT_NAME, organizationName: ORG_NAME });
  });

  it('bỏ qua lời mời đã thu hồi, đã nhận, đã quá hạn hoặc không tồn tại: không gửi email, không ghi hash', async () => {
    const revoked = await invite();
    await h.http.post(`/v1/orgs/${orgId}/events/${eventId}/invitations/${revoked.id}/revoke`).set('cookie', owner.cookie).expect(204);

    const invitee = await signUp(h);
    const accepted = await invite(invitee.email);
    expect(await sendEventInvitation({ ...sender(), email: h.email }, payload(accepted.id))).toBe('sent');
    const token = tokenInEmail(h.email.sent.findLast((m) => m.to === invitee.email)?.text)!;
    await h.http.post('/v1/event-invitations/accept').set('cookie', invitee.cookie).send({ token }).expect(200);
    await h.db.pool.query('UPDATE event_invitations SET email_sent_at = NULL WHERE id = $1', [accepted.id]);

    // Mời lại thu hồi lời mời trước: job của lời mời trước chạy sau đó không gửi gì.
    const again = newEmail();
    const superseded = await invite(again);
    await invite(again);

    // Lời mời đã quá hạn (đồng hồ DB): `expires_at` bị chặn UPDATE với `tickee_app` nên đẩy mốc bằng role migrator.
    const expired = await invite();
    const migrator = new Database({ connectionString: migrationDatabaseUrl(), max: 1 });
    try {
      await migrator.pool.query(`UPDATE event_invitations SET expires_at = now() - interval '1 second' WHERE id = $1`, [expired.id]);
    } finally {
      await migrator.close();
    }

    for (const id of [revoked.id, accepted.id, superseded.id, expired.id, '019a3b2c-0000-7abc-8def-0123456789ab']) {
      expect(await sendEventInvitation(sender(), payload(id))).toBe('skipped');
    }
    expect(email.sent).toEqual([]);
    expect((await invitationRow(revoked.id)).token_hash).toBeNull();
    expect((await invitationRow(superseded.id)).token_hash).toBeNull();
    expect(await invitationRow(expired.id)).toEqual({ token_hash: null, email_sent_at: null });
  });

  it('gửi lỗi → ném lỗi không lộ email để retry; lần chạy sau sinh token mới, link của lần lỗi không dùng được', async () => {
    const invitation = await invite();
    email.failWith = new Error(`SMTP từ chối ${invitation.email}`);
    const failure = await sendEventInvitation(sender(), payload(invitation.id)).catch((err: unknown) => err);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).not.toContain(invitation.email);
    const firstHash = (await invitationRow(invitation.id)).token_hash;
    expect(firstHash).not.toBeNull();
    expect((await invitationRow(invitation.id)).email_sent_at).toBeNull();

    email.failWith = null;
    expect(await sendEventInvitation(sender(), payload(invitation.id))).toBe('sent');
    const row = await invitationRow(invitation.id);
    expect(row.token_hash).not.toBe(firstHash);
    expect(row.token_hash).toBe(sha256(tokenInEmail(email.sent[0]?.text)!));
    expect(row.email_sent_at).toBeInstanceOf(Date);
  });
});

describe('queue', () => {
  it('cấu hình queue: có retry (backoff) và dead-letter; vai api tạo queue lúc khởi động', async () => {
    const boss = h.app.get<PgBoss>(BOSS);
    await expect.poll(async () => (await boss.getQueue(DEAD_LETTER))?.name, { timeout: 10_000 }).toBe(DEAD_LETTER);
    const queue = await boss.getQueue(QUEUE);
    expect(queue).toMatchObject({
      name: QUEUE,
      deadLetter: DEAD_LETTER,
      retryLimit: EVENT_INVITATION_QUEUE_OPTIONS.retryLimit,
      retryBackoff: true,
    });
    expect(queue?.retryLimit).toBeGreaterThan(0);
  });
});

describe('worker', () => {
  let worker: INestApplicationContext;
  let workerEmail: FakeEmailTransport;

  beforeAll(async () => {
    workerEmail = new FakeEmailTransport();
    const moduleRef = await Test.createTestingModule({ imports: [WorkerModule.forRoot(workerConfig())] })
      .overrideProvider(EMAIL_TRANSPORT)
      .useValue(workerEmail)
      .compile();
    worker = await moduleRef.init();
  });
  afterAll(async () => {
    await worker.close();
  });

  it('Owner mời qua api → worker xử lý job: đúng một email tới người được mời, lời mời được đánh dấu đã gửi; job trùng không gửi thêm', async () => {
    const to = newEmail();
    const invitation = await invite(to);
    await expect
      .poll(() => workerEmail.sent.filter((m) => m.to === to).length, { timeout: 15_000, interval: 100 })
      .toBe(1);
    const boss = worker.get<PgBoss>(BOSS);
    const [job] = await boss.findJobs(QUEUE, { data: { invitationId: invitation.id } });
    await expect.poll(async () => (await boss.getJobById(QUEUE, job!.id))?.state, { timeout: 10_000 }).toBe('completed');
    expect((await invitationRow(invitation.id)).email_sent_at).toBeInstanceOf(Date);

    const duplicateId = await boss.send(QUEUE, payload(invitation.id));
    await expect
      .poll(async () => (await boss.getJobById(QUEUE, duplicateId!))?.state, { timeout: 15_000, interval: 100 })
      .toBe('completed');
    expect(workerEmail.sent.filter((m) => m.to === to)).toHaveLength(1);

    const message = workerEmail.sent.find((m) => m.to === to)!;
    expect(message.text).toContain(EVENT_NAME);
    expect(message.text).toContain(ORG_NAME);
    const token = tokenInEmail(message.text)!;
    await h.http.post('/v1/event-invitations/preview').send({ token }).expect(200);
  });

  it('gửi email lỗi → job sang trạng thái retry, lời mời chưa đánh dấu đã gửi; lỗi lưu vào job (cũng là nội dung worker ghi log) không có email hay token', async () => {
    const to = newEmail();
    workerEmail.failWith = new Error(`SMTP tạm hỏng khi gửi ${to}`);
    try {
      const invitation = await invite(to);
      const boss = worker.get<PgBoss>(BOSS);
      const [job] = await boss.findJobs(QUEUE, { data: { invitationId: invitation.id } });
      await expect
        .poll(async () => (await boss.getJobById(QUEUE, job!.id))?.state, { timeout: 15_000, interval: 100 })
        .toBe('retry');
      expect((await invitationRow(invitation.id)).email_sent_at).toBeNull();
      const { rows } = await h.db.pool.query<{ row: string }>(
        `SELECT row_to_json(j)::text AS row FROM pgboss.job j WHERE name = $1 AND data->>'invitationId' = $2`,
        [QUEUE, invitation.id],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]!.row).not.toContain(to);
      expect(rows[0]!.row).not.toContain('loi-moi-su-kien#');
    } finally {
      workerEmail.failWith = null;
    }
  });

  it('payload hỏng → sang dead-letter ngay, không retry', async () => {
    const boss = worker.get<PgBoss>(BOSS);
    const data = { invitationId: `khong-phai-uuid-${randomUUID()}`, organizationName: ORG_NAME };
    const jobId = await boss.send(QUEUE, data);
    await expect
      .poll(async () => (await boss.getJobById(QUEUE, jobId!))?.state, { timeout: 15_000, interval: 100 })
      .toBe('failed');
    expect((await boss.getJobById(QUEUE, jobId!))?.retryCount).toBe(0);
    await expect
      .poll(async () => (await boss.findJobs(DEAD_LETTER, { data })).length, { timeout: 10_000, interval: 100 })
      .toBe(1);
  });
});
