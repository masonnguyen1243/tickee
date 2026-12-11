import { EventDetail, EventList, ErrorResponse, Permission, PublishReadiness } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { signUpPlatformAdmin } from '../admin/platform-admin.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { uniquePhone } from '../helpers.js';
import { createOrg } from '../organizer/org-fixtures.js';
import { addEventMember, signUpEventMember, signUpMember } from '../support/event-members.js';

/*
 * Story 2.10: điều kiện mở bán (`GET …/publish-readiness`) và mở bán (`POST …/publish`) trên Postgres thật. Mỗi test
 * dùng một BTC mới để trạng thái tài khoản nhận tiền không lẫn giữa các test. Story 10.1: Owner tạo Sự kiện; người gọi mặc
 * định là `member`, Thành viên bộ `manager` của đúng Sự kiện (`newEvent` tự thêm). Mở bán cần `event.lifecycle`, đọc điều
 * kiện mở bán cần `event.edit` hoặc `event.lifecycle`.
 */

let h: Harness;
let owner: Awaited<ReturnType<typeof signUp>>;
let member: Awaited<ReturnType<typeof signUp>>;
let ownerB: Awaited<ReturnType<typeof signUp>>;
let platformAdmin: Awaited<ReturnType<typeof signUpPlatformAdmin>>;
let orgId: string;

const draft = {
  name: 'Giải chạy Hà Nội 2026',
  startsAt: '2099-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  refundPolicy: 'Hoàn 100% trước 7 ngày.',
};
const ALWAYS = ['REFUND_POLICY', 'HAS_TICKET_TYPE', 'EVENT_NOT_ENDED', 'ORGANIZATION_NOT_LOCKED'];
const PAID = ['PAYOUT_ACCOUNT_LINKED', 'PAID_PRICE_MINIMUM'];

beforeAll(async () => {
  h = await createHarness();
  owner = await signUp(h);
  ownerB = await signUp(h);
  platformAdmin = await signUpPlatformAdmin(h);
});
beforeEach(async () => {
  orgId = (await createOrg(h, owner, { name: 'CLB Chạy Bộ' }))
    .id as string;
  // Story 11.1: chỉ Tài khoản Thành viên của BTC có quyền qua `event_members`.
  member = await signUpMember(h, orgId);
});
afterAll(async () => {
  await h.close();
});

const eventsPath = (org = orgId) => `/v1/orgs/${org}/events`;

/** Sự kiện nháp do Owner tạo; ở BTC của test thì `member` được thêm làm Thành viên bộ `manager` của đúng Sự kiện này. */
async function newEvent(body: Record<string, unknown> = draft, cookie = owner.cookie, org = orgId): Promise<EventDetail> {
  const event = EventDetail.parse((await h.http.post(eventsPath(org)).set('cookie', cookie).send(body).expect(201)).body);
  if (org === orgId) await addEventMember(h, { eventId: event.id, userId: member.userId });
  return event;
}

async function addTicketType(eventId: string, price: number, capacity = 50): Promise<void> {
  await h.http
    .post(`${eventsPath()}/${eventId}/ticket-types`)
    .set('cookie', member.cookie)
    .send({ name: price > 0 ? 'Có phí' : 'Miễn phí', price, capacity })
    .expect(201);
}

const readinessRes = (eventId: string, cookie = member.cookie, org = orgId) =>
  h.http.get(`${eventsPath(org)}/${eventId}/publish-readiness`).set('cookie', cookie);
const publish = (eventId: string, cookie = member.cookie, org = orgId) =>
  h.http.post(`${eventsPath(org)}/${eventId}/publish`).set('cookie', cookie);

async function readiness(eventId: string): Promise<Record<string, boolean>> {
  const res = await readinessRes(eventId).expect(200);
  const parsed = PublishReadiness.parse(res.body);
  return Object.fromEntries(parsed.conditions.map((c) => [c.code, c.satisfied]));
}

