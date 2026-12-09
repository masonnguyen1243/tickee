import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  ErrorResponse,
  EVENT_INVITATION_DAILY_LIMIT,
  EventInvitationPreview,
  EventMemberList,
  JobQueue,
  OwnershipTransferPreview,
  OwnershipTransferResponse,
  Permission,
} from '@tickee/contracts';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Database } from '../../src/platform/db/index.js';
import { EMAIL_TRANSPORT } from '../../src/platform/email/index.js';
import { WorkerModule } from '../../src/worker.module.js';
import { migrationDatabaseUrl, workerConfig } from '../helpers.js';
import { createHarness, FakeEmailTransport, newEmail, signUp, type Harness } from '../identity/harness.js';
import { createOrg } from '../organizer/org-fixtures.js';
import { deliverInvitation, inviteByEmail, tokenInEmail } from '../support/event-invitations.js';
import { MANAGER, signUpEventMember } from '../support/event-members.js';
import {
  deliverOwnershipTransfer,
  inviteOwnershipTransfer,
  transferTokenInEmail,
} from '../support/ownership-transfers.js';

/*
 * Story 10.5-c: trạng thái gửi email của lời mời đang chờ (`emailSentAt`, `createdAt`) và "Gửi lại" cho lời mời vào Sự
 * kiện (`POST …/invitations/:invitationId/resend`) và lời mời chuyển quyền Owner (`POST …/ownership-transfer/resend`).
 * Phủ các dòng I/O Matrix: gửi lại (204, không tạo lời mời, không tính hạn mức), đã gửi (409), lời mời không còn chờ
 * (404), không phải Owner (403), và worker gửi được email của lời mời gửi lại với link dùng được. Mỗi lời mời chỉ có tối
 * đa một job gửi còn sống (queue policy `exclusive`): gửi lại khi job cũ còn chờ thì không tạo job thứ hai mà kéo job đó
 * về chạy ngay; chỉ khi job cũ đã chết (hết lượt thử lại) mới tạo job mới, kèm audit.
 */

type User = Awaited<ReturnType<typeof signUp>>;

const ORG_NAME = 'BTC Gửi Lại Lời Mời';
const EVENT_QUEUE = JobQueue.EVENT_ACCESS_SEND_INVITATION;
const TRANSFER_QUEUE = JobQueue.ORGANIZER_SEND_OWNERSHIP_TRANSFER_INVITATION;
const draft = {
  name: 'Sự kiện Gửi Lại',
  startsAt: '2099-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  refundPolicy: 'Không hoàn vé.',
};

let h: Harness;
let owner: User;
let orgId: string;
let eventId: string;
let siblingId: string;

const createEvent = async (organizationId = orgId, user = owner): Promise<string> =>
  (await h.http.post(`/v1/orgs/${organizationId}/events`).set('cookie', user.cookie).send(draft).expect(201)).body.id;

beforeAll(async () => {
  h = await createHarness();
  owner = await signUp(h);
  orgId = (await createOrg(h, owner, { name: ORG_NAME })).id;
  eventId = await createEvent();
  siblingId = await createEvent();
});
afterAll(async () => {
  await h.close();
});

const errorOf = (res: Response) => ErrorResponse.parse(res.body).error;
function expectError(res: Response, status: number, code: string) {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  expect(errorOf(res).code).toBe(code);
}

const base = (event = eventId, org = orgId) => `/v1/orgs/${org}/events/${event}`;
const invite = (email = newEmail(), event = eventId) => inviteByEmail(h, { orgId, eventId: event, owner, email });
const resend = (invitationId: string, cookie = owner.cookie, event = eventId, org = orgId) =>
  h.http.post(`${base(event, org)}/invitations/${invitationId}/resend`).set('cookie', cookie);
const pendingInvitations = async (event = eventId) =>
  EventMemberList.parse((await h.http.get(`${base(event)}/members`).set('cookie', owner.cookie).expect(200)).body)
    .invitations;

type JobRow = { data: Record<string, unknown>; state: string };
const jobsOf = async (queue: string, key: string, id: string): Promise<JobRow[]> =>
  (
    await h.db.pool.query<JobRow>(
      `SELECT data, state::text AS state FROM pgboss.job WHERE name = $1 AND data->>'${key}' = $2 ORDER BY created_on, id`,
      [queue, id],
    )
  ).rows;
