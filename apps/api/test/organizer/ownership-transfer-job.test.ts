import 'reflect-metadata';
import { createHash, randomUUID } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JobQueue, OwnershipTransferPreview } from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  buildOwnershipTransferInvitationEmail,
  buildOwnershipTransferredEmail,
  buildOwnershipTransferStartedEmail,
} from '../../src/modules/organizer/ownership-transfer-email.js';
import {
  OWNERSHIP_TRANSFER_INVITATION_QUEUE_OPTIONS,
  OWNERSHIP_TRANSFERRED_QUEUE_OPTIONS,
  ownershipTransferRecipients,
  sendOwnershipTransferInvitation,
  sendOwnershipTransferredEmail,
  sendOwnershipTransferStartedEmail,
} from '../../src/modules/organizer/ownership-transfer-jobs.js';
import { Database } from '../../src/platform/db/index.js';
import { EMAIL_TRANSPORT } from '../../src/platform/email/index.js';
import { BOSS } from '../../src/platform/jobs/index.js';
import { WorkerModule } from '../../src/worker.module.js';
import { migrationDatabaseUrl, TEST_WEB_ORIGIN, workerConfig } from '../helpers.js';
import { createHarness, FakeEmailTransport, newEmail, signUp, signUpPhoneOnly, type Harness } from '../identity/harness.js';
import { inviteOwnershipTransfer, transferTokenInEmail } from '../support/ownership-transfers.js';
import { createOrg } from './org-fixtures.js';

/*
 * Job của chuyển quyền Owner (Story 10.5-a). `organizer.send-ownership-transfer-invitation`: worker sinh token, lưu hash,
 * gửi email tiếng Việt nêu tên BTC, hạn theo giờ Việt Nam và link `/nhan-quyen-owner#<token>`; idempotent; gửi lỗi thì
 * retry và không lộ email hay token. `organizer.notify-ownership-transferred`: job gốc tạo job con cho Owner cũ và Owner
 * mới; email gửi Owner mới nhắc cập nhật số điện thoại liên hệ của BTC. Email đi qua transport giả.
 */

const INVITE_QUEUE = JobQueue.ORGANIZER_SEND_OWNERSHIP_TRANSFER_INVITATION;
const INVITE_DEAD_LETTER = JobQueue.ORGANIZER_SEND_OWNERSHIP_TRANSFER_INVITATION_DEAD_LETTER;
const NOTIFY_QUEUE = JobQueue.ORGANIZER_NOTIFY_OWNERSHIP_TRANSFERRED;
const NOTIFY_DEAD_LETTER = JobQueue.ORGANIZER_NOTIFY_OWNERSHIP_TRANSFERRED_DEAD_LETTER;
const ORG_NAME = 'Giải Chạy <Bộ> & "Sáng"';

type User = Awaited<ReturnType<typeof signUp>>;

let h: Harness;
let email: FakeEmailTransport;

beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(() => {
  email = new FakeEmailTransport();
});

const sender = () => ({ db: h.db, email, webOrigin: TEST_WEB_ORIGIN });
const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

async function newOrg(): Promise<{ owner: User; orgId: string }> {
  const owner = await signUp(h);
  return { owner, orgId: (await createOrg(h, owner, { name: ORG_NAME })).id };
}
const invite = (org: { owner: User; orgId: string }, to = newEmail()) =>
  inviteOwnershipTransfer(h, { orgId: org.orgId, organizationName: ORG_NAME, owner: org.owner, email: to });

async function transferRow(id: string) {
  const { rows } = await h.db.pool.query<{ token_hash: string | null; email_sent_at: Date | null }>(
    'SELECT token_hash, email_sent_at FROM ownership_transfers WHERE id = $1',
    [id],
  );
  return rows[0]!;
}

