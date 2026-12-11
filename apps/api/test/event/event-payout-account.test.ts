import { randomUUID } from 'node:crypto';
import { ErrorResponse, EventDetail, JobQueue, REAUTH_HEADER } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BOSS } from '../../src/platform/jobs/index.js';
import { createHarness, reauthToken, signUp, type Harness } from '../identity/harness.js';
import { uniquePhone } from '../helpers.js';
import { createOrg } from '../organizer/org-fixtures.js';
import { addEventMember, signUpMember } from '../support/event-members.js';

/*
 * Owner đổi tài khoản nhận tiền của Sự kiện (`PUT /v1/orgs/:orgId/events/:eventId/payout-account`): chỉ Owner, cần xác
 * nhận lại (tiêu cùng transaction), audit + một job gốc email chỉ khi giá trị đổi; lỗi 404 không tiêu xác nhận.
 */

const QUEUE = JobQueue.ORGANIZER_NOTIFY_EVENT_PAYOUT_CHANGED;
const START = '2026-11-16T07:00:00+07:00';
const END = '2026-11-16T17:00:00+07:00';

let h: Harness;
let owner: Awaited<ReturnType<typeof signUp>>;
/** Thành viên bộ `manager` của Sự kiện đang test (thêm lại ở mỗi `beforeEach`). */
let manager: Awaited<ReturnType<typeof signUp>>;
let ownerB: Awaited<ReturnType<typeof signUp>>;
let orgId: string;
let orgB: string;
let eventId: string;
let accountA: string;
let accountB: string;
let accountOfB: string;

async function insertAccount(org: string, user: string, last4: string, retired = false): Promise<string> {
  // Mỗi BTC chỉ một credential hiện hành: dùng lại nếu đã có.
  const existing = await h.db.orm.execute<{ id: string }>(
    sql`SELECT id FROM tingee_credentials WHERE organization_id = ${org} AND retired_at IS NULL`,
  );
  const cred =
    existing.rows.length > 0
      ? existing
      : await h.db.orm.execute<{ id: string }>(sql`
    INSERT INTO tingee_credentials (organization_id, client_id, secret_token_ciphertext, created_by)
    VALUES (${org}, ${`tg-client-${randomUUID()}`}, 'v1:AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA.AAAA', ${user})
    RETURNING id`);
  const { rows } = await h.db.orm.execute<{ id: string }>(sql`
    INSERT INTO payout_accounts
      (organization_id, tingee_credential_id, va_account_number, bank_bin, bank_name, account_type, account_last4,
       account_name, created_by, is_default, retired_at)
    VALUES (${org}, ${cred.rows[0]!.id}, ${`96000${last4}${randomUUID().slice(0, 3)}`}, '970422', 'MB Bank', 'personal-account',
      ${last4}, 'CLB CO VUA', ${user}, false, ${retired ? sql`now()` : null})
    RETURNING id`);
  return rows[0]!.id;
}

beforeAll(async () => {
  h = await createHarness();
  owner = await signUp(h);
  ownerB = await signUp(h);
  orgId = (await createOrg(h, owner, { name: 'CLB Chạy Bộ' })).id;
  // Story 11.1: chỉ Tài khoản Thành viên của BTC có quyền qua `event_members`.
  manager = await signUpMember(h, orgId);
  orgB = (await createOrg(h, ownerB, { name: 'BTC B' })).id;
  accountOfB = await insertAccount(orgB, ownerB.userId, '9999');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  const body = { name: `Giải chạy ${randomUUID().slice(0, 8)}`, startsAt: START, endsAt: END };
  eventId = EventDetail.parse((await h.http.post(`/v1/orgs/${orgId}/events`).set('cookie', owner.cookie).send(body).expect(201)).body).id;
  await addEventMember(h, { eventId, userId: manager.userId });
  accountA = await insertAccount(orgId, owner.userId, '1111');
  accountB = await insertAccount(orgId, owner.userId, '2222');
});

const put = async (
  body: unknown,
  opts: { cookie?: string; token?: string | null; event?: string; org?: string } = {},
) => {
  const token = opts.token === undefined ? await reauthToken(h, owner) : opts.token;
  let req = h.http
    .put(`/v1/orgs/${opts.org ?? orgId}/events/${opts.event ?? eventId}/payout-account`)
    .set('cookie', opts.cookie ?? owner.cookie);
  if (token !== null) req = req.set(REAUTH_HEADER, token);
  return req.send(body as object);
};
const errorOf = (res: { status: number; body: unknown }, status: number, code: string) => {
  expect(res.status).toBe(status);
  const { error } = ErrorResponse.parse(res.body);
  expect(error.code).toBe(code);
  return error;
};
const storedAccount = async () =>
  (await h.db.orm.execute<{ payout_account_id: string | null }>(sql`SELECT payout_account_id FROM events WHERE id = ${eventId}`))
    .rows[0]!.payout_account_id;
