import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JobQueue, REAUTH_HEADER, Role } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  EventPayoutChangedPayload,
  eventPayoutRecipients,
  sendEventPayoutChangedEmail,
} from '../../src/modules/organizer/event-payout-jobs.js';
import { EMAIL_TRANSPORT } from '../../src/platform/email/index.js';
import { BOSS, childJobId } from '../../src/platform/jobs/index.js';
import { WorkerModule } from '../../src/worker.module.js';
import { workerConfig } from '../helpers.js';
import { createHarness, FakeEmailTransport, reauthToken, signUp, type Harness, signUpPhoneOnly } from '../identity/harness.js';
import { addEventMember } from '../support/event-members.js';
import { createOrg } from './org-fixtures.js';

/*
 * Job `organizer.notify-event-payout-changed`: đổi tài khoản nhận tiền của Sự kiện → worker gửi Owner (chỉ Owner, Story 10.1) một
 * email (tiêu đề có tên Sự kiện, ba dòng Trước / Sau / lời nhắc). Job gốc tạo mỗi người nhận một job con; không có chữ Tingee.
 */

const QUEUE = JobQueue.ORGANIZER_NOTIFY_EVENT_PAYOUT_CHANGED;
const START = '2026-11-16T07:00:00+07:00';
const END = '2026-11-16T17:00:00+07:00';
const WARNING =
  'Đơn mới của Sự kiện này nhận tiền vào tài khoản mới. Nếu bạn không thực hiện thay đổi này, hãy kiểm tra ngay trang Tài khoản nhận tiền.';

let h: Harness;
let owner: Awaited<ReturnType<typeof signUp>>;
/** Thành viên Sự kiện bộ `manager` của chính Sự kiện đổi tài khoản: không nhận cảnh báo (việc cấp BTC). */
let managers: Awaited<ReturnType<typeof signUp>>[];
let outsider: Awaited<ReturnType<typeof signUp>>;
let orgId: string;
let eventId: string;
let eventName: string;
let accounts: { mb: string; acb: string };
let email: FakeEmailTransport;
let seq = 0;

beforeAll(async () => {
  h = await createHarness();
  owner = await signUp(h);
  managers = [await signUp(h), await signUp(h)];
  outsider = await signUp(h);
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  email = new FakeEmailTransport();
  seq += 1;
  orgId = (await createOrg(h, owner, { name: `CLB ${seq}` })).id;
  eventName = `Giải <Chạy> & "Núi" ${seq}`;
  eventId = (
    await h.http.post(`/v1/orgs/${orgId}/events`).set('cookie', owner.cookie).send({ name: eventName, startsAt: START, endsAt: END }).expect(201)
  ).body.id;
  for (const manager of managers) await addEventMember(h, { eventId, userId: manager.userId });
  const credential = await h.db.orm.execute<{ id: string }>(
    sql`INSERT INTO tingee_credentials (organization_id, client_id, secret_token_ciphertext, created_by)
        VALUES (${orgId}, 'tg-client-evjob', 'v1:khong-dung', ${owner.userId}) RETURNING id`,
  );
  const insert = async (va: string, bankName: string, last4: string) => {
    const { rows } = await h.db.orm.execute<{ id: string }>(
      sql`INSERT INTO payout_accounts (organization_id, tingee_credential_id, va_account_number, bank_bin, bank_name,
            account_type, account_last4, account_name, created_by, is_default)
          VALUES (${orgId}, ${credential.rows[0]!.id}, ${va}, '970422', ${bankName}, 'personal-account', ${last4},
            'CLB CO VUA', ${owner.userId}, false) RETURNING id`,
    );
    return rows[0]!.id;
  };
  accounts = { mb: await insert('9700001111', 'MB Bank', '1111'), acb: await insert('9700002222', 'ACB', '2222') };
});