describe('nội dung email', () => {
  it('email mời: tên BTC, việc Owner quản lý, hạn theo giờ Việt Nam và link; HTML được escape', () => {
    const message = buildOwnershipTransferInvitationEmail({
      organizationName: ORG_NAME,
      link: `${TEST_WEB_ORIGIN}/nhan-quyen-owner#token`,
      expiresAt: new Date('2026-12-14T03:00:00.000Z'),
    });
    expect(message.subject).toBe(`Lời mời nhận quyền Owner của ${ORG_NAME} trên Tickee`);
    expect(message.text).toContain(`Owner của ${ORG_NAME} mời bạn nhận quyền Owner của BTC này trên Tickee.`);
    expect(message.text).toContain(`Khi nhận, bạn sẽ quản lý tài khoản nhận tiền, Token và mọi Sự kiện của ${ORG_NAME}.`);
    expect(message.text).toContain('Link có hiệu lực tới 10:00 14/12/2026 (giờ Việt Nam) và chỉ dùng được một lần.');
    expect(message.text).toContain(`${TEST_WEB_ORIGIN}/nhan-quyen-owner#token`);
    expect(message.text).toContain('Bạn cần đăng nhập Tickee bằng đúng địa chỉ email nhận thư này.');
    expect(message.text).not.toMatch(/\d+ ngày/);
    expect(message.html).toContain('Giải Chạy &lt;Bộ&gt; &amp; &quot;Sáng&quot;');
    expect(message.html).not.toContain('<Bộ>');
    expect(message.html).toContain(`href="${TEST_WEB_ORIGIN}/nhan-quyen-owner#token"`);
  });

  it('email báo đã chuyển: Owner cũ biết mình hết quyền; Owner mới được nhắc cập nhật số điện thoại liên hệ của BTC', () => {
    const input = {
      organizationName: ORG_NAME,
      previousOwner: 'Chị <Cũ>',
      newOwner: 'Anh <Mới>',
      contactPhoneUrl: `${TEST_WEB_ORIGIN}/btc/abc/tai-khoan-nhan-tien`,
    };
    const previous = buildOwnershipTransferredEmail({ ...input, recipient: 'previous' });
    expect(previous.subject).toBe(`${ORG_NAME} đã có Owner mới`);
    expect(previous.text).toContain(`Anh <Mới> là Owner mới của ${ORG_NAME}. Bạn không còn quyền gì ở BTC này.`);
    expect(previous.text).not.toContain('Số điện thoại liên hệ');
    // Thư của Owner cũ nói với chính họ: "tài khoản của bạn", kèm việc đổi mật khẩu.
    expect(previous.text).toContain('có thể tài khoản của bạn đã bị lộ: hãy đổi mật khẩu và liên hệ hỗ trợ Tickee ngay.');
    expect(previous.text).not.toContain('tài khoản của Owner cũ');
    expect(previous.html).toContain('Anh &lt;Mới&gt;');
    expect(previous.html).not.toContain('<Mới>');

    const next = buildOwnershipTransferredEmail({ ...input, recipient: 'new' });
    expect(next.subject).toBe(`Bạn là Owner mới của ${ORG_NAME}`);
    expect(next.text).toContain(`Bạn là Owner mới của ${ORG_NAME}. Chị <Cũ> không còn quyền gì ở BTC này.`);
    expect(next.text).toContain('Số điện thoại liên hệ của BTC vẫn là số cũ.');
    expect(next.text).toContain(input.contactPhoneUrl);
    expect(next.text).toContain('có thể tài khoản của Owner cũ đã bị lộ: hãy liên hệ hỗ trợ Tickee ngay.');
    expect(next.text).not.toContain('tài khoản của bạn');
    expect(next.html).toContain('Chị &lt;Cũ&gt;');
    expect(next.html).not.toContain('<Cũ>');
  });

  it('email báo Owner khi tạo lời mời: tên BTC, email người nhận đã che, hạn giờ Việt Nam, cách hủy và link Cài đặt BTC; HTML được escape', () => {
    const message = buildOwnershipTransferStartedEmail({
      organizationName: ORG_NAME,
      maskedEmail: 'b***@vidu.vn',
      expiresAt: new Date('2026-12-14T03:00:00.000Z'),
      settingsUrl: `${TEST_WEB_ORIGIN}/btc/abc/cai-dat`,
    });
    expect(message.subject).toBe(`Bạn vừa bắt đầu chuyển quyền Owner của ${ORG_NAME}`);
    expect(message.text).toContain(`Bạn vừa mời b***@vidu.vn nhận quyền Owner của ${ORG_NAME} trên Tickee.`);
    expect(message.text).toContain('Lời mời hết hạn lúc 10:00 14/12/2026 (giờ Việt Nam).');
    expect(message.text).toContain('Không phải bạn? Hủy lời mời ở Cài đặt BTC và đổi mật khẩu ngay.');
    expect(message.text).toContain(`${TEST_WEB_ORIGIN}/btc/abc/cai-dat`);
    expect(message.text).not.toContain('nhan-quyen-owner');
    expect(message.html).toContain('Giải Chạy &lt;Bộ&gt; &amp; &quot;Sáng&quot;');
    expect(message.html).not.toContain('<Bộ>');
  });
});