const jobs = async () => (await h.app.get<PgBoss>(BOSS).findJobs(QUEUE, { data: { eventId } })).map((j) => j.data);
const audits = async () =>
  (
    await h.db.orm.execute<{ changed_fields: string[]; actor_user_id: string }>(
      sql`SELECT changed_fields, actor_user_id FROM audit_events
          WHERE action = 'event.payout_account_changed' AND target_type = 'event' AND target_id = ${eventId}`,
    )
  ).rows;
/** Token dùng được sau lỗi: gọi lại lệnh hợp lệ với đúng token đó. */
async function tokenStillUsable(token: string): Promise<void> {
  expect((await put({ payoutAccountId: accountA }, { token })).status).toBe(200);
}

describe('PUT payout-account của Sự kiện', () => {
  it('Owner + xác nhận lại: đặt tài khoản B → 200, EventDetail.payoutAccount.id = B, một job gốc với previousAccountId null, nextAccountId B', async () => {
    const res = await put({ payoutAccountId: accountB });
    expect(res.status).toBe(200);
    expect(EventDetail.parse(res.body)).toMatchObject({
      id: eventId,
      payoutAccountId: accountB,
      payoutAccount: { id: accountB, bankName: 'MB Bank', accountLast4: '2222' },
    });
    expect(await storedAccount()).toBe(accountB);
    expect(await jobs()).toEqual([
      expect.objectContaining({
        organizationId: orgId,
        eventId,
        previousAccountId: null,
        nextAccountId: accountB,
        actorUserId: owner.userId,
      }),
    ]);
    expect(await audits()).toEqual([{ changed_fields: ['payout_account_id'], actor_user_id: owner.userId }]);
  });

  it('đặt null → payoutAccount null, payoutAccountId null, job với previousAccountId B, nextAccountId null', async () => {
    await put({ payoutAccountId: accountB }).then((r) => expect(r.status).toBe(200));
    const res = await put({ payoutAccountId: null });
    expect(res.status).toBe(200);
    expect(EventDetail.parse(res.body)).toMatchObject({ payoutAccountId: null, payoutAccount: null });
    expect(await storedAccount()).toBeNull();
    expect(await jobs()).toContainEqual(expect.objectContaining({ previousAccountId: accountB, nextAccountId: null }));
    expect(await jobs()).toHaveLength(2);
  });

  it('đặt lại đúng giá trị đang có → 200, không job, không audit, xác nhận lại vẫn bị tiêu', async () => {
    for (const value of [null, accountA]) {
      await h.db.orm.execute(sql`UPDATE events SET payout_account_id = ${value} WHERE id = ${eventId}`);
      const token = await reauthToken(h, owner);
      const res = await put({ payoutAccountId: value }, { token });
      expect(res.status).toBe(200);
      expect(EventDetail.parse(res.body).payoutAccountId).toBe(value);
      errorOf(await put({ payoutAccountId: value }, { token }), 403, 'REAUTH_REQUIRED');
    }
    expect(await jobs()).toEqual([]);
    expect(await audits()).toEqual([]);
  });

  it('Thành viên manager của chính Sự kiện → 403 FORBIDDEN_ROLE (quyền cấp BTC payout_account.manage); người ngoài → 403 NOT_A_MEMBER', async () => {
    // Story 11.1: Thành viên là Tài khoản Thành viên — không xác nhận lại được (`/identity/reauth` ngoài danh sách route
    // cho phép) và bị `MemberAccountGuard` chặn trước `PermissionGuard`, nên lỗi không kèm `details.permission`. Gửi token
    // của Owner để chắc lỗi đến từ quyền, không từ thiếu xác nhận lại.
    const error = errorOf(
      await put({ payoutAccountId: accountB }, { cookie: manager.cookie, token: await reauthToken(h, owner) }),
      403,
      'FORBIDDEN_ROLE',
    );
    expect(error.details).toBeNull();
    errorOf(await put({ payoutAccountId: accountB }, { cookie: ownerB.cookie, token: await reauthToken(h, ownerB) }), 403, 'NOT_A_MEMBER');
    expect(await storedAccount()).toBeNull();
    expect(await jobs()).toEqual([]);
    expect(await audits()).toEqual([]);
  });

  it('thiếu xác nhận lại → 403 REAUTH_REQUIRED, không đổi gì', async () => {
    const error = errorOf(await put({ payoutAccountId: accountB }, { token: null }), 403, 'REAUTH_REQUIRED');
    expect(error.details).toEqual({ method: 'password' });
    errorOf(await put({ payoutAccountId: accountB }, { token: 'khong-phai-token' }), 403, 'REAUTH_REQUIRED');
    expect(await storedAccount()).toBeNull();
    expect(await jobs()).toEqual([]);
    expect(await audits()).toEqual([]);
  });

  it('tài khoản đã hủy liên kết, id lạ, hoặc của BTC khác → 404 cùng mã với hủy liên kết tài khoản lạ; xác nhận lại còn dùng được', async () => {
    const retired = await insertAccount(orgId, owner.userId, '3333', true);
    const strangerToken = await reauthToken(h, owner);
    const unlinkStranger = await h.http
      .delete(`/v1/orgs/${orgId}/payout-account/${randomUUID()}`)
      .set('cookie', owner.cookie)
      .set(REAUTH_HEADER, strangerToken);
    const reference = errorOf(unlinkStranger, 404, 'NOT_FOUND');
    for (const id of [retired, randomUUID(), accountOfB]) {
      const token = await reauthToken(h, owner);
      const error = errorOf(await put({ payoutAccountId: id }, { token }), 404, 'NOT_FOUND');
      expect(error.message).toBe(reference.message);
      await tokenStillUsable(token);
      await h.db.orm.execute(sql`UPDATE events SET payout_account_id = NULL WHERE id = ${eventId}`);
    }
  });

  it('Sự kiện của BTC khác hoặc id sai dạng → 404 EVENT_NOT_FOUND (route quyền cấp BTC: guard không xét Sự kiện); xác nhận lại còn dùng được', async () => {
    const otherEvent = EventDetail.parse(
      (await h.http.post(`/v1/orgs/${orgB}/events`).set('cookie', ownerB.cookie).send({ name: 'Của B', startsAt: START, endsAt: END }).expect(201)).body,
    ).id;
    for (const event of [otherEvent, randomUUID(), 'khong-phai-uuid']) {
      const token = await reauthToken(h, owner);
      errorOf(await put({ payoutAccountId: accountA }, { token, event }), 404, 'EVENT_NOT_FOUND');
      await tokenStillUsable(token);
      await h.db.orm.execute(sql`UPDATE events SET payout_account_id = NULL WHERE id = ${eventId}`);
    }
    expect(
      (await h.db.orm.execute<{ payout_account_id: string | null }>(sql`SELECT payout_account_id FROM events WHERE id = ${otherEvent}`))
        .rows[0]!.payout_account_id,
    ).toBeNull();
  });

  it('body sai dạng → 400 VALIDATION_FAILED, không đổi gì', async () => {
    errorOf(await put({ payoutAccountId: 'abc' }), 400, 'VALIDATION_FAILED');
    errorOf(await put({}), 400, 'VALIDATION_FAILED');
    expect(await storedAccount()).toBeNull();
  });

  it('Đơn đã có link trước khi đổi giữ nguyên payout_account_id', async () => {
    await h.db.orm.execute(sql`UPDATE events SET payout_account_id = ${accountA} WHERE id = ${eventId}`);
    const buyer = await signUp(h);
    const { rows } = await h.db.orm.execute<{ id: string }>(sql`
      INSERT INTO orders (code, user_id, event_id, organization_id, status, total_amount, buyer_name, buyer_phone,
                          buyer_email, idempotency_key, expires_at, payout_account_id)
      VALUES ('TK' || upper(substr(translate(md5(random()::text), 'ail', '123'), 1, 8)), ${buyer.userId}, ${eventId}, ${orgId}, 'expired', 100000,
              'Người mua', '0912345678', 'nguoi-mua@vidu.vn', gen_random_uuid(), now(), ${accountA})
      RETURNING id`);
    expect((await put({ payoutAccountId: accountB })).status).toBe(200);
    const order = await h.db.orm.execute<{ payout_account_id: string }>(
      sql`SELECT payout_account_id FROM orders WHERE id = ${rows[0]!.id}`,
    );
    expect(order.rows[0]!.payout_account_id).toBe(accountA);
    expect(await storedAccount()).toBe(accountB);
  });

  it('Sự kiện đã hủy, Sự kiện bị khóa hay BTC bị khóa vẫn đổi được (có chủ đích)', async () => {
    await h.db.orm.execute(sql`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = ${eventId}`);
    expect((await put({ payoutAccountId: accountA })).status).toBe(200);
    await h.db.orm.execute(
      sql`UPDATE events SET status = 'published', cancelled_at = NULL, locked_at = now(), locked_by = '00000000-0000-4000-8000-000000000001', lock_reason = 'vi phạm' WHERE id = ${eventId}`,
    );
    expect((await put({ payoutAccountId: accountB })).status).toBe(200);
    expect(await storedAccount()).toBe(accountB);
    await h.db.orm.execute(
      sql`UPDATE organizations SET locked_at = now(), locked_by = '00000000-0000-4000-8000-000000000001', lock_reason = 'vi phạm' WHERE id = ${orgId}`,
    );
    try {
      expect((await put({ payoutAccountId: null })).status).toBe(200);
      expect(await storedAccount()).toBeNull();
    } finally {
      await h.db.orm.execute(sql`UPDATE organizations SET locked_at = NULL, locked_by = NULL, lock_reason = NULL WHERE id = ${orgId}`);
    }
  });
});