async function codes(eventId: string): Promise<string[]> {
  return PublishReadiness.parse((await readinessRes(eventId).expect(200)).body).conditions.map((c) => c.code);
}

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;

async function statusOf(eventId: string): Promise<string> {
  const res = await h.http.get(`${eventsPath()}/${eventId}`).set('cookie', owner.cookie).expect(200);
  return EventDetail.parse(res.body).status;
}

async function publishAudits(eventId: string) {
  const result = await h.db.orm.execute<{ action: string; actor_user_id: string; changed_fields: string[] }>(
    sql`SELECT action, actor_user_id, changed_fields FROM audit_events
        WHERE organization_id = ${orgId} AND target_type = 'event' AND target_id = ${eventId}
          AND action = 'event.published' ORDER BY id`,
  );
  return result.rows;
}

async function insertCredential(): Promise<string> {
  const result = await h.db.orm.execute<{ id: string }>(sql`
    INSERT INTO tingee_credentials (organization_id, client_id, secret_token_ciphertext, created_by)
    VALUES (${orgId}, 'tg-client-test', 'v1:AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA.AAAA', ${owner.userId})
    RETURNING id`);
  return result.rows[0]!.id;
}

async function insertPayoutAccount(credentialId: string, retired = false): Promise<void> {
  await h.db.orm.execute(sql`
    INSERT INTO payout_accounts
      (organization_id, tingee_credential_id, va_account_number, bank_bin, bank_name, account_type, account_last4,
       account_name, created_by, retired_at)
    VALUES (${orgId}, ${credentialId}, '9600000001', '970422', 'MB Bank', 'personal-account', '0000', 'NGUYEN VAN A',
      ${owner.userId}, ${retired ? new Date() : null})`);
}

/** BTC đủ điều kiện bán vé có phí: có một tài khoản nhận tiền hiện hành. */
async function readyForPaid(): Promise<void> {
  await insertPayoutAccount(await insertCredential());
}