describe('sendOwnershipTransferStartedEmail', () => {
  it('gửi tới email tài khoản của Owner đang mời: email người nhận chỉ ở dạng đã che, không có token; link Cài đặt BTC', async () => {
    const org = await newOrg();
    const to = newEmail();
    const transfer = await invite(org, to);
    expect(await sendOwnershipTransferStartedEmail(sender(), { transferId: transfer.id })).toBe('sent');
    expect(email.sent).toHaveLength(1);
    const [message] = email.sent;
    expect(message!.to).toBe(org.owner.email);
    expect(message!.text).toContain(`Bạn vừa mời ${to[0]}***@vidu.vn nhận quyền Owner của ${ORG_NAME} trên Tickee.`);
    expect(message!.text).toContain('(giờ Việt Nam)');
    expect(message!.text).toContain(`${TEST_WEB_ORIGIN}/btc/${org.orgId}/cai-dat`);
    for (const body of [message!.text, message!.html, message!.subject]) {
      expect(body).not.toContain(to);
      expect(body).not.toContain('nhan-quyen-owner');
    }
    // Lời mời đã bị hủy trong lúc chờ: Owner vẫn được báo.
    await h.http.post(`/v1/orgs/${org.orgId}/ownership-transfer/cancel`).set('cookie', org.owner.cookie).expect(204);
    expect(await sendOwnershipTransferStartedEmail(sender(), { transferId: transfer.id })).toBe('sent');
  });

  it('Owner không có email, hoặc lời mời không tồn tại → skipped; gửi lỗi → ném lỗi không lộ email', async () => {
    const phoneOwner = await signUpPhoneOnly(h);
    const orgId = (await createOrg(h, phoneOwner, { name: ORG_NAME })).id;
    const to = newEmail();
    const transfer = await invite({ owner: { ...phoneOwner, email: '' }, orgId }, to);
    expect(await sendOwnershipTransferStartedEmail(sender(), { transferId: transfer.id })).toBe('skipped');
    expect(await sendOwnershipTransferStartedEmail(sender(), { transferId: randomUUID() })).toBe('skipped');
    expect(email.sent).toEqual([]);

    const org = await newOrg();
    const other = await invite(org, to);
    email.failWith = new Error(`SMTP từ chối ${org.owner.email} khi báo về ${to}`);
    const failure = await sendOwnershipTransferStartedEmail(sender(), { transferId: other.id }).catch((err: unknown) => err);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).not.toContain(org.owner.email);
    expect((failure as Error).message).not.toContain(to);
  });
});

