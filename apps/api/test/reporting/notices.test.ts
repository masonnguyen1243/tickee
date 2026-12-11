import {
  DASHBOARD_EVENT_PERMISSIONS,
  ErrorResponse,
  NOTIFICATION_CATALOG,
  Permission,
  StatusNoticeList,
  type StatusNotice,
} from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { signUpPlatformAdmin } from '../admin/platform-admin.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { uniquePhone } from '../helpers.js';
import { createDraftEvent, createOrg } from '../organizer/org-fixtures.js';
import {
  addEventMember,
  MANAGER,
  SCANNER,
  setEventMemberPermissions,
  signUpEventMember,
  signUpMember,
} from '../support/event-members.js';

/*
 * Story 2.5: `reporting.notices(scope)` qua `GET /v1/orgs/:orgId/notices` — dải banner trạng thái cho Owner. Thành viên Sự
 * kiện (Story 10.1, 10.5): thông báo gắn một Sự kiện (`data.eventId`) khi có quyền thông báo đó khai báo ở đúng Sự kiện ấy;
 * ba nhóm thông báo cấp BTC đang chặn việc (BTC bị khóa, dịch vụ thanh toán tạm ngưng, chưa liên kết tài khoản nhận tiền)
 * khi có quyền dashboard; Token dưới ngưỡng không bao giờ.
 * Story 2.6: banner tài khoản nhận tiền. Story 7.4: banner khóa BTC / Sự kiện.
 */

let h: Harness;
let owner: Awaited<ReturnType<typeof signUp>>;
/** Thành viên Sự kiện (bộ `manager`) của một Sự kiện nháp trong BTC hiện tại: có quyền dashboard, không phải Owner. */
let member: Awaited<ReturnType<typeof signUpEventMember>>;
let platformAdmin: Awaited<ReturnType<typeof signUpPlatformAdmin>>;
let orgId: string;

beforeAll(async () => {
  h = await createHarness();
  owner = await signUp(h);
  platformAdmin = await signUpPlatformAdmin(h);
});
beforeEach(async () => {
  orgId = (await createOrg(h, owner, { name: 'CLB Cờ Vua' }))
    .id as string;
  // Story 11.1: Thành viên Sự kiện là Tài khoản Thành viên của BTC (mỗi test một BTC mới).
  member = await signUpEventMember(h, await createDraftEvent(h, orgId, owner));
});
afterAll(async () => {
  await h.close();
});