describe('GET …/publish-readiness', () => {
  it('miễn phí, đủ: chỉ 4 mã luôn có, đều đạt (BTC chưa có tài khoản nhận tiền)', async () => {
    const event = await newEvent();
    await addTicketType(event.id, 0);
    expect(await codes(event.id)).toEqual(ALWAYS);
    expect(Object.values(await readiness(event.id))).toEqual([true, true, true, true]);
  });

  it('thiếu chính sách hoàn vé (rỗng hoặc chỉ khoảng trắng) → REFUND_POLICY chưa đạt', async () => {
    const event = await newEvent({ ...draft, refundPolicy: null });
    await addTicketType(event.id, 0);
    expect(await readiness(event.id)).toMatchObject({ REFUND_POLICY: false, HAS_TICKET_TYPE: true });
    await h.db.orm.execute(sql`UPDATE events SET refund_policy = ${'   \n '} WHERE id = ${event.id}`);
    expect((await readiness(event.id)).REFUND_POLICY).toBe(false);
  });

  it('chưa có Hạng vé → HAS_TICKET_TYPE chưa đạt, không có mã của Hạng vé có phí', async () => {
    const event = await newEvent();
    expect(await codes(event.id)).toEqual(ALWAYS);
    expect(await readiness(event.id)).toMatchObject({ HAS_TICKET_TYPE: false, REFUND_POLICY: true });
  });

  it('đã kết thúc (effective_end_at ≤ now) → EVENT_NOT_ENDED chưa đạt', async () => {
    const event = await newEvent();
    await addTicketType(event.id, 0);
    await h.db.orm.execute(sql`UPDATE events SET effective_end_at = now() - interval '1 second' WHERE id = ${event.id}`);
    expect((await readiness(event.id)).EVENT_NOT_ENDED).toBe(false);
  });

  it('có phí, chưa có tài khoản: thêm 2 mã, tài khoản chưa đạt, giá đạt', async () => {
    const event = await newEvent();
    await addTicketType(event.id, 0);
    await addTicketType(event.id, 100_000);
    expect(await codes(event.id)).toEqual([...ALWAYS, ...PAID]);
    expect(await readiness(event.id)).toMatchObject({ PAYOUT_ACCOUNT_LINKED: false, PAID_PRICE_MINIMUM: true });
  });

  it('có phí: có tài khoản → mọi mã đạt; hủy liên kết tài khoản → PAYOUT_ACCOUNT_LINKED chưa đạt', async () => {
    const event = await newEvent();
    await addTicketType(event.id, 100_000);
    await readyForPaid();
    expect(await codes(event.id)).toEqual([...ALWAYS, ...PAID]);
    expect(Object.values(await readiness(event.id)).every(Boolean)).toBe(true);
    await h.db.orm.execute(sql`UPDATE payout_accounts SET retired_at = now() WHERE organization_id = ${orgId}`);
    expect(await readiness(event.id)).toMatchObject({ PAYOUT_ACCOUNT_LINKED: false, PAID_PRICE_MINIMUM: true });
  });

  it('có phí, mọi tài khoản đã hủy liên kết → PAYOUT_ACCOUNT_LINKED chưa đạt', async () => {
    const event = await newEvent();
    await addTicketType(event.id, 100_000);
    await insertPayoutAccount(await insertCredential(), true);
    expect(await readiness(event.id)).toMatchObject({ PAYOUT_ACCOUNT_LINKED: false });
  });

  it('Owner cũng đọc được; id lạ, sai dạng hoặc Sự kiện của BTC khác → 403 NOT_A_MEMBER (kể cả Owner)', async () => {
    const event = await newEvent();
    await readinessRes(event.id, owner.cookie).expect(200);
    const orgB = (await createOrg(h, ownerB, { name: 'BTC B' }))
      .id as string;
    const eventB = await newEvent(draft, ownerB.cookie, orgB);
    for (const id of ['khong-phai-uuid', '019a0000-0000-7000-8000-000000000000', eventB.id]) {
      for (const cookie of [member.cookie, owner.cookie]) {
        expect(errorOf((await readinessRes(id, cookie).expect(403)).body).code).toBe('NOT_A_MEMBER');
      }
    }
  });

  it('tách quyền: event.edit hoặc event.lifecycle đều đọc được điều kiện mở bán; quyền khác → 403 FORBIDDEN_ROLE kèm anyOf', async () => {
    const event = await newEvent();
    await addTicketType(event.id, 0);
    for (const permission of [Permission.EVENT_EDIT, Permission.EVENT_LIFECYCLE]) {
      const user = await signUpEventMember(h, event.id, [permission]);
      const res = await readinessRes(event.id, user.cookie).expect(200);
      expect(PublishReadiness.parse(res.body).conditions.map((c) => c.code)).toEqual(ALWAYS);
    }
    const viewer = await signUpEventMember(h, event.id, [Permission.ORDERS_VIEW, Permission.CHECKERS_MANAGE]);
    expect(errorOf((await readinessRes(event.id, viewer.cookie).expect(403)).body)).toMatchObject({
      code: 'FORBIDDEN_ROLE',
      details: { permission: 'event.edit', anyOf: ['event.edit', 'event.lifecycle'] },
    });
  });
});