describe('sendOwnershipTransferInvitation', () => {
  it('gửi một email tới đúng người, link {WEB_ORIGIN}/nhan-quyen-owner#token mở được; DB chỉ lưu hash; chạy lại không gửi nữa', async () => {
    const org = await newOrg();
    const transfer = await invite(org);
    expect((await transferRow(transfer.id)).token_hash).toBeNull();
    expect(await sendOwnershipTransferInvitation(sender(), { transferId: transfer.id })).toBe('sent');
    expect(await sendOwnershipTransferInvitation(sender(), { transferId: transfer.id })).toBe('skipped');

    expect(email.sent).toHaveLength(1);
    const [message] = email.sent;
    expect(message!.to).toBe(transfer.email);
    expect(message!.text).toContain(ORG_NAME);
    const token = transferTokenInEmail(message!.text)!;
    // 128 bit ngẫu nhiên, base64url.
    expect(token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(message!.text).toContain(`${TEST_WEB_ORIGIN}/nhan-quyen-owner#${token}`);
    const row = await transferRow(transfer.id);
    expect(row.token_hash).toBe(sha256(token));
    expect(row.email_sent_at).toBeInstanceOf(Date);
    // Token thô không nằm ở đâu trong DB: dòng lời mời, payload job, audit.
    const { rows: leaks } = await h.db.pool.query(
      `SELECT 1 FROM ownership_transfers WHERE row_to_json(ownership_transfers)::text LIKE $1
       UNION ALL SELECT 1 FROM pgboss.job WHERE data::text LIKE $1
       UNION ALL SELECT 1 FROM audit_events WHERE row_to_json(audit_events)::text LIKE $1`,
      [`%${token}%`],
    );
    expect(leaks).toEqual([]);
    const preview = await h.http.post('/v1/ownership-transfers/preview').send({ token }).expect(200);
    expect(OwnershipTransferPreview.parse(preview.body)).toMatchObject({ organizationName: ORG_NAME });
  });

  it('bỏ qua lời mời đã hủy, bị lời mời mới thay, đã quá hạn hoặc không tồn tại: không gửi email, không ghi hash', async () => {
    const cancelledOrg = await newOrg();
    const cancelled = await invite(cancelledOrg);
    await h.http.post(`/v1/orgs/${cancelledOrg.orgId}/ownership-transfer/cancel`).set('cookie', cancelledOrg.owner.cookie).expect(204);

    const supersededOrg = await newOrg();
    const superseded = await invite(supersededOrg);
    await invite(supersededOrg);

    // `expires_at` bị chặn UPDATE với `tickee_app` nên đẩy mốc bằng role migrator.
    const expiredOrg = await newOrg();
    const expired = await invite(expiredOrg);
    const migrator = new Database({ connectionString: migrationDatabaseUrl(), max: 1 });
    try {
      await migrator.pool.query(`UPDATE ownership_transfers SET expires_at = now() - interval '1 second' WHERE id = $1`, [expired.id]);
    } finally {
      await migrator.close();
    }

    for (const transferId of [cancelled.id, superseded.id, expired.id, '019a3b2c-0000-7abc-8def-0123456789ab']) {
      expect(await sendOwnershipTransferInvitation(sender(), { transferId })).toBe('skipped');
    }
    expect(email.sent).toEqual([]);
    for (const id of [cancelled.id, superseded.id, expired.id]) {
      expect(await transferRow(id)).toEqual({ token_hash: null, email_sent_at: null });
    }
  });

  it('gửi lỗi → ném lỗi không lộ email để retry; lần chạy sau sinh token mới, link của lần lỗi không dùng được', async () => {
    const transfer = await invite(await newOrg());
    email.failWith = new Error(`SMTP từ chối ${transfer.email}`);
    const failure = await sendOwnershipTransferInvitation(sender(), { transferId: transfer.id }).catch((err: unknown) => err);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).not.toContain(transfer.email);
    expect((failure as Error).message).not.toContain('nhan-quyen-owner');
    const firstHash = (await transferRow(transfer.id)).token_hash;
    expect(firstHash).not.toBeNull();
    expect((await transferRow(transfer.id)).email_sent_at).toBeNull();

    email.failWith = null;
    expect(await sendOwnershipTransferInvitation(sender(), { transferId: transfer.id })).toBe('sent');
    const row = await transferRow(transfer.id);
    expect(row.token_hash).not.toBe(firstHash);
    expect(row.token_hash).toBe(sha256(transferTokenInEmail(email.sent[0]?.text)!));
    expect(row.email_sent_at).toBeInstanceOf(Date);
  });
});

