import { createHash } from 'node:crypto';
import {
  AcceptedOwnershipTransfer,
  ErrorResponse,
  JobQueue,
  MembershipList,
  Organization,
  OWNERSHIP_TRANSFER_DAILY_LIMIT,
  OwnershipTransferPreview,
  OwnershipTransferResponse,
  Permission,
  REAUTH_HEADER,
} from '@tickee/contracts';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Database } from '../../src/platform/db/index.js';
import { migrationDatabaseUrl } from '../helpers.js';
import { createHarness, newEmail, reauthToken, signUp, signUpPhoneOnly, type Harness } from '../identity/harness.js';
import { inviteByEmail } from '../support/event-invitations.js';
import { addEventMember, MANAGER, signUpEventMember } from '../support/event-members.js';
import {
  deliverOwnershipTransfer,
  inviteOwnershipTransfer,
  inviteOwnershipTransferWithToken,
} from '../support/ownership-transfers.js';
import { createDraftEvent, createOrg } from './org-fixtures.js';

/*
 * Story 10.5-a: chuyển quyền Owner theo email người nhận. Phủ từng dòng I/O Matrix: mời (xác nhận lại, tên BTC, chính
 * mình, mời lại, hạn mức), xem và hủy lời mời đang chờ, không phải Owner, xem trước, bốn trạng thái link, nhận (sai email,
 * thành công, đang là Thành viên Sự kiện, song song, người mời không còn là Owner), Owner cũ sau khi chuyển, Google Sheets
 * của Owner cũ. Job email ở `ownership-transfer-job.test.ts`.
 */

type User = Awaited<ReturnType<typeof signUp>>;

const ORG_NAME = 'BTC Chuyển Quyền Bí Mật';

let h: Harness;

beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

const errorOf = (res: Response) => ErrorResponse.parse(res.body).error;
function expectError(res: Response, status: number, code: string) {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  expect(errorOf(res).code).toBe(code);
}

/** Một BTC mới với Owner mới: mỗi ca đổi Owner dùng BTC riêng. */
async function newOrg(name = ORG_NAME): Promise<{ owner: User; orgId: string }> {
  const owner = await signUp(h);
  return { owner, orgId: (await createOrg(h, owner, { name })).id };
}

const path = (orgId: string) => `/v1/orgs/${orgId}/ownership-transfer`;
const postInvite = async (orgId: string, user: { cookie: string }, body: object, token?: string | null) => {
  const reauth = token === undefined ? await reauthToken(h, user) : token;
  const req = h.http.post(path(orgId)).set('cookie', user.cookie);
  return (reauth === null ? req : req.set(REAUTH_HEADER, reauth)).send(body);
};
const invite = (orgId: string, owner: User, email: string, organizationName = ORG_NAME) =>
  inviteOwnershipTransferWithToken(h, { orgId, organizationName, owner, email });
const pendingOf = async (orgId: string, owner: User) =>
  OwnershipTransferResponse.parse((await h.http.get(path(orgId)).set('cookie', owner.cookie).expect(200)).body).transfer;
const preview = (token: string, cookie?: string) => {
  const req = h.http.post('/v1/ownership-transfers/preview');
  return (cookie ? req.set('cookie', cookie) : req).send({ token });
};
const accept = (token: string, cookie: string) =>
  h.http.post('/v1/ownership-transfers/accept').set('cookie', cookie).send({ token });

async function transferRow(id: string) {
  const { rows } = await h.db.pool.query<{
    email: string;
    token_hash: string | null;
    accepted_at: Date | null;
    accepted_by: string | null;
    revoked_at: Date | null;
    invited_by: string;
    ttl_days: number;
  }>(
    `SELECT email, token_hash, accepted_at, accepted_by, revoked_at, invited_by,
            round(extract(epoch FROM expires_at - created_at) / 86400)::int AS ttl_days
       FROM ownership_transfers WHERE id = $1`,
    [id],
  );
  return rows[0]!;
}

const transferCount = async (orgId: string) =>
  Number((await h.db.pool.query('SELECT count(*)::int AS n FROM ownership_transfers WHERE organization_id = $1', [orgId])).rows[0].n);

const memberRows = async (orgId: string) =>
  (await h.db.pool.query<{ user_id: string; role: string }>('SELECT user_id, role FROM members WHERE organization_id = $1', [orgId]))
    .rows;

const eventMemberRows = async (orgId: string, userId: string) =>
  (
    await h.db.pool.query<{ event_id: string; status: string }>(
      'SELECT event_id, status FROM event_members WHERE organization_id = $1 AND user_id = $2',
      [orgId, userId],
    )
  ).rows;

async function audits(targetId: string) {
  const { rows } = await h.db.pool.query<{
    action: string;
    actor_user_id: string | null;
    organization_id: string | null;
    target_type: string;
  }>('SELECT action, actor_user_id, organization_id, target_type FROM audit_events WHERE target_id = $1 ORDER BY id', [
    targetId,
  ]);
  return rows;
}

/** `expires_at`, `created_at` bị chặn UPDATE với `tickee_app`: đẩy mốc bằng role migrator. */
async function asMigrator(statement: string, params: unknown[]): Promise<void> {
  const migrator = new Database({ connectionString: migrationDatabaseUrl(), max: 1 });
  try {
    await migrator.pool.query(statement, params);
  } finally {
    await migrator.close();
  }
}

const reauthUsedAt = async (token: string) =>
  (
    await h.db.pool.query<{ used_at: Date | null }>('SELECT used_at FROM reauth_grants WHERE token_hash = $1', [
      createHash('sha256').update(token, 'utf8').digest('hex'),
    ])
  ).rows[0]!.used_at;