const eventJobs = (invitationId: string) => jobsOf(EVENT_QUEUE, 'invitationId', invitationId);
const transferJobs = (transferId: string) => jobsOf(TRANSFER_QUEUE, 'transferId', transferId);
/** Job còn sống: chờ chạy, chờ thử lại hoặc đang chạy. */
const live = (jobs: JobRow[]) => jobs.filter((job) => ['created', 'retry', 'active'].includes(job.state));
/** Giả lập job gửi đã hết lượt thử lại: mọi job của đối tượng thành `failed`. */
const killJobs = (queue: string, key: string, id: string) =>
  h.db.pool.query(`UPDATE pgboss.job SET state = 'failed' WHERE name = $1 AND data->>'${key}' = $2`, [queue, id]);
const auditActions = async (targetId: string) =>
  (
    await h.db.pool.query<{ action: string; actor_user_id: string | null }>(
      'SELECT action, actor_user_id FROM audit_events WHERE target_id = $1 ORDER BY id',
      [targetId],
    )
  ).rows;
const invitationCount = async (event = eventId) =>
  Number(
    (await h.db.pool.query('SELECT count(*)::int AS n FROM event_invitations WHERE event_id = $1', [event])).rows[0].n,
  );

/** `expires_at` bị chặn UPDATE với `tickee_app`: đẩy mốc về quá khứ bằng role migrator. */
async function asMigrator(statement: string, params: unknown[]): Promise<void> {
  const migrator = new Database({ connectionString: migrationDatabaseUrl(), max: 1 });
  try {
    await migrator.pool.query(statement, params);
  } finally {
    await migrator.close();
  }
}

describe('emailSentAt của lời mời Sự kiện đang chờ', () => {
  it('lời mời vừa tạo: emailSentAt null, có createdAt; worker gửi xong thì emailSentAt là lúc gửi', async () => {
    const invitation = await invite();
    expect(invitation.emailSentAt).toBeNull();
    expect(Math.abs(Date.now() - new Date(invitation.createdAt).getTime())).toBeLessThan(60_000);
    const listed = (await pendingInvitations()).find((i) => i.id === invitation.id)!;
    expect(listed).toEqual(invitation);

    await deliverInvitation(h, invitation.id, ORG_NAME);
    const sent = (await pendingInvitations()).find((i) => i.id === invitation.id)!;
    expect(sent.emailSentAt).not.toBeNull();
    expect(new Date(sent.emailSentAt!).getTime()).toBeGreaterThanOrEqual(new Date(sent.createdAt).getTime());
    expect(sent.createdAt).toBe(invitation.createdAt);
  });
});