describe('sendOwnershipTransferredEmail', () => {
  it('job gốc chốt Owner cũ và Owner mới; mỗi job con gửi đúng một email, nội dung theo người nhận; BTC không còn → skipped', async () => {
    const { owner, orgId } = await newOrg();
    const next = await signUp(h);
    const payload = { organizationId: orgId, previousOwnerUserId: owner.userId, newOwnerUserId: next.userId };
    expect(await ownershipTransferRecipients(h.db, payload)).toEqual([owner.userId, next.userId]);

    expect(await sendOwnershipTransferredEmail(sender(), payload, owner.userId)).toBe('sent');
    expect(await sendOwnershipTransferredEmail(sender(), payload, next.userId)).toBe('sent');
    expect(email.sent.map((m) => m.to)).toEqual([owner.email, next.email]);
    // Tài khoản test không có tên: nhãn là email đã che, không bao giờ email thô của người kia.
    expect(email.sent[0]!.text).toContain(`${next.email[0]}***@vidu.vn là Owner mới của ${ORG_NAME}. Bạn không còn quyền gì ở BTC này.`);
    expect(email.sent[1]!.text).toContain(`${owner.email[0]}***@vidu.vn không còn quyền gì ở BTC này.`);
    for (const [message, otherParty] of [
      [email.sent[0]!, next.email],
      [email.sent[1]!, owner.email],
    ] as const) {
      for (const body of [message.subject, message.text, message.html]) expect(body).not.toContain(otherParty);
    }
    expect(email.sent[1]!.text).toContain(`Bạn là Owner mới của ${ORG_NAME}.`);
    expect(email.sent[1]!.text).toContain(`${TEST_WEB_ORIGIN}/btc/${orgId}/tai-khoan-nhan-tien`);

    const gone = { ...payload, organizationId: randomUUID() };
    expect(await ownershipTransferRecipients(h.db, gone)).toBe('skipped');
    expect(await sendOwnershipTransferredEmail(sender(), gone, owner.userId)).toBe('skipped');
    expect(await sendOwnershipTransferredEmail(sender(), payload, randomUUID())).toBe('skipped');
    expect(email.sent).toHaveLength(2);
  });

  it('nhãn của người kia: có tên thì dùng tên; không tên, không email thì nhãn chung, không lộ số điện thoại', async () => {
    const { owner, orgId } = await newOrg();
    const named = await signUp(h);
    await h.db.pool.query(`UPDATE users SET name = '  Trần Thị Bình ' WHERE id = $1`, [named.userId]);
    const payload = { organizationId: orgId, previousOwnerUserId: owner.userId, newOwnerUserId: named.userId };
    expect(await sendOwnershipTransferredEmail(sender(), payload, owner.userId)).toBe('sent');
    expect(email.sent[0]!.text).toContain(`Trần Thị Bình là Owner mới của ${ORG_NAME}.`);
    expect(email.sent[0]!.text).not.toContain(named.email);

    // Owner cũ chỉ có số điện thoại và không có tên: thư gửi Owner mới chỉ ghi "Owner trước".
    const phoneOnly = await signUpPhoneOnly(h);
    await h.db.pool.query(`UPDATE users SET name = '' WHERE id = $1`, [phoneOnly.userId]);
    const fromPhoneOnly = { organizationId: orgId, previousOwnerUserId: phoneOnly.userId, newOwnerUserId: named.userId };
    expect(await sendOwnershipTransferredEmail(sender(), fromPhoneOnly, named.userId)).toBe('sent');
    const toNew = email.sent[1]!;
    expect(toNew.text).toContain(`Bạn là Owner mới của ${ORG_NAME}. Owner trước không còn quyền gì ở BTC này.`);
    for (const body of [toNew.text, toNew.html]) expect(body).not.toContain(phoneOnly.phone);
    // Chiều ngược lại (Owner mới không tên, không email): "Owner mới".
    const toPhoneOnly = { organizationId: orgId, previousOwnerUserId: owner.userId, newOwnerUserId: phoneOnly.userId };
    expect(await sendOwnershipTransferredEmail(sender(), toPhoneOnly, owner.userId)).toBe('sent');
    expect(email.sent[2]!.text).toContain(`Owner mới là Owner mới của ${ORG_NAME}.`);
    expect(email.sent[2]!.text).not.toContain(phoneOnly.phone);
  });

  it('gửi lỗi → ném lỗi không lộ email', async () => {
    const { owner, orgId } = await newOrg();
    const next = await signUp(h);
    email.failWith = new Error(`SMTP từ chối ${owner.email}`);
    const failure = await sendOwnershipTransferredEmail(
      sender(),
      { organizationId: orgId, previousOwnerUserId: owner.userId, newOwnerUserId: next.userId },
      owner.userId,
    ).catch((err: unknown) => err);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).not.toContain(owner.email);
  });
});