async function connectSheet(orgId: string, eventId: string, grantedBy: string): Promise<string> {
  const { rows } = await h.db.pool.query<{ id: string }>(
    `INSERT INTO sheet_connections (organization_id, event_id, granted_by_user_id, status, refresh_token)
     VALUES ($1, $2, $3, 'active', 'v1:khong-dung') RETURNING id`,
    [orgId, eventId, grantedBy],
  );
  return rows[0]!.id;
}

const sheetOf = async (id: string) =>
  (
    await h.db.pool.query<{ status: string; last_error_code: string | null }>(
      'SELECT status, last_error_code FROM sheet_connections WHERE id = $1',
      [id],
    )
  ).rows[0]!;

describe('Owner mời chuyển quyền', () => {
  it('mời → 201, dòng ownership_transfers hạn 7 ngày chưa có token, job chỉ mang id, audit không có email; Owner vẫn là Owner', async () => {
    const { owner, orgId } = await newOrg();
    const email = newEmail();
    expect(await pendingOf(orgId, owner)).toBeNull();

    const res = await postInvite(orgId, owner, { email: `  ${email.toUpperCase()} `, organizationName: ORG_NAME });
    expect(res.status, res.text).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    const { transfer } = OwnershipTransferResponse.parse(res.body);
    expect(transfer).toMatchObject({ email });
    expect(JSON.stringify(res.body)).not.toMatch(/token/i);

    expect(await transferRow(transfer!.id)).toMatchObject({
      email,
      token_hash: null,
      accepted_at: null,
      revoked_at: null,
      invited_by: owner.userId,
      ttl_days: 7,
    });
    const { rows: jobs } = await h.db.pool.query<{ data: unknown }>(
      `SELECT data FROM pgboss.job WHERE name = $1 AND data->>'transferId' = $2`,
      [JobQueue.ORGANIZER_SEND_OWNERSHIP_TRANSFER_INVITATION, transfer!.id],
    );
    expect(jobs.map((job) => job.data)).toEqual([{ transferId: transfer!.id }]);
    // Cùng transaction: job báo chính Owner đang mời, cũng chỉ mang id.
    const { rows: notices } = await h.db.pool.query<{ data: unknown }>(
      `SELECT data FROM pgboss.job WHERE name = $1 AND data->>'transferId' = $2`,
      [JobQueue.ORGANIZER_NOTIFY_OWNERSHIP_TRANSFER_STARTED, transfer!.id],
    );
    expect(notices.map((job) => job.data)).toEqual([{ transferId: transfer!.id }]);
    expect(await audits(transfer!.id)).toEqual([
      {
        action: 'ownership_transfer.invited',
        actor_user_id: owner.userId,
        organization_id: orgId,
        target_type: 'ownership_transfer',
      },
    ]);
    const { rows: leaks } = await h.db.pool.query(
      `SELECT 1 FROM audit_events WHERE organization_id = $1 AND row_to_json(audit_events)::text LIKE $2`,
      [orgId, `%${email.split('@')[0]}%`],
    );
    expect(leaks).toEqual([]);

    // Lời mời đang chờ: Owner xem được, và mọi quyền Owner còn nguyên.
    expect(await pendingOf(orgId, owner)).toEqual(transfer);
    expect(await memberRows(orgId)).toEqual([{ user_id: owner.userId, role: 'owner' }]);
    await h.http.get(`/v1/orgs/${orgId}`).set('cookie', owner.cookie).expect(200);
    await h.http.get(`/v1/orgs/${orgId}/members`).set('cookie', owner.cookie).expect(200);
    await createDraftEvent(h, orgId, owner);
  });

  it('thiếu, sai hoặc đã dùng x-reauth-token → 403 REAUTH_REQUIRED, không ghi', async () => {
    const { owner, orgId } = await newOrg();
    const body = { email: newEmail(), organizationName: ORG_NAME };
    expectError(await postInvite(orgId, owner, body, null), 403, 'REAUTH_REQUIRED');
    expectError(await postInvite(orgId, owner, body, 'khong-phai-token'), 403, 'REAUTH_REQUIRED');
    expect(await transferCount(orgId)).toBe(0);

    const token = await reauthToken(h, owner);
    expect((await postInvite(orgId, owner, body, token)).status).toBe(201);
    expectError(await postInvite(orgId, owner, { ...body, email: newEmail() }, token), 403, 'REAUTH_REQUIRED');
    expect(await transferCount(orgId)).toBe(1);
  });

  it('tên BTC gõ lại sai → 422 OWNERSHIP_TRANSFER_NAME_MISMATCH, lần xác nhận lại chưa bị tiêu; khoảng trắng hai đầu và dạng Unicode tổ hợp vẫn khớp', async () => {
    const { owner, orgId } = await newOrg();
    const token = await reauthToken(h, owner);
    for (const organizationName of ['BTC khác', ORG_NAME.toLowerCase(), `${ORG_NAME} 2`]) {
      expectError(await postInvite(orgId, owner, { email: newEmail(), organizationName }, token), 422, 'OWNERSHIP_TRANSFER_NAME_MISMATCH');
    }
    expect(await transferCount(orgId)).toBe(0);
    expect(await reauthUsedAt(token)).toBeNull();

    const typed = `  ${ORG_NAME.normalize('NFD')}  `;
    expect(typed.trim()).not.toBe(ORG_NAME);
    expect((await postInvite(orgId, owner, { email: newEmail(), organizationName: typed }, token)).status).toBe(201);
    expect(await reauthUsedAt(token)).toBeInstanceOf(Date);
  });

  it('body sai → 400 VALIDATION_FAILED; email của chính Owner → 409 OWNERSHIP_TRANSFER_SELF; không ghi, không tốn lần xác nhận', async () => {
    const { owner, orgId } = await newOrg();
    const token = await reauthToken(h, owner);
    expectError(await postInvite(orgId, owner, { email: 'khong-phai-email', organizationName: ORG_NAME }, token), 400, 'VALIDATION_FAILED');
    expectError(await postInvite(orgId, owner, { email: newEmail() }, token), 400, 'VALIDATION_FAILED');
    expectError(
      await postInvite(orgId, owner, { email: owner.email.toUpperCase(), organizationName: ORG_NAME }, token),
      409,
      'OWNERSHIP_TRANSFER_SELF',
    );
    expect(await transferCount(orgId)).toBe(0);
    expect(await reauthUsedAt(token)).toBeNull();
  });

  it('mời lại → lời mời cũ revoked_at, lời mời mới thay; link cũ hết dùng (409 CANCELLED), link mới dùng được', async () => {
    const { owner, orgId } = await newOrg();
    const first = await invite(orgId, owner, newEmail());
    const second = await invite(orgId, owner, newEmail());

    expect((await transferRow(first.transfer.id)).revoked_at).toBeInstanceOf(Date);
    expect((await transferRow(second.transfer.id)).revoked_at).toBeNull();
    expect((await audits(first.transfer.id)).map((row) => row.action)).toEqual([
      'ownership_transfer.invited',
      'ownership_transfer.cancelled',
    ]);
    // `second.transfer` là bản lúc mời (email chưa gửi); helper đã chạy job gửi nên bản đọc lại có `emailSentAt`.
    expect(await pendingOf(orgId, owner)).toEqual({ ...second.transfer, emailSentAt: expect.any(String) });
    expectError(await preview(first.token), 409, 'OWNERSHIP_TRANSFER_CANCELLED');
    await preview(second.token).expect(200);
    // Job của lời mời cũ chạy muộn không gửi gì.
    await expect(deliverOwnershipTransfer(h, first.transfer.id)).rejects.toThrow(/skipped/);
  });

  it(`quá ${OWNERSHIP_TRANSFER_DAILY_LIMIT} lời mời trong 24 giờ ở một BTC → 429 OWNERSHIP_TRANSFER_LIMIT_REACHED, không ghi; lời mời cũ hơn 24 giờ không tính`, async () => {
    const { owner, orgId } = await newOrg();
    for (let i = 0; i < OWNERSHIP_TRANSFER_DAILY_LIMIT; i += 1) {
      await inviteOwnershipTransfer(h, { orgId, organizationName: ORG_NAME, owner, email: newEmail() });
    }
    const last = await pendingOf(orgId, owner);
    const token = await reauthToken(h, owner);
    expectError(await postInvite(orgId, owner, { email: newEmail(), organizationName: ORG_NAME }, token), 429, 'OWNERSHIP_TRANSFER_LIMIT_REACHED');
    expect(await transferCount(orgId)).toBe(OWNERSHIP_TRANSFER_DAILY_LIMIT);
    expect(await reauthUsedAt(token)).toBeNull();
    // Lời mời đang chờ giữ nguyên.
    expect(await pendingOf(orgId, owner)).toEqual(last);

    await asMigrator(
      `UPDATE ownership_transfers SET created_at = now() - interval '25 hours'
        WHERE id = (SELECT id FROM ownership_transfers WHERE organization_id = $1 ORDER BY id LIMIT 1)`,
      [orgId],
    );
    expect((await postInvite(orgId, owner, { email: newEmail(), organizationName: ORG_NAME }, token)).status).toBe(201);
    // BTC khác không bị ảnh hưởng.
    const other = await newOrg();
    await inviteOwnershipTransfer(h, { orgId: other.orgId, organizationName: ORG_NAME, owner: other.owner, email: newEmail() });
  });

  it('hủy → 204, link hết dùng, audit ownership_transfer.cancelled; không có lời mời đang chờ → 204, không ghi', async () => {
    const { owner, orgId } = await newOrg();
    const { transfer, token } = await invite(orgId, owner, newEmail());

    const res = await h.http.post(`${path(orgId)}/cancel`).set('cookie', owner.cookie);
    expect(res.status, res.text).toBe(204);
    expect((await transferRow(transfer.id)).revoked_at).toBeInstanceOf(Date);
    expect(await pendingOf(orgId, owner)).toBeNull();
    expectError(await preview(token), 409, 'OWNERSHIP_TRANSFER_CANCELLED');
    const invitee = await signUp(h, transfer.email);
    expectError(await accept(token, invitee.cookie), 409, 'OWNERSHIP_TRANSFER_CANCELLED');
    expect(await memberRows(orgId)).toEqual([{ user_id: owner.userId, role: 'owner' }]);

    await h.http.post(`${path(orgId)}/cancel`).set('cookie', owner.cookie).expect(204);
    expect((await audits(transfer.id)).map((row) => row.action)).toEqual([
      'ownership_transfer.invited',
      'ownership_transfer.cancelled',
    ]);
    const { rows } = await h.db.pool.query(
      `SELECT 1 FROM audit_events WHERE organization_id = $1 AND action = 'ownership_transfer.cancelled'`,
      [orgId],
    );
    expect(rows).toHaveLength(1);
  });

  it('không phải Owner: Thành viên Sự kiện bộ manager gọi ba route → 403 FORBIDDEN_ROLE; người ngoài → 403 NOT_A_MEMBER; chưa đăng nhập → 401', async () => {
    const { owner, orgId } = await newOrg();
    const eventId = await createDraftEvent(h, orgId, owner);
    const manager = await signUpEventMember(h, eventId, MANAGER);
    const outsider = await signUp(h);
    const body = { email: newEmail(), organizationName: ORG_NAME };
    // Tài khoản Thành viên không xác nhận lại được (`MemberAccountGuard`): gửi không kèm token xác nhận lại.
    const calls = async (user: { cookie: string }) => [
      await h.http.get(path(orgId)).set('cookie', user.cookie),
      await postInvite(orgId, user, body, user === manager ? null : undefined),
      await h.http.post(`${path(orgId)}/cancel`).set('cookie', user.cookie),
    ];
    // Story 11.1: `MemberAccountGuard` chặn trước `PermissionGuard`, không kèm `details`.
    for (const res of await calls(manager)) expectError(res, 403, 'FORBIDDEN_ROLE');
    for (const res of await calls(outsider)) expectError(res, 403, 'NOT_A_MEMBER');
    expectError(await h.http.get(path(orgId)), 401, 'UNAUTHENTICATED');
    expect(await transferCount(orgId)).toBe(0);
  });
});

