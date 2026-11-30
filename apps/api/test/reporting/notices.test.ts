import { ErrorResponse, Role, StatusNoticeList, type StatusNotice } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { signUpPlatformAdmin } from '../admin/platform-admin.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';

/*
 * Story 2.5: `reporting.notices(scope)` qua `GET /v1/orgs/:orgId/notices` — banner Closed Beta cho Owner và Admin,
 * đổi theo thao tác của Quản trị Tingee. Story 2.6: banner tài khoản nhận tiền.
 */

let h: Harness;
let owner: Awaited<ReturnType<typeof signUp>>;
let admin: Awaited<ReturnType<typeof signUp>>;
let platformAdmin: Awaited<ReturnType<typeof signUpPlatformAdmin>>;
let orgId: string;

beforeAll(async () => {
  h = await createHarness();
  owner = await signUp(h);
  admin = await signUp(h);
  platformAdmin = await signUpPlatformAdmin(h);
});
beforeEach(async () => {
  orgId = (await h.http.post('/v1/orgs').set('cookie', owner.cookie).send({ name: 'CLB Cờ Vua' }).expect(201)).body
    .id as string;
  await h.db.orm.execute(
    sql`INSERT INTO members (organization_id, user_id, role) VALUES (${orgId}, ${admin.userId}, ${Role.ADMIN})`,
  );
});
afterAll(async () => {
  await h.close();
});