describe('POST …/invitations/:invitationId/resend', () => {
  it('job gửi cũ đã chết (hết lượt thử lại) → 204 no-store, đúng một job mới còn sống, audit; không tạo lời mời mới, dòng lời mời không đổi', async () => {
    const invitation = await invite();
    const before = await invitationCount();
    await killJobs(EVENT_QUEUE, 'invitationId', invitation.id);

    const res = await resend(invitation.id);
    expect(res.status, res.text).toBe(204);
    expect(res.headers['cache-control']).toBe('no-store');

    // Job mới mang đúng payload của job mời: id lời mời và tên BTC, không email, không token.
    const jobs = await eventJobs(invitation.id);
    expect(jobs.map((job) => job.state)).toEqual(['failed', 'created']);
    expect(jobs[1]!.data).toEqual({ invitationId: invitation.id, organizationName: ORG_NAME });
    expect(await invitationCount()).toBe(before);
    expect((await pendingInvitations()).find((i) => i.id === invitation.id)).toEqual(invitation);
    expect(await auditActions(invitation.id)).toEqual([
      { action: 'event_member.invited', actor_user_id: owner.userId },
      { action: 'event_invitation.email_resent', actor_user_id: owner.userId },
    ]);
  });

  it('job gửi cũ còn sống (chờ chạy) → 204 nhưng không tạo job thứ hai và không ghi audit, bấm bao nhiêu lần cũng vậy', async () => {
    const invitation = await invite();
    expect(live(await eventJobs(invitation.id))).toHaveLength(1);
    for (let i = 0; i < 3; i += 1) {
      const res = await resend(invitation.id);
      expect(res.status, res.text).toBe(204);
    }
    expect(await eventJobs(invitation.id)).toHaveLength(1);
    expect((await auditActions(invitation.id)).map((row) => row.action)).toEqual(['event_member.invited']);
    // Hai lệnh gửi lại song song cũng không lách được: vẫn một job.
    await Promise.all([resend(invitation.id), resend(invitation.id)]);
    expect(await eventJobs(invitation.id)).toHaveLength(1);
  });

  it('email đã gửi → 409 INVITATION_EMAIL_ALREADY_SENT, không xếp job, link trong email trước vẫn dùng được', async () => {
    const invitation = await invite();
    const token = await deliverInvitation(h, invitation.id, ORG_NAME);
    const res = await resend(invitation.id);
    expectError(res, 409, 'INVITATION_EMAIL_ALREADY_SENT');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(await eventJobs(invitation.id)).toHaveLength(1);
    expect((await auditActions(invitation.id)).map((row) => row.action)).toEqual(['event_member.invited']);
    await h.http.post('/v1/event-invitations/preview').send({ token }).expect(200);
  });

  it('lời mời đã nhận, đã thu hồi, hết hạn, id lạ, sai dạng, của Sự kiện khác hoặc BTC khác → 404 NOT_FOUND, không xếp job', async () => {
    const invitee = await signUp(h);
    const accepted = await invite(invitee.email);
    const token = await deliverInvitation(h, accepted.id, ORG_NAME);
    await h.http.post('/v1/event-invitations/accept').set('cookie', invitee.cookie).send({ token }).expect(200);

    const revoked = await invite();
    await h.http.post(`${base()}/invitations/${revoked.id}/revoke`).set('cookie', owner.cookie).expect(204);

    const expired = await invite();
    await asMigrator(`UPDATE event_invitations SET expires_at = now() - interval '1 second' WHERE id = $1`, [expired.id]);

    const sibling = await invite(newEmail(), siblingId);

    const otherOwner = await signUp(h);
    const otherOrg = (await createOrg(h, otherOwner, { name: 'BTC khác gửi lại' })).id;
    const otherEvent = await createEvent(otherOrg, otherOwner);
    const foreign = await inviteByEmail(h, { orgId: otherOrg, eventId: otherEvent, owner: otherOwner, email: newEmail() });

    for (const [label, id] of [
      ['đã nhận', accepted.id],
      ['đã thu hồi', revoked.id],
      ['hết hạn', expired.id],
      ['id lạ', randomUUID()],
      ['sai dạng', 'khong-phai-uuid'],
      ['của Sự kiện khác', sibling.id],
      ['của BTC khác', foreign.id],
    ] as const) {
      const res = await resend(id);
      expect(res.status, label).toBe(404);
      expect(errorOf(res).code, label).toBe('NOT_FOUND');
    }
    for (const id of [accepted.id, revoked.id, expired.id, sibling.id, foreign.id]) {
      expect(await eventJobs(id), id).toHaveLength(1);
    }
    // Lời mời của Sự kiện khác gửi lại được qua đúng Sự kiện của nó.
    await killJobs(EVENT_QUEUE, 'invitationId', sibling.id);
    await resend(sibling.id, owner.cookie, siblingId).expect(204);
    expect(live(await eventJobs(sibling.id))).toHaveLength(1);
    // Owner của BTC khác không gửi lại được lời mời của BTC này: guard chặn ở BTC.
    expectError(await resend(revoked.id, otherOwner.cookie), 403, 'NOT_A_MEMBER');
  });

  it('Thành viên manager của chính Sự kiện → 403 FORBIDDEN_ROLE; chưa đăng nhập → 401; không xếp job', async () => {
    const invitation = await invite();
    const manager = await signUpEventMember(h, eventId, MANAGER);
    const res = await resend(invitation.id, manager.cookie);
    // Story 11.1: Tài khoản Thành viên bị `MemberAccountGuard` chặn (route quyền cấp BTC), không kèm `details`.
    expectError(res, 403, 'FORBIDDEN_ROLE');
    expectError(await h.http.post(`${base()}/invitations/${invitation.id}/resend`), 401, 'UNAUTHENTICATED');
    expect(await eventJobs(invitation.id)).toHaveLength(1);
  });

  it(`gửi lại không tính vào hạn mức ${EVENT_INVITATION_DAILY_LIMIT} lời mời trong 24 giờ`, async () => {
    const event = await createEvent();
    const invitations = [];
    for (let i = 0; i < EVENT_INVITATION_DAILY_LIMIT; i += 1) invitations.push(await invite(newEmail(), event));
    // Đã chạm hạn mức: mời thêm bị chặn, nhưng gửi lại lời mời đang chờ vẫn được, nhiều lần.
    const blocked = await h.http
      .post(`${base(event)}/invitations`)
      .set('cookie', owner.cookie)
      .send({ email: newEmail(), permissions: MANAGER });
    expectError(blocked, 429, 'EVENT_INVITATION_LIMIT_REACHED');
    for (let i = 0; i < 3; i += 1) {
      await killJobs(EVENT_QUEUE, 'invitationId', invitations[0]!.id);
      await resend(invitations[0]!.id, owner.cookie, event).expect(204);
    }
    expect(await invitationCount(event)).toBe(EVENT_INVITATION_DAILY_LIMIT);
    expect((await eventJobs(invitations[0]!.id)).map((job) => job.state)).toEqual(['failed', 'failed', 'failed', 'created']);
  });
});