describe('xem trước', () => {
  it('token còn hiệu lực: tên BTC, email đã che, emailMatches null khi ẩn danh, true/false theo tài khoản; no-store', async () => {
    const { owner, orgId } = await newOrg();
    const invitee = await signUp(h);
    const { token } = await invite(orgId, owner, invitee.email);
    const masked = `${invitee.email[0]}***@vidu.vn`;

    const anonymous = await preview(token).expect(200);
    expect(anonymous.headers['cache-control']).toBe('no-store');
    expect(OwnershipTransferPreview.parse(anonymous.body)).toEqual({
      organizationName: ORG_NAME,
      maskedEmail: masked,
      emailMatches: null,
    });
    expect(JSON.stringify(anonymous.body)).not.toContain(invitee.email);
    expect(OwnershipTransferPreview.parse((await preview(token, invitee.cookie).expect(200)).body).emailMatches).toBe(true);
    expect(OwnershipTransferPreview.parse((await preview(token, owner.cookie).expect(200)).body).emailMatches).toBe(false);
    const phoneOnly = await signUpPhoneOnly(h);
    expect(OwnershipTransferPreview.parse((await preview(token, phoneOnly.cookie).expect(200)).body).emailMatches).toBe(false);
  });

  it('bốn trạng thái link, mỗi trường hợp một mã, ở cả xem trước và nhận; câu báo lỗi không nêu tên BTC hay email; không đổi gì', async () => {
    const { owner, orgId } = await newOrg();
    const invitee = await signUp(h);

    // Sai: token không khớp lời mời nào (kể cả sai dạng).
    for (const token of ['A'.repeat(22), 'không phải token', 'x']) {
      expectError(await preview(token), 404, 'OWNERSHIP_TRANSFER_INVALID');
      expectError(await accept(token, invitee.cookie), 404, 'OWNERSHIP_TRANSFER_INVALID');
    }
    expectError(await h.http.post('/v1/ownership-transfers/preview').send({}), 400, 'VALIDATION_FAILED');

    // Hết hạn.
    const expired = await invite(orgId, owner, invitee.email);
    await asMigrator(`UPDATE ownership_transfers SET expires_at = now() - interval '1 second' WHERE id = $1`, [expired.transfer.id]);
    expect(await pendingOf(orgId, owner)).toBeNull();
    const expiredPreview = await preview(expired.token);
    expectError(expiredPreview, 410, 'OWNERSHIP_TRANSFER_EXPIRED');
    expect(expiredPreview.headers['cache-control']).toBe('no-store');
    expectError(await accept(expired.token, invitee.cookie), 410, 'OWNERSHIP_TRANSFER_EXPIRED');

    // Đã hủy vì bị lời mời mới thay.
    const fresh = await invite(orgId, owner, invitee.email);
    expectError(await preview(expired.token), 409, 'OWNERSHIP_TRANSFER_CANCELLED');
    expectError(await accept(expired.token, invitee.cookie), 409, 'OWNERSHIP_TRANSFER_CANCELLED');
    expect(await memberRows(orgId)).toEqual([{ user_id: owner.userId, role: 'owner' }]);

    // Đã dùng.
    await accept(fresh.token, invitee.cookie).expect(200);
    const used = await preview(fresh.token);
    expectError(used, 409, 'OWNERSHIP_TRANSFER_USED');
    expectError(await accept(fresh.token, invitee.cookie), 409, 'OWNERSHIP_TRANSFER_USED');
    expect(await memberRows(orgId)).toEqual([{ user_id: invitee.userId, role: 'owner' }]);

    for (const res of [expiredPreview, used]) {
      expect(res.text).not.toContain(ORG_NAME);
      expect(res.text).not.toContain(invitee.email.split('@')[0]);
    }
  });
});