const payload = (overrides: Partial<EventPayoutChangedPayload> = {}): EventPayoutChangedPayload => ({
  organizationId: orgId,
  eventId,
  eventName,
  previousAccountId: null,
  nextAccountId: accounts.acb,
  actorUserId: owner.userId,
  changedAt: '2026-11-08T03:04:00.000Z',
  ...overrides,
});
const notifier = () => ({ db: h.db, email });

describe('eventPayoutRecipients và sendEventPayoutChangedEmail', () => {
  it('người nhận: chỉ Owner (Thành viên Sự kiện manager không nhận); job gốc không gửi gì', async () => {
    expect(await eventPayoutRecipients(h.db, payload())).toEqual([owner.userId]);
    expect(email.sent).toEqual([]);
  });

  it('mỗi job con một email: tiêu đề, ba dòng, escape HTML, không chữ Tingee, không số đầy đủ', async () => {
    const userIds = (await eventPayoutRecipients(h.db, payload())) as string[];
    for (const id of userIds) expect(await sendEventPayoutChangedEmail(notifier(), payload(), id)).toBe('sent');
    expect(email.sent.map((m) => m.to)).toEqual([owner.email]);
    expect(email.sent.some((m) => m.to === outsider.email)).toBe(false);
    expect(email.sent.some((m) => managers.some((u) => u.email === m.to))).toBe(false);
    for (const m of email.sent) {
      expect(m.subject).toBe(`Tài khoản nhận tiền của Sự kiện ${eventName} đã đổi`);
      expect(m.text.split('\n')).toEqual(['Trước: tài khoản mặc định của BTC', 'Sau: ACB •••• 2222', WARNING]);
      expect(m.html).toContain('Giải &lt;Chạy&gt; &amp; &quot;Núi&quot;');
      expect(`${m.subject}${m.text}${m.html}`).not.toMatch(/tingee/i);
      expect(`${m.text}${m.html}`).not.toMatch(/970000\d{4}/);
    }
  });

  it('tài khoản → mặc định và tài khoản → tài khoản', async () => {
    await sendEventPayoutChangedEmail(notifier(), payload({ previousAccountId: accounts.mb, nextAccountId: null }), owner.userId);
    expect(email.sent[0]?.text.split('\n').slice(0, 2)).toEqual(['Trước: MB Bank •••• 1111', 'Sau: tài khoản mặc định của BTC']);
    await sendEventPayoutChangedEmail(notifier(), payload({ previousAccountId: accounts.mb }), owner.userId);
    expect(email.sent[1]?.text.split('\n').slice(0, 2)).toEqual(['Trước: MB Bank •••• 1111', 'Sau: ACB •••• 2222']);
  });

  it('payload: hai phía bằng nhau bị từ chối; BTC/tài khoản/người nhận không còn → skipped', async () => {
    expect(EventPayoutChangedPayload.safeParse(payload({ previousAccountId: accounts.mb, nextAccountId: null })).success).toBe(true);
    expect(EventPayoutChangedPayload.safeParse(payload({ nextAccountId: null, previousAccountId: null })).success).toBe(false);
    expect(await eventPayoutRecipients(h.db, payload({ organizationId: randomUUID() }))).toBe('skipped');
    expect(await eventPayoutRecipients(h.db, payload({ nextAccountId: randomUUID() }))).toBe('skipped');
    expect(await sendEventPayoutChangedEmail(notifier(), payload(), randomUUID())).toBe('skipped');
    expect(email.sent).toEqual([]);
  });

  it('Owner không email: job con skipped (kết thúc, không retry), không gửi gì cho người đó', async () => {
    const phoneOnly = await signUpPhoneOnly(h);
    // Owner của BTC là tài khoản chỉ có số điện thoại.
    await h.db.orm.execute(
      sql`UPDATE members SET user_id = ${phoneOnly.userId} WHERE organization_id = ${orgId} AND role = ${Role.OWNER}`,
    );
    expect(await eventPayoutRecipients(h.db, payload())).toEqual([phoneOnly.userId]);
    expect(await sendEventPayoutChangedEmail(notifier(), payload(), phoneOnly.userId)).toBe('skipped');
    expect(email.sent).toEqual([]);
  });

  it('quyền Owner đã chuyển lúc job con chạy (job của Owner cũ đang retry): Owner cũ → skipped, không email nào tới Owner cũ; người còn là Owner vẫn sent', async () => {
    const next = managers[0]!;
    // Còn là Owner: gửi như thường.
    expect(await sendEventPayoutChangedEmail(notifier(), payload(), owner.userId)).toBe('sent');
    expect(email.sent.map((m) => m.to)).toEqual([owner.email]);
    // Chuyển quyền: dòng Owner của BTC sang người khác (như `flows.acceptOwnershipTransfer`).
    await h.db.orm.execute(
      sql`UPDATE members SET user_id = ${next.userId} WHERE organization_id = ${orgId} AND role = ${Role.OWNER}`,
    );
    email.sent.length = 0;
    expect(await sendEventPayoutChangedEmail(notifier(), payload(), owner.userId)).toBe('skipped');
    expect(email.sent).toEqual([]);
    // Thành viên Sự kiện (không phải Owner) cũng không nhận, dù có job con mang id của họ.
    expect(await sendEventPayoutChangedEmail(notifier(), payload(), managers[1]!.userId)).toBe('skipped');
    expect(email.sent).toEqual([]);
    // Job con của Owner hiện tại vẫn gửi.
    expect(await sendEventPayoutChangedEmail(notifier(), payload(), next.userId)).toBe('sent');
    expect(email.sent.map((m) => m.to)).toEqual([next.email]);
  });

  it('SMTP lỗi → ném lỗi chỉ có tên lớp, không chứa email', async () => {
    email.failFor.set(owner.email, new Error(`SMTP từ chối ${owner.email}`));
    const err = await sendEventPayoutChangedEmail(notifier(), payload(), owner.userId).catch((e: unknown) => e);
    expect((err as Error).message).toBe('Không gửi được email cảnh báo đổi tài khoản nhận tiền của Sự kiện (Error)');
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

  it('Owner đổi qua api → job gốc, đúng một job con (Owner), email chỉ tới Owner, job completed', async () => {
    const token = await reauthToken(h, owner);
    const res = await h.http
      .put(`/v1/orgs/${orgId}/events/${eventId}/payout-account`)
      .set('cookie', owner.cookie)
      .set(REAUTH_HEADER, token)
      .send({ payoutAccountId: accounts.acb });
    expect(res.status).toBe(200);
    const subject = `Tài khoản nhận tiền của Sự kiện ${eventName} đã đổi`;
    const sent = () => workerEmail.sent.filter((m) => m.subject === subject);
    await expect.poll(() => sent().length, { timeout: 15_000, interval: 100 }).toBe(1);
    expect(sent().map((m) => m.to)).toEqual([owner.email]);

    const boss = worker.get<PgBoss>(BOSS);
    const jobs = await boss.findJobs(QUEUE, { data: { eventId } });
    const isChild = (j: (typeof jobs)[number]) => (j.data as { recipientUserId?: string }).recipientUserId !== undefined;
    const roots = jobs.filter((j) => !isChild(j));
    expect(roots).toHaveLength(1);
    expect(jobs.filter(isChild).map((j) => j.id).sort()).toEqual(
      [childJobId(roots[0]!.id, owner.userId)],
    );
    for (const job of jobs) {
      await expect.poll(async () => (await boss.getJobById(QUEUE, job.id))?.state, { timeout: 10_000 }).toBe('completed');
    }
    // Mọi job đã xong: không email nào tới Thành viên Sự kiện.
    expect(workerEmail.sent.filter((m) => managers.some((u) => u.email === m.to))).toEqual([]);
  });
});