describe('queue', () => {
  it('cấu hình hai queue: có retry (backoff) và dead-letter; vai api tạo queue lúc khởi động', async () => {
    const boss = h.app.get<PgBoss>(BOSS);
    for (const [name, deadLetter, options] of [
      [INVITE_QUEUE, INVITE_DEAD_LETTER, OWNERSHIP_TRANSFER_INVITATION_QUEUE_OPTIONS],
      [NOTIFY_QUEUE, NOTIFY_DEAD_LETTER, OWNERSHIP_TRANSFERRED_QUEUE_OPTIONS],
    ] as const) {
      await expect.poll(async () => (await boss.getQueue(deadLetter))?.name, { timeout: 10_000 }).toBe(deadLetter);
      const queue = await boss.getQueue(name);
      expect(queue).toMatchObject({ name, deadLetter, retryLimit: options.retryLimit, retryBackoff: true });
      expect(queue?.retryLimit).toBeGreaterThan(0);
    }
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

  it('Owner mời qua api → worker gửi đúng một email mời; người nhận nhận quyền → worker gửi một email cho Owner cũ và một cho Owner mới', async () => {
    const org = await newOrg();
    const invitee = await signUp(h);
    const transfer = await invite(org, invitee.email);
    await expect
      .poll(() => workerEmail.sent.filter((m) => m.to === invitee.email).length, { timeout: 15_000, interval: 100 })
      .toBe(1);
    const boss = worker.get<PgBoss>(BOSS);
    const [job] = await boss.findJobs(INVITE_QUEUE, { data: { transferId: transfer.id } });
    await expect.poll(async () => (await boss.getJobById(INVITE_QUEUE, job!.id))?.state, { timeout: 10_000 }).toBe('completed');
    expect((await transferRow(transfer.id)).email_sent_at).toBeInstanceOf(Date);

    const duplicateId = await boss.send(INVITE_QUEUE, { transferId: transfer.id });
    await expect
      .poll(async () => (await boss.getJobById(INVITE_QUEUE, duplicateId!))?.state, { timeout: 15_000, interval: 100 })
      .toBe('completed');
    expect(workerEmail.sent.filter((m) => m.to === invitee.email)).toHaveLength(1);

    const token = transferTokenInEmail(workerEmail.sent.find((m) => m.to === invitee.email)!.text)!;
    await h.http.post('/v1/ownership-transfers/accept').set('cookie', invitee.cookie).send({ token }).expect(200);

    await expect
      .poll(
        () =>
          // Chỉ xét hai người của ca này: worker còn xử lý job tồn của các file test khác trong cùng DB.
          workerEmail.sent
            .filter((m) => m.subject.includes('Owner mới') && [org.owner.email, invitee.email].includes(m.to))
            .map((m) => m.to)
            .sort(),
        { timeout: 15_000, interval: 100 },
      )
      .toEqual([org.owner.email, invitee.email].sort());
    // Owner đang mời nhận hai thư: báo lời mời vừa tạo (lúc mời), rồi báo đã có Owner mới (lúc nhận).
    expect(workerEmail.sent.filter((m) => m.to === org.owner.email).map((m) => m.subject).sort()).toEqual(
      [`Bạn vừa bắt đầu chuyển quyền Owner của ${ORG_NAME}`, `${ORG_NAME} đã có Owner mới`].sort(),
    );
    const toNew = workerEmail.sent.find((m) => m.to === invitee.email && m.subject.startsWith('Bạn là Owner mới'))!;
    expect(toNew.text).toContain('Số điện thoại liên hệ của BTC vẫn là số cũ.');
  });

  it('gửi email mời lỗi → job sang trạng thái retry, lời mời chưa đánh dấu đã gửi; lỗi lưu vào job (cũng là nội dung worker ghi log) không có email hay token', async () => {
    const to = newEmail();
    workerEmail.failWith = new Error(`SMTP tạm hỏng khi gửi ${to}`);
    try {
      const transfer = await invite(await newOrg(), to);
      const boss = worker.get<PgBoss>(BOSS);
      const [job] = await boss.findJobs(INVITE_QUEUE, { data: { transferId: transfer.id } });
      await expect
        .poll(async () => (await boss.getJobById(INVITE_QUEUE, job!.id))?.state, { timeout: 15_000, interval: 100 })
        .toBe('retry');
      expect((await transferRow(transfer.id)).email_sent_at).toBeNull();
      const { rows } = await h.db.pool.query<{ row: string }>(
        `SELECT row_to_json(j)::text AS row FROM pgboss.job j WHERE name = $1 AND data->>'transferId' = $2`,
        [INVITE_QUEUE, transfer.id],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]!.row).not.toContain(to);
      expect(rows[0]!.row).not.toContain('nhan-quyen-owner#');
      expect(rows[0]!.row).toContain('Không gửi được email mời nhận quyền Owner');
    } finally {
      workerEmail.failWith = null;
    }
  });

  it('payload hỏng → sang dead-letter ngay, không retry', async () => {
    const boss = worker.get<PgBoss>(BOSS);
    const data = { transferId: `khong-phai-uuid-${randomUUID()}` };
    const jobId = await boss.send(INVITE_QUEUE, data);
    await expect
      .poll(async () => (await boss.getJobById(INVITE_QUEUE, jobId!))?.state, { timeout: 15_000, interval: 100 })
      .toBe('failed');
    expect((await boss.getJobById(INVITE_QUEUE, jobId!))?.retryCount).toBe(0);
    await expect
      .poll(async () => (await boss.findJobs(INVITE_DEAD_LETTER, { data })).length, { timeout: 10_000, interval: 100 })
      .toBe(1);
  });
});