async function allNoticesOf(cookie: string, org = orgId): Promise<StatusNotice[]> {
  const res = await h.http.get(`/v1/orgs/${org}/notices`).set('cookie', cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return StatusNoticeList.parse(res.body);
}

/** Chỉ thông báo của trục Closed Beta (trục tài khoản nhận tiền kiểm riêng bên dưới). */
async function noticesOf(cookie: string, org = orgId): Promise<StatusNotice[]> {
  return (await allNoticesOf(cookie, org)).filter((n) => n.code.startsWith('CLOSED_BETA_'));
}

/** Credential Tingee hiện hành (Story 2.6), ghi thẳng DB: đã kết nối nhưng chưa chọn tài khoản. */
async function insertCredential(): Promise<string> {
  const result = await h.db.orm.execute<{ id: string }>(sql`
    INSERT INTO tingee_credentials (organization_id, client_id, secret_token_ciphertext, created_by)
    VALUES (${orgId}, 'tg-client-test', 'v1:AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA.AAAA', ${owner.userId})
    RETURNING id`);
  return result.rows[0]!.id;
}

/** Tài khoản nhận tiền hiện hành (Story 2.6), ghi thẳng DB. */
async function insertPayoutAccount(credentialId: string): Promise<void> {
  await h.db.orm.execute(sql`
    INSERT INTO payout_accounts
      (organization_id, tingee_credential_id, va_account_number, bank_bin, bank_name, account_type, account_last4,
       account_name, created_by)
    VALUES (${orgId}, ${credentialId}, '9600000001', '970422', 'MB Bank', 'personal-account', '0000', 'NGUYEN VAN A',
      ${owner.userId})`);
}

const closedBeta = (action: 'approve' | 'revoke') =>
  h.http.post(`/v1/admin/organizations/${orgId}/closed-beta/${action}`).set('cookie', platformAdmin.cookie).expect(204);

describe('GET /v1/orgs/:orgId/notices', () => {
  it('BTC mới: Owner và Admin cùng thấy CLOSED_BETA_PENDING (warning, không chặn, không đóng được)', async () => {
    for (const cookie of [owner.cookie, admin.cookie]) {
      expect(await noticesOf(cookie)).toEqual([
        {
          code: 'CLOSED_BETA_PENDING',
          severity: 'warning',
          blocking: false,
          dismissible: false,
          scope: 'organization',
          audience: ['owner', 'admin'],
          data: {},
          version: expect.any(String),
        },
      ]);
    }
  });

  it('Duyệt → hết banner; Thu hồi → CLOSED_BETA_REVOKED (danger, chặn bán, không đóng được); version đổi theo trạng thái', async () => {
    const [pending] = await noticesOf(owner.cookie);
    await closedBeta('approve');
    expect(await noticesOf(owner.cookie)).toEqual([]);
    expect(await noticesOf(admin.cookie)).toEqual([]);

    await closedBeta('revoke');
    const [revoked] = await noticesOf(admin.cookie);
    expect(revoked).toMatchObject({
      code: 'CLOSED_BETA_REVOKED',
      severity: 'danger',
      blocking: true,
      dismissible: false,
      scope: 'organization',
    });
    expect(revoked?.version).not.toBe(pending?.version);

    // Thu hồi rồi duyệt lại rồi thu hồi lần nữa: cùng mã nhưng version mới.
    await closedBeta('approve');
    await closedBeta('revoke');
    const [again] = await noticesOf(owner.cookie);
    expect(again?.code).toBe('CLOSED_BETA_REVOKED');
    expect(again?.version).not.toBe(revoked?.version);
  });

  it('tài khoản nhận tiền (Story 2.6): chưa có → NOT_LINKED (danger, chặn bán) xếp trên Chờ duyệt; kết nối key chưa chọn → vẫn NOT_LINKED; đã chọn → hết', async () => {
    for (const cookie of [owner.cookie, admin.cookie]) {
      const notices = await allNoticesOf(cookie);
      expect(notices.map((n) => n.code)).toEqual(['PAYOUT_ACCOUNT_NOT_LINKED', 'CLOSED_BETA_PENDING']);
      expect(notices[0]).toMatchObject({
        severity: 'danger',
        blocking: true,
        dismissible: false,
        scope: 'organization',
        audience: ['owner', 'admin'],
        data: {},
      });
    }
    const [notLinked] = await allNoticesOf(owner.cookie);

    const credentialId = await insertCredential();
    const [connected] = await allNoticesOf(owner.cookie);
    expect(connected).toEqual(notLinked);

    await insertPayoutAccount(credentialId);
    expect((await allNoticesOf(owner.cookie)).map((n) => n.code)).toEqual(['CLOSED_BETA_PENDING']);
    expect((await allNoticesOf(admin.cookie)).map((n) => n.code)).toEqual(['CLOSED_BETA_PENDING']);
    await closedBeta('approve');
    expect(await allNoticesOf(admin.cookie)).toEqual([]);

    // Tài khoản hiện hành bị thay (Story 2.13) mà chưa có tài khoản mới: NOT_LINKED quay lại với version mới.
    await h.db.orm.execute(sql`UPDATE payout_accounts SET retired_at = now() WHERE organization_id = ${orgId}`);
    const [again] = await allNoticesOf(owner.cookie);
    expect(again?.code).toBe('PAYOUT_ACCOUNT_NOT_LINKED');
    expect(again?.version).not.toBe(notLinked?.version);
  });

  it('Story 7.4: BTC bị khóa → ORGANIZATION_LOCKED đứng đầu; mỗi Sự kiện không nháp bị khóa → một EVENT_LOCKED (khóa trước đứng trước); kèm lý do; mở khóa → hết', async () => {
    const event = async (name: string) => {
      const res = await h.http
        .post(`/v1/orgs/${orgId}/events`)
        .set('cookie', owner.cookie)
        .send({ name, startsAt: '2099-11-16T07:00:00+07:00', endsAt: '2099-11-16T17:00:00+07:00' })
        .expect(201);
      await h.db.orm.execute(sql`UPDATE events SET status = 'published' WHERE id = ${res.body.id as string}`);
      return res.body as { id: string; name: string };
    };
    const first = await event('Giải chạy sáng');
    const second = await event('Giải chạy tối');
    const lock = (table: 'events' | 'organizations', id: string, reason: string, at: string) =>
      h.db.pool.query(
        `UPDATE ${table} SET locked_at = $3::timestamptz, locked_by = $4, lock_reason = $2 WHERE id = $1`,
        [id, reason, at, platformAdmin.userId],
      );
    await lock('events', second.id, 'Lý do khóa tối', '2026-11-29T01:00:00Z');
    await lock('events', first.id, 'Lý do khóa sáng', '2026-11-29T02:00:00Z');
    await lock('organizations', orgId, 'Lý do khóa BTC', '2026-11-29T03:00:00Z');

    const base = { severity: 'danger', blocking: true, dismissible: false, audience: ['owner', 'admin'] };
    for (const cookie of [owner.cookie, admin.cookie]) {
      const notices = await allNoticesOf(cookie);
      expect(notices.slice(0, 3)).toEqual([
        { ...base, code: 'ORGANIZATION_LOCKED', scope: 'organization', data: { reason: 'Lý do khóa BTC' }, version: '2026-11-29T03:00:00.000Z' },
        {
          ...base,
          code: 'EVENT_LOCKED',
          scope: 'event',
          data: { eventId: second.id, eventName: second.name, reason: 'Lý do khóa tối' },
          version: '2026-11-29T01:00:00.000Z',
        },
        {
          ...base,
          code: 'EVENT_LOCKED',
          scope: 'event',
          data: { eventId: first.id, eventName: first.name, reason: 'Lý do khóa sáng' },
          version: '2026-11-29T02:00:00.000Z',
        },
      ]);
      expect(notices.slice(3).map((n) => n.code)).toEqual(['PAYOUT_ACCOUNT_NOT_LINKED', 'CLOSED_BETA_PENDING']);
    }

    for (const [table, id] of [['events', first.id], ['events', second.id], ['organizations', orgId]] as const) {
      await h.db.pool.query(`UPDATE ${table} SET locked_at = NULL, locked_by = NULL, lock_reason = NULL WHERE id = $1`, [id]);
    }
    expect((await allNoticesOf(owner.cookie)).map((n) => n.code)).toEqual(['PAYOUT_ACCOUNT_NOT_LINKED', 'CLOSED_BETA_PENDING']);
  });

  it('Story 7.4 Quyết định 7: Sự kiện bị khóa đã hủy hay đã kết thúc không có EVENT_LOCKED; Sự kiện bị khóa còn bán thì có', async () => {
    const event = async (name: string, set: string) => {
      const res = await h.http
        .post(`/v1/orgs/${orgId}/events`)
        .set('cookie', owner.cookie)
        .send({ name, startsAt: '2099-11-16T07:00:00+07:00', endsAt: '2099-11-16T17:00:00+07:00' })
        .expect(201);
      const id = res.body.id as string;
      await h.db.pool.query(
        `UPDATE events SET ${set}, locked_at = now(), locked_by = $2, lock_reason = 'Kiểm Quyết định 7' WHERE id = $1`,
        [id, platformAdmin.userId],
      );
      return id;
    };
    const onSale = await event('Còn bán', "status = 'published'");
    await event('Đã hủy', "status = 'cancelled'");
    await event(
      'Đã kết thúc',
      "status = 'published', starts_at = now() - interval '3 hours', ends_at = now() - interval '1 hour', effective_end_at = now() - interval '1 hour'",
    );
    const locked = (await allNoticesOf(owner.cookie)).filter((n) => n.code === 'EVENT_LOCKED');
    expect(locked.map((n) => n.data.eventId)).toEqual([onSale]);
  });

  it('không là thành viên → 403 NOT_A_MEMBER', async () => {
    const outsider = await signUp(h);
    const res = await h.http.get(`/v1/orgs/${orgId}/notices`).set('cookie', outsider.cookie);
    expect(res.status).toBe(403);
    expect(ErrorResponse.parse(res.body).error.code).toBe('NOT_A_MEMBER');
  });
});