describe('lời mời chuyển quyền Owner: emailSentAt và POST …/ownership-transfer/resend', () => {
  const path = (org: string) => `/v1/orgs/${org}/ownership-transfer`;
  const pendingOf = async (org: string, user: User) =>
    OwnershipTransferResponse.parse((await h.http.get(path(org)).set('cookie', user.cookie).expect(200)).body).transfer;
  const resendTransfer = (org: string, cookie: string, transferId: string) =>
    h.http.post(`${path(org)}/${transferId}/resend`).set('cookie', cookie);

  async function newOrg(): Promise<{ user: User; org: string }> {
    const user = await signUp(h);
    return { user, org: (await createOrg(h, user, { name: ORG_NAME })).id };
  }
  const inviteTransfer = (org: string, user: User, email = newEmail()) =>
    inviteOwnershipTransfer(h, { orgId: org, organizationName: ORG_NAME, owner: user, email });

  it('lời mời vừa tạo: emailSentAt null, có createdAt; gửi xong thì có emailSentAt', async () => {
    const { user, org } = await newOrg();
    const transfer = await inviteTransfer(org, user);
    expect(transfer.emailSentAt).toBeNull();
    expect(Math.abs(Date.now() - new Date(transfer.createdAt).getTime())).toBeLessThan(60_000);
    expect(await pendingOf(org, user)).toEqual(transfer);
    await deliverOwnershipTransfer(h, transfer.id);
    const sent = (await pendingOf(org, user))!;
    expect(sent.emailSentAt).not.toBeNull();
    expect(sent.createdAt).toBe(transfer.createdAt);
  });

  it('job gửi cũ đã chết → 204 no-store không cần xác nhận lại, đúng một job gửi mới còn sống, audit; không lời mời mới, không gửi lại email báo Owner', async () => {
    const { user, org } = await newOrg();
    const transfer = await inviteTransfer(org, user);
    const startedJobs = async () =>
      Number(
        (
          await h.db.pool.query(`SELECT count(*)::int AS n FROM pgboss.job WHERE name = $1 AND data->>'transferId' = $2`, [
            JobQueue.ORGANIZER_NOTIFY_OWNERSHIP_TRANSFER_STARTED,
            transfer.id,
          ])
        ).rows[0].n,
      );
    expect(await startedJobs()).toBe(1);
    await killJobs(TRANSFER_QUEUE, 'transferId', transfer.id);

    const res = await resendTransfer(org, user.cookie, transfer.id);
    expect(res.status, res.text).toBe(204);
    expect(res.headers['cache-control']).toBe('no-store');
    const jobs = await transferJobs(transfer.id);
    expect(jobs.map((job) => job.state)).toEqual(['failed', 'created']);
    expect(jobs[1]!.data).toEqual({ transferId: transfer.id });
    expect(await startedJobs()).toBe(1);
    expect(await pendingOf(org, user)).toEqual(transfer);
    const { rows } = await h.db.pool.query('SELECT id FROM ownership_transfers WHERE organization_id = $1', [org]);
    expect(rows).toEqual([{ id: transfer.id }]);
    expect(await auditActions(transfer.id)).toEqual([
      { action: 'ownership_transfer.invited', actor_user_id: user.userId },
      { action: 'ownership_transfer.email_resent', actor_user_id: user.userId },
    ]);
  });

  it('job gửi cũ còn sống → 204 nhưng không tạo job thứ hai, không ghi audit', async () => {
    const { user, org } = await newOrg();
    const transfer = await inviteTransfer(org, user);
    for (let i = 0; i < 3; i += 1) await resendTransfer(org, user.cookie, transfer.id).expect(204);
    expect(await transferJobs(transfer.id)).toHaveLength(1);
    expect((await auditActions(transfer.id)).map((row) => row.action)).toEqual(['ownership_transfer.invited']);
  });

  it('email đã gửi → 409 INVITATION_EMAIL_ALREADY_SENT, không xếp job, link trong email trước vẫn dùng được', async () => {
    const { user, org } = await newOrg();
    const transfer = await inviteTransfer(org, user);
    const token = await deliverOwnershipTransfer(h, transfer.id);
    expectError(await resendTransfer(org, user.cookie, transfer.id), 409, 'INVITATION_EMAIL_ALREADY_SENT');
    expect(await transferJobs(transfer.id)).toHaveLength(1);
    const preview = await h.http.post('/v1/ownership-transfers/preview').send({ token }).expect(200);
    expect(OwnershipTransferPreview.parse(preview.body).organizationName).toBe(ORG_NAME);
  });

  it('id lạ, sai dạng, lời mời đã hủy, đã bị lời mời mới thay, hết hạn hoặc của BTC khác → 404 NOT_FOUND, không xếp job', async () => {
    const { user, org } = await newOrg();
    expectError(await resendTransfer(org, user.cookie, randomUUID()), 404, 'NOT_FOUND');
    expectError(await resendTransfer(org, user.cookie, 'khong-phai-uuid'), 404, 'NOT_FOUND');

    const cancelled = await inviteTransfer(org, user);
    await h.http.post(`${path(org)}/cancel`).set('cookie', user.cookie).expect(204);
    expectError(await resendTransfer(org, user.cookie, cancelled.id), 404, 'NOT_FOUND');

    // Thẻ còn mở với lời mời cũ trong lúc lời mời đã được thay ở tab khác: id cũ không gửi lại cho người nhận mới.
    const replaced = await inviteTransfer(org, user);
    const current = await inviteTransfer(org, user);
    expectError(await resendTransfer(org, user.cookie, replaced.id), 404, 'NOT_FOUND');
    expect(await transferJobs(current.id)).toHaveLength(1);
    expect((await auditActions(current.id)).map((row) => row.action)).toEqual(['ownership_transfer.invited']);

    await asMigrator(`UPDATE ownership_transfers SET expires_at = now() - interval '1 second' WHERE id = $1`, [current.id]);
    expectError(await resendTransfer(org, user.cookie, current.id), 404, 'NOT_FOUND');
    for (const id of [cancelled.id, replaced.id, current.id]) expect(await transferJobs(id), id).toHaveLength(1);

    // Lời mời đang chờ của BTC khác: gọi qua BTC của mình → 404; gọi qua BTC kia → guard chặn.
    const other = await newOrg();
    const foreign = await inviteTransfer(other.org, other.user);
    expectError(await resendTransfer(org, user.cookie, foreign.id), 404, 'NOT_FOUND');
    expectError(await resendTransfer(other.org, user.cookie, foreign.id), 403, 'NOT_A_MEMBER');
    expect(await transferJobs(foreign.id)).toHaveLength(1);
  });

  it('Thành viên Sự kiện → 403 FORBIDDEN_ROLE; chưa đăng nhập → 401; không xếp job', async () => {
    const { user, org } = await newOrg();
    const transfer = await inviteTransfer(org, user);
    const event = await createEvent(org, user);
    const manager = await signUpEventMember(h, event, MANAGER);
    expectError(await resendTransfer(org, manager.cookie, transfer.id), 403, 'FORBIDDEN_ROLE');
    expectError(await h.http.post(`${path(org)}/${transfer.id}/resend`), 401, 'UNAUTHENTICATED');
    expect(await transferJobs(transfer.id)).toHaveLength(1);
  });
});

