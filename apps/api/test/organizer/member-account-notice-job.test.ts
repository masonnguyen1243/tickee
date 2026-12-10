import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IDEMPOTENCY_KEY_HEADER, JobQueue, REAUTH_HEADER, ReauthGrant } from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EMAIL_TRANSPORT } from '../../src/platform/email/index.js';
import { BOSS, childJobId } from '../../src/platform/jobs/index.js';
import { WorkerModule } from '../../src/worker.module.js';
import { workerConfig } from '../helpers.js';
import { createHarness, FakeEmailTransport, signUp, TEST_PASSWORD, type Harness } from '../identity/harness.js';
import { createOrg } from './org-fixtures.js';

/*
 * Story 11.2 (AD-12): job `organizer.notify-member-account-changed` chạy trên worker thật. Owner tạo Tài khoản Thành viên
 * qua api → một job gốc (start_after +5 phút, test kéo về hiện tại) → đúng một job con mỗi Owner → đúng một email.
 */

const QUEUE = JobQueue.ORGANIZER_NOTIFY_MEMBER_ACCOUNT_CHANGED;

let h: Harness;
let worker: INestApplicationContext;
let workerEmail: FakeEmailTransport;

beforeAll(async () => {
  h = await createHarness();
  workerEmail = new FakeEmailTransport();
  const moduleRef = await Test.createTestingModule({ imports: [WorkerModule.forRoot(workerConfig())] })
    .overrideProvider(EMAIL_TRANSPORT)
    .useValue(workerEmail)
    .compile();
  worker = await moduleRef.init();
});
afterAll(async () => {
  await worker.close();
  await h.close();
});

describe('worker', () => {
  it('tạo qua api → job gốc, đúng một job con mỗi Owner, đúng một email, mọi job completed', async () => {
    const owner = await signUp(h);
    const org = await createOrg(h, owner, { name: `BTC email ${randomUUID().slice(0, 8)}` });
    const grant = await h.http
      .post('/v1/identity/reauth')
      .set('cookie', owner.cookie)
      .send({ password: TEST_PASSWORD, scope: 'member_accounts' });
    expect(grant.status, grant.text).toBe(200);
    const prefix = `p${randomUUID().replaceAll('-', '').slice(0, 10)}`;
    const res = await h.http
      .post(`/v1/orgs/${org.id}/member-accounts`)
      .set('cookie', owner.cookie)
      .set(IDEMPOTENCY_KEY_HEADER, randomUUID())
      .set(REAUTH_HEADER, ReauthGrant.parse(grant.body).reauthToken)
      .send({ name: 'an', prefix, displayName: 'An', password: TEST_PASSWORD, ownerAttested: true });
    expect(res.status, res.text).toBe(201);

    // Job gốc hẹn sau 5 phút: kéo về hiện tại để worker nhận ngay.
    await h.db.pool.query(
      `UPDATE pgboss.job SET start_after = now() WHERE name = $1 AND data->>'organizationId' = $2 AND state = 'created'`,
      [QUEUE, org.id],
    );
    const sent = () => workerEmail.sent.filter((m) => m.to === owner.email);
    await expect.poll(() => sent().length, { timeout: 15_000, interval: 100 }).toBe(1);
    expect(sent()[0]!.text).toContain(`${prefix}.an`);
    expect(sent()[0]!.text).not.toContain(TEST_PASSWORD);

    const boss = worker.get<PgBoss>(BOSS);
    const jobs = await boss.findJobs(QUEUE, { data: { organizationId: org.id } });
    const isChild = (j: (typeof jobs)[number]) => (j.data as { recipientUserId?: string }).recipientUserId !== undefined;
    const roots = jobs.filter((j) => !isChild(j));
    expect(roots).toHaveLength(1);
    expect(jobs.filter(isChild).map((j) => j.id)).toEqual([childJobId(roots[0]!.id, owner.userId)]);
    for (const job of jobs) {
      await expect.poll(async () => (await boss.getJobById(QUEUE, job.id))?.state, { timeout: 10_000 }).toBe('completed');
    }
    expect(sent()).toHaveLength(1);
  });
});