describe('nhận quyền Owner', () => {
  it('chưa đăng nhập → 401; tài khoản email khác hoặc không có email → 409 OWNERSHIP_TRANSFER_EMAIL_MISMATCH kèm maskedEmail, không đổi gì', async () => {
    const { owner, orgId } = await newOrg();
    const email = newEmail();
    const { transfer, token } = await invite(orgId, owner, email);

    expectError(await h.http.post('/v1/ownership-transfers/accept').send({ token }), 401, 'UNAUTHENTICATED');
    const stranger = await signUp(h);
    const phoneOnly = await signUpPhoneOnly(h);
    for (const user of [stranger, phoneOnly, owner]) {
      const res = await accept(token, user.cookie);
      expectError(res, 409, 'OWNERSHIP_TRANSFER_EMAIL_MISMATCH');
      expect(errorOf(res).details).toEqual({ maskedEmail: `${email[0]}***@vidu.vn` });
      expect(res.text).not.toContain(email);
    }
    expect(await memberRows(orgId)).toEqual([{ user_id: owner.userId, role: 'owner' }]);
    expect(await transferRow(transfer.id)).toMatchObject({ accepted_at: null, accepted_by: null, revoked_at: null });
    await preview(token).expect(200);
  });

  it('tài khoản có đúng email → 200 { organizationId }; đúng một Owner là người nhận; lời mời accepted; audit; job email; Owner cũ 403 NOT_A_MEMBER ở route BTC và route Sự kiện; Owner mới gọi được route Owner', async () => {
    const { owner, orgId } = await newOrg();
    const eventId = await createDraftEvent(h, orgId, owner);
    const before = Organization.parse((await h.http.get(`/v1/orgs/${orgId}`).set('cookie', owner.cookie).expect(200)).body);
    const invitee = await signUp(h);
    const { transfer, token } = await invite(orgId, owner, invitee.email);

    const res = await accept(token, invitee.cookie);
    expect(res.status, res.text).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(AcceptedOwnershipTransfer.parse(res.body)).toEqual({ organizationId: orgId });

    expect(await memberRows(orgId)).toEqual([{ user_id: invitee.userId, role: 'owner' }]);
    expect(await eventMemberRows(orgId, owner.userId)).toEqual([]);
    const row = await transferRow(transfer.id);
    expect(row).toMatchObject({ accepted_by: invitee.userId, revoked_at: null });
    expect(row.accepted_at).toBeInstanceOf(Date);
    expect(await audits(invitee.userId)).toEqual([
      {
        action: 'member.ownership_transferred',
        actor_user_id: invitee.userId,
        organization_id: orgId,
        target_type: 'user',
      },
    ]);
    const { rows: jobs } = await h.db.pool.query<{ data: unknown }>(
      `SELECT data FROM pgboss.job WHERE name = $1 AND data->>'organizationId' = $2`,
      [JobQueue.ORGANIZER_NOTIFY_OWNERSHIP_TRANSFERRED, orgId],
    );
    expect(jobs.map((job) => job.data)).toEqual([
      { organizationId: orgId, previousOwnerUserId: owner.userId, newOwnerUserId: invitee.userId },
    ]);

    // Owner cũ: request kế tiếp ở BTC và ở Sự kiện của BTC.
    for (const url of [
      `/v1/orgs/${orgId}`,
      `/v1/orgs/${orgId}/members`,
      path(orgId),
      `/v1/orgs/${orgId}/events`,
      `/v1/orgs/${orgId}/events/${eventId}`,
      `/v1/orgs/${orgId}/events/${eventId}/members`,
    ]) {
      expectError(await h.http.get(url).set('cookie', owner.cookie), 403, 'NOT_A_MEMBER');
    }
    expectError(await postInvite(orgId, owner, { email: newEmail(), organizationName: ORG_NAME }), 403, 'NOT_A_MEMBER');
    const oldMemberships = MembershipList.parse((await h.http.get('/v1/me/memberships').set('cookie', owner.cookie).expect(200)).body);
    expect(oldMemberships).toEqual({ organizations: [], events: [] });

    // Owner mới: mọi route Owner, kể cả chuyển quyền tiếp.
    const after = Organization.parse((await h.http.get(`/v1/orgs/${orgId}`).set('cookie', invitee.cookie).expect(200)).body);
    // Số điện thoại liên hệ (và tên) của BTC giữ nguyên.
    expect(after).toEqual(before);
    await h.http.get(`/v1/orgs/${orgId}/members`).set('cookie', invitee.cookie).expect(200);
    await h.http.get(`/v1/orgs/${orgId}/events/${eventId}/members`).set('cookie', invitee.cookie).expect(200);
    await h.http.get(`/v1/orgs/${orgId}/payout-account`).set('cookie', invitee.cookie).expect(200);
    expect(await pendingOf(orgId, invitee)).toBeNull();
    const back = await invite(orgId, invitee, owner.email);
    await accept(back.token, owner.cookie).expect(200);
    expect(await memberRows(orgId)).toEqual([{ user_id: owner.userId, role: 'owner' }]);
  });

  it('người nhận đang là Thành viên Sự kiện (active và revoked) → các dòng đó bị xóa; GET /v1/me/memberships chỉ còn BTC ở organizations; dòng ở BTC khác giữ nguyên', async () => {
    const { owner, orgId } = await newOrg();
    const activeEvent = await createDraftEvent(h, orgId, owner);
    const revokedEvent = await createDraftEvent(h, orgId, owner);
    const invitee = await signUp(h);
    await addEventMember(h, { eventId: activeEvent, userId: invitee.userId });
    await addEventMember(h, { eventId: revokedEvent, userId: invitee.userId, status: 'revoked', revokedBy: owner.userId });
    // Thành viên khác của BTC, và dòng của người nhận ở một BTC khác: không bị đụng.
    const bystander = await signUpEventMember(h, activeEvent, MANAGER);
    const other = await newOrg('BTC khác');
    const otherEvent = await createDraftEvent(h, other.orgId, other.owner);
    await addEventMember(h, { eventId: otherEvent, userId: invitee.userId });

    // Story 11.1 (Quyết định 1): dòng của tài khoản Tickee không cho quyền gì, nhưng vẫn bị xóa khi nhận quyền Owner.
    const before = MembershipList.parse((await h.http.get('/v1/me/memberships').set('cookie', invitee.cookie).expect(200)).body);
    expect(before).toEqual({ organizations: [], events: [] });

    const { token } = await invite(orgId, owner, invitee.email);
    await accept(token, invitee.cookie).expect(200);

    expect(await eventMemberRows(orgId, invitee.userId)).toEqual([]);
    expect(await eventMemberRows(orgId, bystander.userId)).toEqual([{ event_id: activeEvent, status: 'active' }]);
    expect(await eventMemberRows(other.orgId, invitee.userId)).toEqual([{ event_id: otherEvent, status: 'active' }]);
    const after = MembershipList.parse((await h.http.get('/v1/me/memberships').set('cookie', invitee.cookie).expect(200)).body);
    expect(after.organizations).toEqual([expect.objectContaining({ organizationId: orgId, name: ORG_NAME })]);
    expect(after.events).toEqual([]);
    // Sự kiện từng bị thu hồi nay mở được với tư cách Owner.
    await h.http.get(`/v1/orgs/${orgId}/events/${revokedEvent}`).set('cookie', invitee.cookie).expect(200);
  });

  it('hai request nhận song song cùng link → một 200, một 409 OWNERSHIP_TRANSFER_USED; đúng một Owner, một audit, một job', async () => {
    const { owner, orgId } = await newOrg();
    const invitee = await signUp(h);
    const { token } = await invite(orgId, owner, invitee.email);

    const results = await Promise.all([accept(token, invitee.cookie), accept(token, invitee.cookie)]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    expectError(results.find((res) => res.status === 409)!, 409, 'OWNERSHIP_TRANSFER_USED');
    expect(await memberRows(orgId)).toEqual([{ user_id: invitee.userId, role: 'owner' }]);
    expect(await audits(invitee.userId)).toHaveLength(1);
    const { rows: jobs } = await h.db.pool.query(
      `SELECT 1 FROM pgboss.job WHERE name = $1 AND data->>'organizationId' = $2`,
      [JobQueue.ORGANIZER_NOTIFY_OWNERSHIP_TRANSFERRED, orgId],
    );
    expect(jobs).toHaveLength(1);
  });

  it('người mời không còn là Owner (BTC đã đổi Owner) → 409 OWNERSHIP_TRANSFER_CANCELLED ở xem trước và nhận, không đổi gì', async () => {
    const { owner, orgId } = await newOrg();
    const invitee = await signUp(h);
    const { transfer, token } = await invite(orgId, owner, invitee.email);
    // BTC đổi Owner ngoài luồng nhận (lời mời của Owner trước còn nguyên): ghi thẳng DB.
    const successor = await signUp(h);
    await h.db.pool.query('DELETE FROM members WHERE organization_id = $1', [orgId]);
    await h.db.pool.query(`INSERT INTO members (organization_id, user_id, role) VALUES ($1, $2, 'owner')`, [orgId, successor.userId]);

    expectError(await preview(token), 409, 'OWNERSHIP_TRANSFER_CANCELLED');
    expectError(await accept(token, invitee.cookie), 409, 'OWNERSHIP_TRANSFER_CANCELLED');
    expect(await memberRows(orgId)).toEqual([{ user_id: successor.userId, role: 'owner' }]);
    expect(await transferRow(transfer.id)).toMatchObject({ accepted_at: null, revoked_at: null });
  });

  it('kết nối Google Sheets do Owner cũ cấp ở nhiều Sự kiện → auth_revoked (grantor_removed) cùng transaction, kèm job email; kết nối của người khác và của BTC khác không đổi', async () => {
    const { owner, orgId } = await newOrg();
    const [eventA, eventB, eventC] = [
      await createDraftEvent(h, orgId, owner),
      await createDraftEvent(h, orgId, owner),
      await createDraftEvent(h, orgId, owner),
    ];
    const manager = await signUpEventMember(h, eventC, MANAGER);
    const other = await newOrg('BTC khác');
    const otherEvent = await createDraftEvent(h, other.orgId, other.owner);
    // Owner cũ từng là thành viên có `event.edit` ở BTC khác và cấp kết nối ở đó.
    await addEventMember(h, { eventId: otherEvent, userId: owner.userId });
    const mine = [await connectSheet(orgId, eventA!, owner.userId), await connectSheet(orgId, eventB!, owner.userId)];
    const theirs = await connectSheet(orgId, eventC!, manager.userId);
    const elsewhere = await connectSheet(other.orgId, otherEvent, owner.userId);

    const invitee = await signUp(h);
    const { token } = await invite(orgId, owner, invitee.email);
    // Lời mời đang chờ chưa đụng tới kết nối nào.
    expect(await sheetOf(mine[0]!)).toEqual({ status: 'active', last_error_code: null });
    await accept(token, invitee.cookie).expect(200);

    for (const id of mine) {
      expect(await sheetOf(id)).toEqual({ status: 'auth_revoked', last_error_code: 'grantor_removed' });
      const { rows } = await h.db.pool.query(`SELECT 1 FROM pgboss.job WHERE name = $1 AND data->>'connectionId' = $2`, [
        JobQueue.INTEGRATION_SHEETS_AUTH_REVOKED_EMAIL,
        id,
      ]);
      expect(rows).toHaveLength(1);
    }
    expect(await sheetOf(theirs)).toEqual({ status: 'active', last_error_code: null });
    expect(await sheetOf(elsewhere)).toEqual({ status: 'active', last_error_code: null });
  });
});

/** Quản trị Tingee khóa / mở khóa BTC (Story 7.4), ghi thẳng ba cột khóa. */
const setOrgLocked = (orgId: string, by: string | null) =>
  h.db.pool.query(
    by
      ? `UPDATE organizations SET locked_at = now(), locked_by = $2, lock_reason = 'Nhiều báo cáo lừa đảo' WHERE id = $1`
      : `UPDATE organizations SET locked_at = NULL, locked_by = $2, lock_reason = NULL WHERE id = $1`,
    [orgId, by],
  );

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('BTC bị Tingee khóa (Story 7.4)', () => {
  it('mời và nhận → 409 ORGANIZATION_LOCKED, không ghi gì, lần xác nhận lại chưa bị tiêu; hủy vẫn 204; xem trước vẫn được; mở khóa thì nhận được', async () => {
    const { owner, orgId } = await newOrg();
    const admin = await signUp(h);
    const invitee = await signUp(h);
    const { transfer, token } = await invite(orgId, owner, invitee.email);
    await setOrgLocked(orgId, admin.userId);

    // Mời (kể cả mời lại): chặn, lời mời đang chờ giữ nguyên.
    const reauth = await reauthToken(h, owner);
    const blocked = await postInvite(orgId, owner, { email: newEmail(), organizationName: ORG_NAME }, reauth);
    expectError(blocked, 409, 'ORGANIZATION_LOCKED');
    expect(errorOf(blocked).message).toBe('BTC đang bị Tingee khóa, không chuyển quyền Owner được. Liên hệ Tingee.');
    expect(await transferCount(orgId)).toBe(1);
    expect(await reauthUsedAt(reauth)).toBeNull();
    expect((await transferRow(transfer.id)).revoked_at).toBeNull();

    // Xem trước vẫn được; nhận bị chặn, không đổi gì.
    await preview(token, invitee.cookie).expect(200);
    expectError(await accept(token, invitee.cookie), 409, 'ORGANIZATION_LOCKED');
    expect(await memberRows(orgId)).toEqual([{ user_id: owner.userId, role: 'owner' }]);
    expect(await transferRow(transfer.id)).toMatchObject({ accepted_at: null, accepted_by: null, revoked_at: null });
    expect(await audits(invitee.userId)).toEqual([]);

    // Mở khóa: link cũ nhận được.
    await setOrgLocked(orgId, null);
    await accept(token, invitee.cookie).expect(200);

    // Hủy vẫn được khi BTC bị khóa.
    const again = await invite(orgId, invitee, newEmail());
    await setOrgLocked(orgId, admin.userId);
    await h.http.post(`${path(orgId)}/cancel`).set('cookie', invitee.cookie).expect(204);
    expect((await transferRow(again.transfer.id)).revoked_at).toBeInstanceOf(Date);
  });
});

describe('đua với lần nhận quyền', () => {
  /**
   * Giữ khóa dòng BTC `FOR UPDATE` trong một transaction đang đổi Owner (như lần nhận quyền chưa commit), chạy `during`
   * (request đã qua guard với tư cách Owner rồi chờ khóa), rồi commit.
   */
  async function whileOwnerChanges<T>(orgId: string, successorId: string, during: () => Promise<T>): Promise<T> {
    const client = await h.db.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM organizations WHERE id = $1 FOR UPDATE', [orgId]);
      await client.query('DELETE FROM members WHERE organization_id = $1', [orgId]);
      await client.query(`INSERT INTO members (organization_id, user_id, role) VALUES ($1, $2, 'owner')`, [orgId, successorId]);
      const pending = during();
      // Request đã qua guard (đọc dòng Owner đã commit) và đang chờ khóa dòng BTC.
      await sleep(500);
      await client.query('COMMIT');
      return await pending;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  it('mời và hủy của người vừa mất quyền Owner trong lúc chờ khóa BTC → 403 NOT_A_MEMBER, không ghi gì, lần xác nhận lại chưa bị tiêu', async () => {
    const { owner, orgId } = await newOrg();
    const successor = await signUp(h);
    const reauth = await reauthToken(h, owner);
    const invited = await whileOwnerChanges(orgId, successor.userId, async () =>
      postInvite(orgId, owner, { email: newEmail(), organizationName: ORG_NAME }, reauth),
    );
    expectError(invited, 403, 'NOT_A_MEMBER');
    expect(await transferCount(orgId)).toBe(0);
    expect(await reauthUsedAt(reauth)).toBeNull();

    // Owner mới có lời mời đang chờ; Owner cũ (vừa bị đổi lại trong lúc chờ khóa) không hủy được nó.
    const mine = await invite(orgId, successor, newEmail());
    const cancelled = await whileOwnerChanges(orgId, owner.userId, async () =>
      h.http.post(`${path(orgId)}/cancel`).set('cookie', successor.cookie),
    );
    expectError(cancelled, 403, 'NOT_A_MEMBER');
    expect((await transferRow(mine.transfer.id)).revoked_at).toBeNull();
  });

  for (const [name, statement] of [
    ['dòng Owner cũ', 'SELECT id FROM members WHERE organization_id = $1 AND user_id = $2 FOR SHARE'],
    ['dòng thành viên của người nhận', 'SELECT id FROM event_members WHERE organization_id = $1 AND user_id = $3 FOR SHARE'],
  ] as const) {
    it(`thứ tự khóa: lệnh cấp Google Sheets đang giữ ${name} FOR SHARE vẫn chạm được dòng BTC trong lúc một lần nhận quyền chờ (không deadlock); nó xong thì nhận quyền chạy tiếp`, async () => {
      const { owner, orgId } = await newOrg();
      const eventId = await createDraftEvent(h, orgId, owner);
      const invitee = await signUp(h);
      await addEventMember(h, { eventId, userId: invitee.userId });
      const { token } = await invite(orgId, owner, invitee.email);

      const client = await h.db.pool.connect();
      try {
        // Như `SheetConnectionService.createConnection`: giữ dòng quyền FOR SHARE, rồi chèn dòng có khóa ngoại tới BTC
        // (Postgres lấy FOR KEY SHARE trên dòng BTC).
        await client.query('BEGIN');
        await client.query(statement.replace('$3', '$2'), [orgId, statement.includes('$3') ? invitee.userId : owner.userId]);
        const accepting = accept(token, invitee.cookie).then((res) => res);
        await sleep(500);
        await client.query(`SET LOCAL lock_timeout = '2s'`);
        await client.query('SELECT id FROM organizations WHERE id = $1 FOR KEY SHARE', [orgId]);
        // Lần nhận đang chờ dòng quyền: chưa đổi gì.
        expect(await memberRows(orgId)).toEqual([{ user_id: owner.userId, role: 'owner' }]);
        await client.query('COMMIT');
        const res = await accepting;
        expect(res.status, res.text).toBe(200);
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
      expect(await memberRows(orgId)).toEqual([{ user_id: invitee.userId, role: 'owner' }]);
      expect(await eventMemberRows(orgId, invitee.userId)).toEqual([]);
    });
  }
});

describe('lời mời Sự kiện đang chờ của Owner mới', () => {
  it('nhận quyền → mọi lời mời Sự kiện đang chờ gửi tới email của Owner mới ở BTC bị thu hồi (audit, actor là Owner mới); lời mời của email khác và của BTC khác giữ nguyên', async () => {
    const { owner, orgId } = await newOrg();
    const [eventA, eventB] = [await createDraftEvent(h, orgId, owner), await createDraftEvent(h, orgId, owner)];
    const other = await newOrg('BTC khác');
    const otherEvent = await createDraftEvent(h, other.orgId, other.owner);
    const invitee = await signUp(h);
    const mine = [
      await inviteByEmail(h, { orgId, eventId: eventA, owner, email: invitee.email }),
      await inviteByEmail(h, { orgId, eventId: eventB, owner, email: invitee.email }),
    ];
    const someoneElse = await inviteByEmail(h, { orgId, eventId: eventA, owner, email: newEmail() });
    const elsewhere = await inviteByEmail(h, { orgId: other.orgId, eventId: otherEvent, owner: other.owner, email: invitee.email });
    const revokedAt = async (id: string) =>
      (await h.db.pool.query<{ revoked_at: Date | null }>('SELECT revoked_at FROM event_invitations WHERE id = $1', [id])).rows[0]!
        .revoked_at;

    const { token } = await invite(orgId, owner, invitee.email);
    for (const invitation of mine) expect(await revokedAt(invitation.id)).toBeNull();
    await accept(token, invitee.cookie).expect(200);

    for (const invitation of mine) {
      expect(await revokedAt(invitation.id)).toBeInstanceOf(Date);
      expect((await audits(invitation.id)).at(-1)).toEqual({
        action: 'event_invitation.revoked',
        actor_user_id: invitee.userId,
        organization_id: orgId,
        target_type: 'event_invitation',
      });
    }
    expect(await revokedAt(someoneElse.id)).toBeNull();
    expect(await revokedAt(elsewhere.id)).toBeNull();
  });
});

describe('hạn mức tính cả lời mời đã hủy', () => {
  it(`${OWNERSHIP_TRANSFER_DAILY_LIMIT} lời mời xen kẽ với hủy trong 24 giờ → lời mời tiếp theo 429, dù không còn lời mời nào đang chờ`, async () => {
    const { owner, orgId } = await newOrg();
    for (let i = 0; i < OWNERSHIP_TRANSFER_DAILY_LIMIT; i += 1) {
      await inviteOwnershipTransfer(h, { orgId, organizationName: ORG_NAME, owner, email: newEmail() });
      await h.http.post(`${path(orgId)}/cancel`).set('cookie', owner.cookie).expect(204);
    }
    expect(await pendingOf(orgId, owner)).toBeNull();
    expectError(await postInvite(orgId, owner, { email: newEmail(), organizationName: ORG_NAME }), 429, 'OWNERSHIP_TRANSFER_LIMIT_REACHED');
    expect(await transferCount(orgId)).toBe(OWNERSHIP_TRANSFER_DAILY_LIMIT);
  });
});

describe('ràng buộc DB', () => {
  it('tickee_app chỉ UPDATE được token_hash, email_sent_at, accepted_at, accepted_by, revoked_at', async () => {
    const { owner, orgId } = await newOrg();
    const first = await inviteOwnershipTransfer(h, { orgId, organizationName: ORG_NAME, owner, email: newEmail() });
    for (const column of [
      'id = id',
      'organization_id = organization_id',
      `email = 'khac@vidu.vn'`,
      'expires_at = now()',
      'invited_by = invited_by',
      'created_at = now()',
    ]) {
      await expect(h.db.pool.query(`UPDATE ownership_transfers SET ${column} WHERE id = $1`, [first.id]), column).rejects.toThrow(
        /permission denied/,
      );
    }
    // Hash riêng cho mỗi lượt chạy: `token_hash` unique và DB test giữ dòng của các lượt trước.
    const freshHash = createHash('sha256').update(`${first.id}:${Date.now()}`).digest('hex');
    await h.db.pool.query(
      `UPDATE ownership_transfers SET token_hash = $2, email_sent_at = now(), accepted_at = now(), accepted_by = $3 WHERE id = $1`,
      [first.id, freshHash, owner.userId],
    );
    expect(await transferRow(first.id)).toMatchObject({ token_hash: freshHash, accepted_by: owner.userId });
    const second = await inviteOwnershipTransfer(h, { orgId, organizationName: ORG_NAME, owner, email: newEmail() });
    await h.db.pool.query('UPDATE ownership_transfers SET revoked_at = now() WHERE id = $1', [second.id]);
    expect((await transferRow(second.id)).revoked_at).toBeInstanceOf(Date);
  });
});