describe('POST …/publish', () => {
  it('miễn phí, đủ: 200 published, audit event.published; danh sách và trang công khai cũng thấy', async () => {
    const event = await newEvent();
    await addTicketType(event.id, 0);
    // Trang công khai chưa thấy Sự kiện nháp (404 thống nhất với slug sai).
    const hidden = await h.http.get(`/v1/events/${event.slug}`).expect(404);
    expect(errorOf(hidden.body).code).toBe('EVENT_NOT_FOUND');
    const res = await publish(event.id).expect(200);
    await h.http.get(`/v1/events/${event.slug}`).expect(200);
    expect(EventDetail.parse(res.body)).toMatchObject({ id: event.id, status: 'published', slug: event.slug });
    expect(await statusOf(event.id)).toBe('published');
    expect(await publishAudits(event.id)).toEqual([
      { action: 'event.published', actor_user_id: member.userId, changed_fields: [] },
    ]);
    const list = EventList.parse((await h.http.get(eventsPath()).set('cookie', owner.cookie).expect(200)).body);
    expect(list.find((e) => e.id === event.id)?.status).toBe('published');
  });

  it('thiếu chính sách → 409 EVENT_NOT_READY unmet [REFUND_POLICY], không đổi, không audit', async () => {
    const event = await newEvent({ ...draft, refundPolicy: '  ' });
    await addTicketType(event.id, 0);
    const res = await publish(event.id).expect(409);
    expect(errorOf(res.body)).toMatchObject({ code: 'EVENT_NOT_READY', details: { unmet: ['REFUND_POLICY'] } });
    expect(await statusOf(event.id)).toBe('draft');
    expect(await publishAudits(event.id)).toEqual([]);
  });

  it('chưa có Hạng vé → 409 unmet [HAS_TICKET_TYPE]; đã kết thúc → 409 unmet [EVENT_NOT_ENDED]', async () => {
    const empty = await newEvent();
    expect(errorOf((await publish(empty.id).expect(409)).body).details).toEqual({ unmet: ['HAS_TICKET_TYPE'] });
    const ended = await newEvent();
    await addTicketType(ended.id, 0);
    await h.db.orm.execute(sql`UPDATE events SET effective_end_at = now() - interval '1 minute' WHERE id = ${ended.id}`);
    expect(errorOf((await publish(ended.id).expect(409)).body).details).toEqual({ unmet: ['EVENT_NOT_ENDED'] });
  });

  it('có phí, BTC chưa có tài khoản nhận tiền → 409 EVENT_NOT_READY unmet [PAYOUT_ACCOUNT_LINKED], không đổi; đủ thì mở bán được', async () => {
    const event = await newEvent();
    await addTicketType(event.id, 100_000);
    const notLinked = await publish(event.id).expect(409);
    expect(errorOf(notLinked.body)).toMatchObject({
      code: 'EVENT_NOT_READY',
      details: { unmet: ['PAYOUT_ACCOUNT_LINKED'] },
    });
    expect(await statusOf(event.id)).toBe('draft');
    await readyForPaid();
    await publish(event.id).expect(200);
    expect(await statusOf(event.id)).toBe('published');
  });

  it('Story 7.4: BTC bị khóa (cột thật) → readiness ORGANIZATION_NOT_LOCKED chưa đạt; Mở bán → 409 ORGANIZATION_LOCKED, không ghi gì; mở khóa thì mở bán được', async () => {
    const event = await newEvent();
    await addTicketType(event.id, 0);
    await h.db.orm.execute(
      sql`UPDATE organizations SET locked_at = now(), locked_by = ${platformAdmin.userId}, lock_reason = 'Kiểm tra' WHERE id = ${orgId}`,
    );
    expect(await readiness(event.id)).toEqual({
      REFUND_POLICY: true,
      HAS_TICKET_TYPE: true,
      EVENT_NOT_ENDED: true,
      ORGANIZATION_NOT_LOCKED: false,
    });
    expect(errorOf((await publish(event.id).expect(409)).body).code).toBe('ORGANIZATION_LOCKED');
    expect(await statusOf(event.id)).toBe('draft');
    expect(await publishAudits(event.id)).toEqual([]);

    await h.db.orm.execute(sql`UPDATE organizations SET locked_at = NULL, locked_by = NULL, lock_reason = NULL WHERE id = ${orgId}`);
    expect((await readiness(event.id)).ORGANIZATION_NOT_LOCKED).toBe(true);
    await publish(event.id).expect(200);
  });

  it('Story 7.4: không có điều kiện khóa Sự kiện (Sự kiện nháp không khóa được)', async () => {
    const event = await newEvent();
    expect(await codes(event.id)).toEqual(ALWAYS);
  });

  it('mở bán lần hai → 409 EVENT_NOT_DRAFT; Sự kiện ẩn cũng vậy', async () => {
    const event = await newEvent();
    await addTicketType(event.id, 0);
    await publish(event.id, owner.cookie).expect(200);
    expect(errorOf((await publish(event.id).expect(409)).body).code).toBe('EVENT_NOT_DRAFT');
    await h.db.orm.execute(sql`UPDATE events SET status = 'hidden' WHERE id = ${event.id}`);
    expect(errorOf((await publish(event.id).expect(409)).body).code).toBe('EVENT_NOT_DRAFT');
    expect(await publishAudits(event.id)).toHaveLength(1);
  });

  it('không còn nháp được kiểm trước điều kiện: đã mở bán rồi mất chính sách hoàn vé → vẫn 409 EVENT_NOT_DRAFT', async () => {
    const event = await newEvent();
    await addTicketType(event.id, 0);
    await publish(event.id).expect(200);
    await h.db.orm.execute(sql`UPDATE events SET refund_policy = NULL WHERE id = ${event.id}`);
    const res = await publish(event.id).expect(409);
    expect(errorOf(res.body)).toMatchObject({ code: 'EVENT_NOT_DRAFT' });
    expect(errorOf(res.body).details ?? null).toBeNull();
  });

  it('hai request song song → một 200, một 409 EVENT_NOT_DRAFT; một dòng audit', async () => {
    const event = await newEvent();
    await addTicketType(event.id, 0);
    const results = await Promise.all([publish(event.id), publish(event.id, owner.cookie)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const conflict = results.find((r) => r.status === 409)!;
    expect(errorOf(conflict.body).code).toBe('EVENT_NOT_DRAFT');
    expect(await publishAudits(event.id)).toHaveLength(1);
  });

  it('tách quyền: chỉ event.edit (hoặc orders.view) → 403 FORBIDDEN_ROLE, không đổi, không audit; chỉ event.lifecycle mở bán được', async () => {
    const event = await newEvent();
    await addTicketType(event.id, 0);
    for (const permission of [Permission.EVENT_EDIT, Permission.ORDERS_VIEW]) {
      const user = await signUpEventMember(h, event.id, [permission]);
      expect(errorOf((await publish(event.id, user.cookie).expect(403)).body)).toMatchObject({
        code: 'FORBIDDEN_ROLE',
        details: { permission: 'event.lifecycle' },
      });
    }
    expect(await statusOf(event.id)).toBe('draft');
    expect(await publishAudits(event.id)).toEqual([]);
    const lifecycle = await signUpEventMember(h, event.id, [Permission.EVENT_LIFECYCLE]);
    await publish(event.id, lifecycle.cookie).expect(200);
    expect(await publishAudits(event.id)).toEqual([
      { action: 'event.published', actor_user_id: lifecycle.userId, changed_fields: [] },
    ]);
  });

  it('Sự kiện của BTC khác, id lạ hoặc sai dạng → 403 NOT_A_MEMBER (kể cả Owner), không đổi', async () => {
    const orgB = (await createOrg(h, ownerB, { name: 'BTC B' }))
      .id as string;
    const eventB = await newEvent(draft, ownerB.cookie, orgB);
    await newEvent();
    for (const id of [eventB.id, '019a0000-0000-7000-8000-000000000000', 'abc']) {
      for (const cookie of [member.cookie, owner.cookie]) {
        expect(errorOf((await publish(id, cookie).expect(403)).body).code).toBe('NOT_A_MEMBER');
      }
    }
    const res = await h.http.get(`${eventsPath(orgB)}/${eventB.id}`).set('cookie', ownerB.cookie).expect(200);
    expect(EventDetail.parse(res.body).status).toBe('draft');
  });
});