describe('worker: gửi lại sau khi email mời gửi lỗi', () => {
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

  const stateOf = async (queue: string, key: string, id: string) =>
    (await jobsOf(queue, key, id)).map((job) => job.state);

  it('lời mời Sự kiện: job đầu lỗi (chờ thử lại) → Owner bấm Gửi lại → vẫn đúng một job, job đó chạy ngay và gửi đúng một email, emailSentAt có, link trong email dùng được; gửi lại lần nữa → 409', async () => {
    const to = newEmail();
    workerEmail.failWith = new Error(`SMTP tạm hỏng khi gửi ${to}`);
    let invitation;
    try {
      invitation = await invite(to);
      await expect
        .poll(() => stateOf(EVENT_QUEUE, 'invitationId', invitation!.id), { timeout: 15_000, interval: 100 })
        .toEqual(['retry']);
    } finally {
      workerEmail.failWith = null;
    }
    expect((await pendingInvitations()).find((i) => i.id === invitation.id)!.emailSentAt).toBeNull();
    expect(workerEmail.sent.filter((m) => m.to === to)).toEqual([]);

    // Job cũ còn chờ thử lại (30 giây nữa mới tới lượt): gửi lại không tạo job thứ hai mà kéo chính job đó về chạy ngay.
    await resend(invitation.id).expect(204);
    expect(await eventJobs(invitation.id)).toHaveLength(1);
    await expect
      .poll(() => workerEmail.sent.filter((m) => m.to === to).length, { timeout: 15_000, interval: 100 })
      .toBe(1);
    await expect
      .poll(() => stateOf(EVENT_QUEUE, 'invitationId', invitation!.id), { timeout: 10_000, interval: 100 })
      .toEqual(['completed']);
    expect((await auditActions(invitation.id)).map((row) => row.action)).toEqual(['event_member.invited']);
    await expect
      .poll(async () => (await pendingInvitations()).find((i) => i.id === invitation!.id)?.emailSentAt ?? null, {
        timeout: 10_000,
        interval: 100,
      })
      .not.toBeNull();

    const token = tokenInEmail(workerEmail.sent.find((m) => m.to === to)!.text)!;
    const preview = await h.http.post('/v1/event-invitations/preview').send({ token }).expect(200);
    expect(EventInvitationPreview.parse(preview.body)).toMatchObject({ organizationName: ORG_NAME, eventName: draft.name });
    expectError(await resend(invitation.id), 409, 'INVITATION_EMAIL_ALREADY_SENT');
    expect(workerEmail.sent.filter((m) => m.to === to)).toHaveLength(1);
  });

  it('lời mời chuyển quyền Owner: job đầu lỗi → Gửi lại → vẫn đúng một job, worker gửi đúng một email mời, emailSentAt có, link dùng được', async () => {
    const user = await signUp(h);
    const org = (await createOrg(h, user, { name: ORG_NAME })).id;
    const to = newEmail();
    workerEmail.failWith = new Error(`SMTP tạm hỏng khi gửi ${to}`);
    let transfer;
    try {
      transfer = await inviteOwnershipTransfer(h, { orgId: org, organizationName: ORG_NAME, owner: user, email: to });
      await expect
        .poll(() => stateOf(TRANSFER_QUEUE, 'transferId', transfer!.id), { timeout: 15_000, interval: 100 })
        .toEqual(['retry']);
    } finally {
      workerEmail.failWith = null;
    }
    const path = `/v1/orgs/${org}/ownership-transfer`;
    await h.http.post(`${path}/${transfer.id}/resend`).set('cookie', user.cookie).expect(204);
    expect(await transferJobs(transfer.id)).toHaveLength(1);
    await expect
      .poll(() => workerEmail.sent.filter((m) => m.to === to).length, { timeout: 15_000, interval: 100 })
      .toBe(1);
    await expect
      .poll(
        async () =>
          OwnershipTransferResponse.parse((await h.http.get(path).set('cookie', user.cookie).expect(200)).body).transfer
            ?.emailSentAt ?? null,
        { timeout: 10_000, interval: 100 },
      )
      .not.toBeNull();
    const token = transferTokenInEmail(workerEmail.sent.find((m) => m.to === to)!.text)!;
    await h.http.post('/v1/ownership-transfers/preview').send({ token }).expect(200);
    expect(workerEmail.sent.filter((m) => m.to === to)).toHaveLength(1);
    expectError(
      await h.http.post(`${path}/${transfer.id}/resend`).set('cookie', user.cookie),
      409,
      'INVITATION_EMAIL_ALREADY_SENT',
    );
  });
});