async function allNoticesOf(cookie: string, org = orgId): Promise<StatusNotice[]> {
  const res = await h.http.get(`/v1/orgs/${org}/notices`).set('cookie', cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return StatusNoticeList.parse(res.body);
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

describe('GET /v1/orgs/:orgId/notices', () => {
  it('tài khoản nhận tiền (Story 2.6): chưa có → NOT_LINKED (danger, chặn bán, không đóng được), Owner và Thành viên Sự kiện có quyền dashboard cùng thấy (Story 10.5); kết nối key chưa chọn → vẫn NOT_LINKED; đã chọn → hết', async () => {
    const notices = await allNoticesOf(owner.cookie);
    expect(notices.map((n) => n.code)).toEqual(['PAYOUT_ACCOUNT_NOT_LINKED']);
    expect(notices[0]).toMatchObject({
      severity: 'danger',
      blocking: true,
      dismissible: false,
      scope: 'organization',
      permissions: ['payout_account.manage'],
      data: {},
      version: expect.any(String),
    });
    // Story 10.5: banner cấp BTC đang chặn việc hiện cho thành viên có quyền dashboard, cùng nội dung.
    expect(await allNoticesOf(member.cookie)).toEqual(notices);
    const [notLinked] = await allNoticesOf(owner.cookie);

    const credentialId = await insertCredential();
    const [connected] = await allNoticesOf(owner.cookie);
    expect(connected).toEqual(notLinked);

    await insertPayoutAccount(credentialId);
    expect(await allNoticesOf(owner.cookie)).toEqual([]);
    expect(await allNoticesOf(member.cookie)).toEqual([]);

    // Tài khoản hiện hành bị thay (Story 2.13) mà chưa có tài khoản mới: NOT_LINKED quay lại với version mới.
    await h.db.orm.execute(sql`UPDATE payout_accounts SET retired_at = now() WHERE organization_id = ${orgId}`);
    const [again] = await allNoticesOf(owner.cookie);
    expect(again?.code).toBe('PAYOUT_ACCOUNT_NOT_LINKED');
    expect(again?.version).not.toBe(notLinked?.version);
    expect(await allNoticesOf(member.cookie)).toEqual([again]);
  });

  it('Story 7.4: BTC bị khóa → ORGANIZATION_LOCKED đứng đầu; mỗi Sự kiện không nháp bị khóa → một EVENT_LOCKED (khóa trước đứng trước); kèm lý do; Thành viên Sự kiện thấy ORGANIZATION_LOCKED và chỉ EVENT_LOCKED của Sự kiện mình; mở khóa → hết', async () => {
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

    const base = { severity: 'danger', blocking: true, dismissible: false };
    const eventBase = { ...base, permissions: [...DASHBOARD_EVENT_PERMISSIONS] };
    const lockedSecond = {
      ...eventBase,
      code: 'EVENT_LOCKED',
      scope: 'event',
      data: { eventId: second.id, eventName: second.name, reason: 'Lý do khóa tối' },
      version: '2026-11-29T01:00:00.000Z',
    };
    const lockedFirst = {
      ...eventBase,
      code: 'EVENT_LOCKED',
      scope: 'event',
      data: { eventId: first.id, eventName: first.name, reason: 'Lý do khóa sáng' },
      version: '2026-11-29T02:00:00.000Z',
    };
    const notices = await allNoticesOf(owner.cookie);
    const organizationLocked = {
      ...base,
      permissions: ['org.read'],
      code: 'ORGANIZATION_LOCKED',
      scope: 'organization',
      data: { reason: 'Lý do khóa BTC' },
      version: '2026-11-29T03:00:00.000Z',
    };
    expect(notices.slice(0, 3)).toEqual([
      organizationLocked,
      lockedSecond,
      lockedFirst,
    ]);
    expect(notices.slice(3).map((n) => n.code)).toEqual(['PAYOUT_ACCOUNT_NOT_LINKED']);

    // Thành viên của Sự kiện nháp (không bị khóa): hai banner cấp BTC đang chặn việc (Story 10.5), không EVENT_LOCKED nào.
    // Thêm quyền ở `second`: thêm đúng một EVENT_LOCKED của nó, không EVENT_LOCKED của `first`.
    const payoutNotLinked = notices[3];
    expect(await allNoticesOf(member.cookie)).toEqual([organizationLocked, payoutNotLinked]);
    await addEventMember(h, { eventId: second.id, userId: member.userId, permissions: [Permission.ORDERS_VIEW] });
    expect(await allNoticesOf(member.cookie)).toEqual([organizationLocked, lockedSecond, payoutNotLinked]);

    for (const [table, id] of [['events', first.id], ['events', second.id], ['organizations', orgId]] as const) {
      await h.db.pool.query(`UPDATE ${table} SET locked_at = NULL, locked_by = NULL, lock_reason = NULL WHERE id = $1`, [id]);
    }
    expect((await allNoticesOf(owner.cookie)).map((n) => n.code)).toEqual(['PAYOUT_ACCOUNT_NOT_LINKED']);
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
    await event('Đã hủy', "status = 'cancelled', cancelled_at = now()");
    await event(
      'Đã kết thúc',
      "status = 'published', starts_at = now() - interval '3 hours', ends_at = now() - interval '1 hour', effective_end_at = now() - interval '1 hour'",
    );
    const locked = (await allNoticesOf(owner.cookie)).filter((n) => n.code === 'EVENT_LOCKED');
    expect(locked.map((n) => n.data.eventId)).toEqual([onSale]);
  });

  it('Story 10.1, 10.5: Owner thấy mọi notice; Thành viên thấy EVENT_LOCKED của Sự kiện mình với một quyền dashboard bất kỳ, SHEETS_AUTH_REVOKED chỉ Owner (Story 11.1), ba nhóm cấp BTC đang chặn việc; không Token dưới ngưỡng, không notice của Sự kiện B', async () => {
    const event = async (name: string) => {
      const res = await h.http
        .post(`/v1/orgs/${orgId}/events`)
        .set('cookie', owner.cookie)
        .send({ name, startsAt: '2099-11-16T07:00:00+07:00', endsAt: '2099-11-16T17:00:00+07:00' })
        .expect(201);
      const id = res.body.id as string;
      await h.db.pool.query(
        `UPDATE events SET status = 'published', locked_at = now(), locked_by = $2, lock_reason = 'Khóa kiểm 10.1' WHERE id = $1`,
        [id, platformAdmin.userId],
      );
      // Kết nối Google Sheets đã mất quyền (Story 6.6), ghi thẳng DB.
      await h.db.pool.query(
        `INSERT INTO sheet_connections (organization_id, event_id, granted_by_user_id, status, refresh_token,
                                        spreadsheet_id, spreadsheet_url, last_error_code, auth_revoked_at)
         VALUES ($1, $2, $3, 'auth_revoked', 'v1:khong-dung', $4, $5, 'grantor_removed', now())`,
        [orgId, id, owner.userId, `sheet-${id}`, `https://docs.google.com/spreadsheets/d/sheet-${id}/edit`],
      );
      return id;
    };
    const a = await event('Sự kiện A');
    const b = await event('Sự kiện B');
    // Mọi notice cấp BTC cùng lúc: BTC bị khóa, Tạm ngừng bán (lý do không phải Token để banner Token dưới ngưỡng còn
    // hiện), chưa có tài khoản nhận tiền, Token dưới ngưỡng.
    await h.db.pool.query(
      `UPDATE organizations
          SET locked_at = now(), locked_by = $2, lock_reason = 'Khóa BTC kiểm 10.1',
              payment_service_status = 'suspended', payment_service_reason = 'tingee_disabled', payment_service_since = now(),
              token_alert_threshold = 500, token_below_threshold_since = now()
        WHERE id = $1`,
      [orgId, platformAdmin.userId],
    );

    const pairs = (notices: StatusNotice[]) =>
      notices.map((n) => `${n.code}:${typeof n.data.eventId === 'string' ? n.data.eventId : '-'}`).sort();
    const forOwner = await allNoticesOf(owner.cookie);
    expect(pairs(forOwner)).toEqual(
      [
        'ORGANIZATION_LOCKED:-',
        'PAYMENT_SERVICE_SUSPENDED_TINGEE_DISABLED:-',
        'PAYOUT_ACCOUNT_NOT_LINKED:-',
        'token_below_threshold:-',
        `EVENT_LOCKED:${a}`,
        `EVENT_LOCKED:${b}`,
        `${NOTIFICATION_CATALOG.sheets_auth_revoked.noticeCode}:${a}`,
        `${NOTIFICATION_CATALOG.sheets_auth_revoked.noticeCode}:${b}`,
      ].sort(),
    );
    // Mỗi notice khai báo quyền cần để thấy (Story 10.5); không còn `audience` theo vai.
    const permissionsOf = (code: string) => forOwner.find((n) => n.code === code)?.permissions;
    for (const notice of forOwner) expect(notice, notice.code).not.toHaveProperty('audience');
    expect(permissionsOf('ORGANIZATION_LOCKED')).toEqual(['org.read']);
    expect(permissionsOf('PAYMENT_SERVICE_SUSPENDED_TINGEE_DISABLED')).toEqual(['payout_account.manage']);
    expect(permissionsOf('PAYOUT_ACCOUNT_NOT_LINKED')).toEqual(['payout_account.manage']);
    expect(permissionsOf('token_below_threshold')).toEqual(['token.view']);
    expect(permissionsOf('EVENT_LOCKED')).toEqual([...DASHBOARD_EVENT_PERMISSIONS]);
    // Story 11.1: Google Sheets chỉ Owner (`sheets.manage`, quyền cấp BTC).
    expect(permissionsOf('SHEETS_AUTH_REVOKED')).toEqual(['sheets.manage']);
    expect(NOTIFICATION_CATALOG.sheets_auth_revoked.permission).toBe('sheets.manage');

    // Ba nhóm cấp BTC đang chặn việc: mọi thành viên có quyền dashboard thấy; Token dưới ngưỡng thì không.
    const ORG_BLOCKING = ['ORGANIZATION_LOCKED:-', 'PAYMENT_SERVICE_SUSPENDED_TINGEE_DISABLED:-', 'PAYOUT_ACCOUNT_NOT_LINKED:-'];
    const sheets = NOTIFICATION_CATALOG.sheets_auth_revoked.noticeCode;

    // Một quyền dashboard bất kỳ ở A (ở đây chỉ `orders.view`): EVENT_LOCKED của A, KHÔNG có banner Sheets của A.
    const viewer = await signUpEventMember(h, a, [Permission.ORDERS_VIEW]);
    const forViewer = await allNoticesOf(viewer.cookie);
    expect(pairs(forViewer)).toEqual([...ORG_BLOCKING, `EVENT_LOCKED:${a}`].sort());
    // Đúng dòng Owner thấy (cùng nội dung), và không lộ Sự kiện B dưới bất kỳ dạng nào.
    for (const notice of forViewer) expect(forOwner).toContainEqual(notice);
    expect(JSON.stringify(forViewer)).not.toContain(b);
    expect(JSON.stringify(forViewer)).not.toContain('Sự kiện B');
    expect(forViewer.map((n) => n.code)).not.toContain('token_below_threshold');

    // `event.edit` ở A: vẫn KHÔNG có banner Sheets (Story 11.1: chỉ Owner).
    const editor = await signUpEventMember(h, a, [Permission.EVENT_EDIT]);
    expect(pairs(await allNoticesOf(editor.cookie))).toEqual([...ORG_BLOCKING, `EVENT_LOCKED:${a}`].sort());
    expect(pairs(await allNoticesOf(editor.cookie)).join()).not.toContain(sheets);

    // Thành viên của cả hai Sự kiện: `event.edit` ở A, `orders.view` ở B → EVENT_LOCKED của cả hai; bộ `manager` ở B vẫn
    // không có banner Sheets.
    const both = await signUpEventMember(h, a, [Permission.EVENT_EDIT]);
    await addEventMember(h, { eventId: b, userId: both.userId, permissions: [Permission.ORDERS_VIEW] });
    expect(pairs(await allNoticesOf(both.cookie))).toEqual(
      [...ORG_BLOCKING, `EVENT_LOCKED:${a}`, `EVENT_LOCKED:${b}`].sort(),
    );
    await setEventMemberPermissions(h, { eventId: b, userId: both.userId, permissions: MANAGER });
    expect(pairs(await allNoticesOf(both.cookie))).toEqual(
      [...ORG_BLOCKING, `EVENT_LOCKED:${a}`, `EVENT_LOCKED:${b}`].sort(),
    );

    // Có quyền dashboard ở A nhưng chỉ Soát vé ở B: quyền Soát vé không mở notice của B.
    const mixed = await signUpEventMember(h, a, [Permission.CHECKERS_MANAGE]);
    await addEventMember(h, { eventId: b, userId: mixed.userId, permissions: SCANNER });
    expect(pairs(await allNoticesOf(mixed.cookie))).toEqual([...ORG_BLOCKING, `EVENT_LOCKED:${a}`].sort());
  });

  it('Story 10.5: dịch vụ thanh toán tạm ngưng vì hết Token → thành viên thấy banner nhưng không có link portal Tingee; Owner có', async () => {
    await h.db.pool.query(
      `UPDATE organizations
          SET payment_service_status = 'suspended', payment_service_reason = 'token', payment_service_since = now()
        WHERE id = $1`,
      [orgId],
    );
    const forOwner = (await allNoticesOf(owner.cookie)).find((n) => n.code === 'PAYMENT_SERVICE_SUSPENDED_TOKEN');
    expect(forOwner?.data.tingeePortalUrl).toEqual(expect.any(String));
    const forMember = (await allNoticesOf(member.cookie)).find((n) => n.code === 'PAYMENT_SERVICE_SUSPENDED_TOKEN');
    expect(forMember).toEqual({ ...forOwner, data: {} });

    // Danh sách cho phép: thành viên chỉ nhận `reason` của thông báo cấp BTC; mọi khóa khác của `data` bị bỏ.
    await h.db.pool.query(
      `UPDATE organizations SET locked_at = now(), locked_by = $2, lock_reason = 'Lý do khóa' WHERE id = $1`,
      [orgId, platformAdmin.userId],
    );
    for (const notice of await allNoticesOf(member.cookie)) {
      expect(Object.keys(notice.data).filter((key) => key !== 'reason'), notice.code).toEqual([]);
    }
    const locked = (await allNoticesOf(member.cookie)).find((n) => n.code === 'ORGANIZATION_LOCKED');
    expect(locked?.data).toEqual({ reason: 'Lý do khóa' });
  });

  it('Thành viên chỉ có bộ scanner → 403 FORBIDDEN_ROLE; không là thành viên (kể cả dòng đã thu hồi) → 403 NOT_A_MEMBER', async () => {
    const eventId = await createDraftEvent(h, orgId, owner);
    const scanner = await signUpEventMember(h, eventId, SCANNER);
    const forbidden = await h.http.get(`/v1/orgs/${orgId}/notices`).set('cookie', scanner.cookie);
    expect(forbidden.status).toBe(403);
    expect(ErrorResponse.parse(forbidden.body).error.code).toBe('FORBIDDEN_ROLE');

    const outsider = await signUp(h);
    const revoked = await signUpMember(h, orgId);
    await addEventMember(h, { eventId, userId: revoked.userId, status: 'revoked', revokedBy: owner.userId });
    for (const stranger of [outsider, revoked]) {
      const res = await h.http.get(`/v1/orgs/${orgId}/notices`).set('cookie', stranger.cookie);
      expect(res.status).toBe(403);
      expect(ErrorResponse.parse(res.body).error.code).toBe('NOT_A_MEMBER');
    }
  });
});
