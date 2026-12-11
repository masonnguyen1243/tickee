import { randomInt, randomUUID } from 'node:crypto';
import {
  ErrorResponse,
  MatchCandidates,
  ORDER_CODE_ALPHABET,
  organizationLiveApiPath,
  ReviewItemDetail,
  ReviewQueue,
  Permission,
  ReviewQueueSummary,
} from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TingeeCredential } from '../../src/modules/tingee/index.js';
import { TEST_WEB_ORIGIN, TEST_MASTER } from '../helpers.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import {
  eventOnSale,
  ipnKeyOf,
  orderBody,
  paidReadyOrg,
  parseOrder,
  postOrder,
  resetOrderRateLimit,
  type Org,
  type PayoutSpec,
  type SaleEvent,
  type User,
} from '../ordering/order-fixtures.js';
import { orderState, postIpn } from '../payment/ipn-fixtures.js';
import { listen, openSse, type SseClient } from '../platform/sse-client.js';
import { addEventMember, MANAGER, SCANNER, signUpEventMember } from '../support/event-members.js';
import {
  fakeAccount,
  fakeIpnPayload,
  fakeStatusIpnPayload,
  signIpn,
  startTingeeFake,
  type FakeIpnPayload,
  type TingeeFake,
} from '../tingee-fake/server.js';

/*
 * Story 4.3: hàng Cần xử lý của BTC — `GET /v1/orgs/:orgId/review-items[?eventId=]`, `…/summary`, `…/:itemId` (`reporting`
 * ghép read model của `payment`, `ordering`, `event`) trên Postgres thật và Tingee fake. Story 4.4-b: Đơn ứng viên của
 * "Ghép với Đơn" (`GET …/:itemId/match-candidates[?eventId=]`); thao tác ghép ở `test/payment/review-actions.test.ts`. Mục tạo bằng IPN thật (lệch số
 * tiền, trả trùng, mồ côi, chưa khớp); ca cần nhiều mục chèn thẳng bằng SQL. Tín hiệu `org_review_items_changed` khi tạo mục:
 * `ipn-edge.test.ts` (commit, rollback) và `organization-live.test.ts` (stream cấp BTC).
 */

const MAIN: TingeeCredential = { clientId: 'tg-review-main-7c3a', secretToken: 'tg-review-main-secret-Zx9Cv8Bn7' };
const account = fakeAccount({ accountName: 'LE THI MAI' });
const PAYOUT: PayoutSpec = {
  vaAccountNumber: String(account.vaAccountNumber),
  accountName: String(account.accountName),
  bankName: String(account.bankName),
};
const PRICE = 300_000;
const BUYER_PHONE = '0912 345 678';

let fake: TingeeFake;
let h: Harness;
let http: Awaited<ReturnType<typeof listen>>;
const streams: SseClient[] = [];

beforeAll(async () => {
  fake = await startTingeeFake({ master: TEST_MASTER, merchants: [{ ...MAIN, accounts: [account] }] });
  h = await createHarness({ TINGEE_BASE_URL: fake.url });
  http = await listen(h.app);
});
beforeEach(async () => {
  await resetOrderRateLimit(h);
});
afterAll(async () => {
  for (const s of streams) s.close();
  await http.close();
  await h.close();
  await fake.close();
});

/** BTC mới (Owner mới) bán được Vé có phí bằng `MAIN`, kèm `ipnKey`: mỗi ca một BTC để hàng không lẫn mục của ca khác. */
async function freshOrg(name = 'CLB Bóng rổ Tân Bình'): Promise<Org & { ipnKey: string }> {
  const org = await paidReadyOrg(h, { name, credential: MAIN, payout: PAYOUT, fake });
  return { ...org, ipnKey: await ipnKeyOf(h, org.orgId) };
}

/** Sự kiện mới đã mở bán của `org` (một Hạng vé 300.000đ), đổi tên thành `name`. */
async function saleEvent(org: Org, name: string): Promise<SaleEvent> {
  const sale = await eventOnSale(org, [{ name: 'Vé thường', price: PRICE, capacity: 20 }]);
  await h.db.orm.execute(sql`UPDATE events SET name = ${name} WHERE id = ${sale.event.id}`);
  return sale;
}

interface Placed {
  code: string;
  orderId: string;
  total: number;
  buyer: User;
}

/** Người mua mới tên `name` đặt 1 Vé ở `sale`; Đơn có link thanh toán của Tingee fake. */
async function place(sale: SaleEvent, name: string): Promise<Placed> {
  const buyer = await signUp(h);
  const res = await postOrder(
    h,
    buyer,
    sale.event.slug,
    orderBody([{ ticketTypeId: sale.tiers[0]!.id, quantity: 1 }], { buyer: { name, phone: BUYER_PHONE, gender: 'male', age: 30 } }),
  );
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const order = parseOrder(res.body);
  return { code: order.code, orderId: (await orderState(h, order.code)).id, total: order.totalAmount, buyer };
}

/** Gửi IPN `success` đã ký cho mã `code` tới URL IPN của `org`: 200. Trả body đã gửi. */
async function ipn(
  org: { ipnKey: string },
  code: string,
  amount: number,
  overrides: FakeIpnPayload = {},
): Promise<FakeIpnPayload> {
  const payload = fakeIpnPayload(code, amount, overrides);
  await postIpn(h, org.ipnKey, signIpn(MAIN.secretToken, payload)).expect(200);
  return payload;
}

/** Mã đúng `ORDER_CODE_PATTERN` mà không có Đơn nào (tiền về không khớp Đơn). */
const strayCode = () =>
  `TK${Array.from({ length: 8 }, () => ORDER_CODE_ALPHABET[randomInt(ORDER_CODE_ALPHABET.length)]).join('')}`;

const listPath = (orgId: string, eventId?: string) =>
  `/v1/orgs/${orgId}/review-items${eventId === undefined ? '' : `?eventId=${encodeURIComponent(eventId)}`}`;
const summaryPath = (orgId: string) => `/v1/orgs/${orgId}/review-items/summary`;
const itemPath = (orgId: string, itemId: string) => `/v1/orgs/${orgId}/review-items/${itemId}`;

async function queueOf(org: Org, eventId?: string, cookie = org.owner.cookie): Promise<ReviewQueue> {
  const res = await h.http.get(listPath(org.orgId, eventId)).set('cookie', cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return ReviewQueue.parse(res.body);
}

async function openCountOf(org: Org, cookie = org.owner.cookie): Promise<number> {
  const res = await h.http.get(summaryPath(org.orgId)).set('cookie', cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return ReviewQueueSummary.parse(res.body).openCount;
}

async function detailOf(org: Org, itemId: string, cookie = org.owner.cookie): Promise<ReviewItemDetail> {
  const res = await h.http.get(itemPath(org.orgId, itemId)).set('cookie', cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return ReviewItemDetail.parse(res.body);
}

/** Id mục Cần xử lý của khoản tiền có mã giao dịch `payload.providerTransactionCode`. */
async function itemIdOf(payload: FakeIpnPayload): Promise<string> {
  const { rows } = await h.db.pool.query<{ id: string }>(
    `SELECT r.id FROM review_items r JOIN payment_events e ON e.id = r.payment_event_id
      WHERE e.provider_transaction_code = $1`,
    [payload.providerTransactionCode],
  );
  expect(rows, String(payload.providerTransactionCode)).toHaveLength(1);
  return rows[0]!.id;
}

/** Thành viên Sự kiện mới: bộ `manager` ở mọi Sự kiện trong `eventIds` (người không phải Owner). */
async function addManager(...eventIds: string[]): Promise<User> {
  const [first, ...rest] = eventIds;
  const member = await signUpEventMember(h, first!, MANAGER);
  for (const eventId of rest) await addEventMember(h, { eventId, userId: member.userId, permissions: MANAGER });
  return member;
}

/**
 * Chèn `count` mục `unmatched` `open` của BTC bằng SQL (mỗi mục một khoản tiền, nhận 10.000đ × thứ tự chèn). Lúc tạo tăng
 * dần theo thứ tự chèn, hoặc cùng một lúc (`sameTime`). Trả id mọi mục của BTC theo lúc tạo rồi id.
 */
async function insertUnmatched(orgId: string, count: number, { sameTime = false } = {}): Promise<string[]> {
  await h.db.pool.query(
    `WITH events AS (
       INSERT INTO payment_events (organization_id, kind, status, provider_order_id, provider_transaction_code, paid_amount)
       SELECT $1, 'payment', 'success', 'TK0000ZZZZ', 'tg-bulk-' || gen_random_uuid(), 10000 * g
         FROM generate_series(1, $2::int) AS g
       RETURNING id, paid_amount
     )
     INSERT INTO review_items (organization_id, payment_event_id, type, created_at)
     SELECT $1, id, 'unmatched',
            CASE WHEN $3::boolean THEN now()
                 ELSE now() - make_interval(secs => ($2::int - paid_amount / 10000)::double precision) END
       FROM events`,
    [orgId, count, sameTime],
  );
  const { rows } = await h.db.pool.query<{ id: string }>(
    'SELECT id FROM review_items WHERE organization_id = $1 ORDER BY created_at, id',
    [orgId],
  );
  return rows.map((r) => r.id);
}

/** Sự kiện đã kết thúc (quá `effective_end_at`): tiền về sau đó → mục `orphan`/`event_ended`. */
const setEnded = (eventId: string) =>
  h.db.pool.query("UPDATE events SET effective_end_at = now() - interval '1 minute' WHERE id = $1", [eventId]);

describe('GET …/review-items: hàng gộp', () => {
  it('mục open ở 2 Sự kiện và mục chưa khớp, cũ nhất trước; mục resolved không hiện; summary đếm mục open; Thành viên manager của cả 2 Sự kiện thấy mọi mục gắn Đơn, không thấy mục chưa khớp', async () => {
    const org = await freshOrg();
    const a = await saleEvent(org, 'Giải bóng rổ 3x3 Tân Bình');
    const b = await saleEvent(org, 'Đêm nhạc gây quỹ');

    const mismatch = await place(a, 'Nguyễn Văn Minh');
    const mismatchIpn = await ipn(org, mismatch.code, 250_000);
    const stray = strayCode();
    const strayIpn = await ipn(org, stray, 75_000);
    const other = await place(b, 'Phạm Thu Hà');
    const otherIpn = await ipn(org, other.code, 100_000);
    const paid = await place(a, 'Lê Hoàng Nam');
    await ipn(org, paid.code, PRICE);
    const duplicateIpn = await ipn(org, paid.code, PRICE);
    const resolved = await place(a, 'Trần Quốc Bảo');
    const resolvedIpn = await ipn(org, resolved.code, 1_000);
    await h.db.pool.query("UPDATE review_items SET status = 'resolved', resolution = 'rejected' WHERE id = $1", [
      await itemIdOf(resolvedIpn),
    ]);

    const ids = await Promise.all([mismatchIpn, strayIpn, otherIpn, duplicateIpn].map(itemIdOf));
    const queue = await queueOf(org);
    expect(queue.event).toBeNull();
    expect(queue.items.map((i) => i.id)).toEqual(ids);
    expect(queue.items).toEqual([
      {
        id: ids[0],
        type: 'amount_mismatch',
        receivedAmount: 250_000,
        createdAt: expect.any(String),
        order: { code: mismatch.code, buyerName: 'Nguyễn Văn Minh', totalAmount: PRICE },
        event: { id: a.event.id, name: 'Giải bóng rổ 3x3 Tân Bình' },
      },
      {
        id: ids[1],
        type: 'unmatched',
        receivedAmount: 75_000,
        createdAt: expect.any(String),
        order: null,
        event: null,
      },
      {
        id: ids[2],
        type: 'amount_mismatch',
        receivedAmount: 100_000,
        createdAt: expect.any(String),
        order: { code: other.code, buyerName: 'Phạm Thu Hà', totalAmount: PRICE },
        event: { id: b.event.id, name: 'Đêm nhạc gây quỹ' },
      },
      {
        id: ids[3],
        type: 'duplicate_payment',
        receivedAmount: PRICE,
        createdAt: expect.any(String),
        order: { code: paid.code, buyerName: 'Lê Hoàng Nam', totalAmount: PRICE },
        event: { id: a.event.id, name: 'Giải bóng rổ 3x3 Tân Bình' },
      },
    ]);
    const createdAt = queue.items.map((i) => Date.parse(i.createdAt));
    expect([...createdAt].sort((x, y) => x - y)).toEqual(createdAt);
    expect(await openCountOf(org)).toBe(4);

    // Thành viên có `review_queue.handle` ở cả A và B: mọi mục gắn Đơn, đúng nội dung Owner thấy; mục `unmatched` (không
    // gắn Sự kiện nào) chỉ Owner thấy.
    const manager = await addManager(a.event.id, b.event.id);
    expect(await queueOf(org, undefined, manager.cookie)).toEqual({
      event: null,
      items: queue.items.filter((i) => i.type !== 'unmatched'),
    });
    expect(await openCountOf(org, manager.cookie)).toBe(3);
  });

  it('cùng lúc tạo → xếp theo id tăng dần', async () => {
    const org = await freshOrg();
    const ids = await insertUnmatched(org.orgId, 3, { sameTime: true });
    expect((await queueOf(org)).items.map((i) => i.id)).toEqual([...ids].sort());
  });

  it('không lộ email, SĐT, id Đơn, id Người mua hay trường thô của payment_events (danh sách và chi tiết)', async () => {
    const org = await freshOrg();
    const sale = await saleEvent(org, 'Giải chạy đêm');
    const placed = await place(sale, 'Võ Minh Thư');
    const billId = `BILL-${randomUUID()}`;
    const payload = await ipn(org, placed.code, 120_000, { billId });
    const itemId = await itemIdOf(payload);
    const list = await h.http.get(listPath(org.orgId)).set('cookie', org.owner.cookie).expect(200);
    const detail = await h.http.get(itemPath(org.orgId, itemId)).set('cookie', org.owner.cookie).expect(200);
    const leaks = [
      placed.orderId,
      placed.buyer.userId,
      placed.buyer.email,
      '+84912345678',
      '0912345678',
      'nguoi-tra@vidu.vn',
      String(payload.requestId),
      billId,
      'bill_id',
      'merchant',
      'request_id',
      'requestId',
    ];
    for (const leak of leaks) {
      expect(list.text, leak).not.toContain(leak);
      expect(detail.text, leak).not.toContain(leak);
    }
  });
});

describe('GET …/review-items?eventId=: lọc theo Sự kiện', () => {
  it('chỉ mục của Sự kiện A (không có unmatched, không có Sự kiện B), kèm tên A; Sự kiện chưa có mục → hàng trống kèm tên', async () => {
    const org = await freshOrg();
    const a = await saleEvent(org, 'Giải cầu lông mở rộng');
    const b = await saleEvent(org, 'Hội thảo khởi nghiệp');
    const empty = await saleEvent(org, 'Workshop gốm');
    const a1 = await ipn(org, (await place(a, 'Đỗ Thị Lan')).code, 200_000);
    await ipn(org, strayCode(), 50_000);
    await ipn(org, (await place(b, 'Bùi Văn Tú')).code, 10_000);
    const a2Order = await place(a, 'Hồ Ngọc Anh');
    await setEnded(a.event.id);
    const a2 = await ipn(org, a2Order.code, PRICE);

    const queue = await queueOf(org, a.event.id);
    expect(queue.event).toEqual({ id: a.event.id, name: 'Giải cầu lông mở rộng' });
    expect(queue.items.map((i) => [i.id, i.type, i.event?.id])).toEqual([
      [await itemIdOf(a1), 'amount_mismatch', a.event.id],
      [await itemIdOf(a2), 'orphan', a.event.id],
    ]);
    // Id viết HOA vẫn khớp.
    expect((await queueOf(org, a.event.id.toUpperCase())).items).toHaveLength(2);
    expect((await queueOf(org, b.event.id)).items.map((i) => i.type)).toEqual(['amount_mismatch']);
    expect(await queueOf(org, empty.event.id)).toEqual({ event: { id: empty.event.id, name: 'Workshop gốm' }, items: [] });
    // Không lọc: đủ 4 mục.
    expect((await queueOf(org)).items).toHaveLength(4);
  });

  it('Sự kiện của BTC khác, không tồn tại, sai dạng hoặc rỗng → 404 EVENT_NOT_FOUND; eventId lặp → 400', async () => {
    const org = await freshOrg();
    const other = await freshOrg('CLB khác');
    const foreign = await saleEvent(other, 'Sự kiện của BTC khác');
    for (const eventId of [foreign.event.id, randomUUID(), 'khong-phai-uuid', '']) {
      const res = await h.http.get(listPath(org.orgId, eventId)).set('cookie', org.owner.cookie).expect(404);
      expect(ErrorResponse.parse(res.body).error.code, eventId).toBe('EVENT_NOT_FOUND');
    }
    const repeated = await h.http
      .get(`/v1/orgs/${org.orgId}/review-items?eventId=${foreign.event.id}&eventId=${foreign.event.id}`)
      .set('cookie', org.owner.cookie)
      .expect(400);
    expect(ErrorResponse.parse(repeated.body).error.code).toBe('VALIDATION_FAILED');
  });
});

describe('GET …/review-items/:itemId: chi tiết', () => {
  it('lệch số tiền: giao dịch (nhận, mã, thời điểm trả, phương thức), Đơn liên quan, Sự kiện, nhật ký', async () => {
    const org = await freshOrg();
    const sale = await saleEvent(org, 'Giải bơi Quận 7');
    const placed = await place(sale, 'Nguyễn Thị Hoa');
    const paidAt = new Date(Date.now() - 60_000).toISOString();
    const payload = await ipn(org, placed.code, 250_000, { paidAt });
    const itemId = await itemIdOf(payload);

    const detail = await detailOf(org, itemId);
    expect(detail).toEqual({
      id: itemId,
      type: 'amount_mismatch',
      reason: null,
      status: 'open',
      resolution: null,
      createdAt: expect.any(String),
      transaction: {
        receivedAmount: 250_000,
        transactionCode: payload.providerTransactionCode,
        paidAt,
        receivedAt: expect.any(String),
        paymentMethod: 'qr',
        providerOrderId: null,
      },
      order: {
        code: placed.code,
        status: 'review',
        cancelReason: null,
        buyerName: 'Nguyễn Thị Hoa',
        ticketCount: 1,
        totalAmount: PRICE,
        createdAt: expect.any(String),
      },
      event: { id: sale.event.id, name: 'Giải bơi Quận 7' },
      log: [
        { kind: 'payment_received', at: paidAt },
        { kind: 'item_opened', at: detail.createdAt },
      ],
      // Story 4.4: Đơn `review` → "Duyệt tay phát Vé", "Từ chối"; Sự kiện còn bán → không tắt.
      actions: ['approve', 'reject'],
      approveBlockedReason: null,
    });
  });

  it('Tingee báo paidAt muộn hơn lúc mở mục (lệch đồng hồ) → nhật ký xếp theo thời điểm: "Mở mục" trước "Nhận tiền"', async () => {
    const org = await freshOrg();
    const sale = await saleEvent(org, 'Giải bơi đêm');
    const placed = await place(sale, 'Đinh Văn Long');
    const paidAt = new Date(Date.now() + 60_000).toISOString();
    const detail = await detailOf(org, await itemIdOf(await ipn(org, placed.code, 100_000, { paidAt })));
    expect(detail.transaction.paidAt).toBe(paidAt);
    expect(detail.log).toEqual([
      { kind: 'item_opened', at: detail.createdAt },
      { kind: 'payment_received', at: paidAt },
    ]);
  });

  it('chưa khớp: không Đơn, không Sự kiện, có "Mã Đơn trong giao dịch"; IPN không báo paidAt → nhật ký "Nhận tiền" lúc Tickee nhận', async () => {
    const org = await freshOrg();
    const code = strayCode();
    const payload = await ipn(org, code, 75_000, { paidAt: null });
    const detail = await detailOf(org, await itemIdOf(payload));
    expect(detail).toMatchObject({ type: 'unmatched', reason: null, order: null, event: null });
    expect(detail.transaction).toMatchObject({ receivedAmount: 75_000, paidAt: null, providerOrderId: code });
    expect(detail.log).toEqual([
      { kind: 'payment_received', at: detail.transaction.receivedAt },
      { kind: 'item_opened', at: detail.createdAt },
    ]);
  });

  it('mồ côi: kèm lý do (Sự kiện đã kết thúc); mục đã xử lý vẫn đọc được (resolved + cách xử lý)', async () => {
    const org = await freshOrg();
    const sale = await saleEvent(org, 'Giải marathon');
    const placed = await place(sale, 'Mai Văn Phúc');
    await setEnded(sale.event.id);
    const itemId = await itemIdOf(await ipn(org, placed.code, PRICE));
    expect(await detailOf(org, itemId)).toMatchObject({
      type: 'orphan',
      reason: 'event_ended',
      status: 'open',
      order: { code: placed.code, status: 'review' },
    });

    await h.db.pool.query("UPDATE review_items SET status = 'resolved', resolution = 'refunded' WHERE id = $1", [itemId]);
    expect(await detailOf(org, itemId)).toMatchObject({ status: 'resolved', resolution: 'refunded' });
    expect((await queueOf(org)).items).toEqual([]);
  });

  it('mục của BTC khác, id ngẫu nhiên, sai dạng → 404 REVIEW_ITEM_NOT_FOUND', async () => {
    const org = await freshOrg();
    const other = await freshOrg('CLB khác');
    const [foreign] = await insertUnmatched(other.orgId, 1);
    for (const itemId of [foreign!, randomUUID(), 'khong-phai-uuid']) {
      const res = await h.http.get(itemPath(org.orgId, itemId)).set('cookie', org.owner.cookie).expect(404);
      expect(ErrorResponse.parse(res.body).error.code, itemId).toBe('REVIEW_ITEM_NOT_FOUND');
    }
    // Chủ của mục vẫn đọc được.
    expect((await detailOf(other, foreign!)).type).toBe('unmatched');
  });
});

describe('hàng trống và badge lớn', () => {
  it('không có mục open → hàng trống, summary 0', async () => {
    const org = await freshOrg();
    expect(await queueOf(org)).toEqual({ event: null, items: [] });
    expect(await openCountOf(org)).toBe(0);
  });

  it('120 mục open → summary 120, hàng đủ 120 mục cũ nhất trước (không phân trang)', async () => {
    const org = await freshOrg();
    const ids = await insertUnmatched(org.orgId, 120);
    expect(await openCountOf(org)).toBe(120);
    const queue = await queueOf(org);
    expect(queue.items.map((i) => i.id)).toEqual(ids);
    expect(queue.items[0]!.receivedAmount).toBe(10_000);
  });
});

describe('quyền: không phải thành viên', () => {
  it('người ngoài (kể cả CTV chưa là thành viên), Owner BTC khác → 403 NOT_A_MEMBER ở cả 3 route và /live; chưa đăng nhập → 401', async () => {
    const org = await freshOrg();
    const [itemId] = await insertUnmatched(org.orgId, 1);
    const other = await freshOrg('CLB khác');
    const stranger = await signUp(h);
    for (const cookie of [stranger.cookie, other.owner.cookie]) {
      for (const path of [listPath(org.orgId), summaryPath(org.orgId), itemPath(org.orgId, itemId!)]) {
        const res = await h.http.get(path).set('cookie', cookie).expect(403);
        expect(ErrorResponse.parse(res.body).error.code, path).toBe('NOT_A_MEMBER');
      }
      const s = await openSse(http.baseUrl, `/v1${organizationLiveApiPath(org.orgId)}`, { origin: TEST_WEB_ORIGIN, cookie });
      streams.push(s);
      await s.ended;
      expect(s.status).toBe(403);
      expect(ErrorResponse.parse(JSON.parse(s.text())).error.code).toBe('NOT_A_MEMBER');
    }
    for (const path of [listPath(org.orgId), summaryPath(org.orgId), itemPath(org.orgId, itemId!)]) {
      await h.http.get(path).expect(401);
    }
  });
});

describe('GET …/review-items/:itemId/match-candidates: Đơn ứng viên của "Ghép với Đơn" (Story 4.4-b)', () => {
  const candidatesPath = (orgId: string, itemId: string, eventId?: string) =>
    `${itemPath(orgId, itemId)}/match-candidates${eventId === undefined ? '' : `?eventId=${encodeURIComponent(eventId)}`}`;

  async function candidatesOf(org: Org, itemId: string, eventId?: string, cookie = org.owner.cookie) {
    const res = await h.http.get(candidatesPath(org.orgId, itemId, eventId)).set('cookie', cookie);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    return MatchCandidates.parse(res.body);
  }

  /** Đơn mới của `sale` đã hết hạn (IPN trạng thái `expired`). */
  async function expired(org: Org & { ipnKey: string }, sale: SaleEvent, name: string): Promise<Placed> {
    const placed = await place(sale, name);
    const payload = fakeStatusIpnPayload(placed.code, placed.total, 'expired');
    await postIpn(h, org.ipnKey, signIpn(MAIN.secretToken, payload)).expect(200);
    expect((await orderState(h, placed.code)).status).toBe('expired');
    return placed;
  }

  /** Mục `unmatched` mới nhận `amount`. */
  const unmatched = async (org: { ipnKey: string }, amount: number) => itemIdOf(await ipn(org, strayCode(), amount));

  it('Đơn expired/review cùng BTC, cùng số tiền, mới nhất trước; không có pending, paid, khác số tiền, BTC khác; kèm Sự kiện, số Vé, trạng thái; lọc theo Sự kiện; Thành viên manager không ghép được (mục chưa khớp chỉ Owner thấy)', async () => {
    const org = await freshOrg();
    const a = await saleEvent(org, 'Giải bóng rổ 3x3 Tân Bình');
    const b = await saleEvent(org, 'Đêm nhạc gây quỹ');
    const manager = await addManager(a.event.id, b.event.id);
    const oldest = await expired(org, a, 'Phạm Thu Hà');
    // Đơn `review` (lệch tiền) ở Sự kiện B.
    const review = await place(b, 'Trần Minh Khoa');
    await ipn(org, review.code, 120_000);
    expect((await orderState(h, review.code)).status).toBe('review');
    const newest = await expired(org, b, 'Lê Văn Tâm');
    // Không phải ứng viên: Đơn pending, Đơn paid, Đơn khác số tiền (2 Vé), Đơn của BTC khác.
    await place(a, 'Đơn đang chờ');
    const paid = await place(a, 'Đơn đã trả');
    await ipn(org, paid.code, paid.total);
    const twoTickets = await postOrder(
      h,
      await signUp(h),
      a.event.slug,
      orderBody([{ ticketTypeId: a.tiers[0]!.id, quantity: 2 }], { buyer: { name: 'Hai Vé', phone: BUYER_PHONE, gender: 'male', age: 30 } }),
    );
    expect(twoTickets.status).toBe(201);
    const other = await freshOrg('CLB khác');
    await expired(other, await saleEvent(other, 'Sự kiện BTC khác'), 'Người BTC khác');
    // Khoản thứ hai của Đơn đã trả → mục `duplicate_payment`, không có "Ghép".
    const duplicate = await itemIdOf(await ipn(org, paid.code, paid.total));

    const itemId = await unmatched(org, PRICE);
    const list = await candidatesOf(org, itemId);
    expect(list.truncated).toBe(false);
    expect(list.candidates).toEqual([
      {
        code: newest.code,
        buyerName: 'Lê Văn Tâm',
        event: { id: b.event.id, name: 'Đêm nhạc gây quỹ' },
        status: 'expired',
        ticketCount: 1,
        createdAt: expect.any(String),
        blockedReason: null,
      },
      expect.objectContaining({ code: review.code, status: 'review', buyerName: 'Trần Minh Khoa', ticketCount: 1 }),
      expect.objectContaining({ code: oldest.code, status: 'expired', event: { id: a.event.id, name: 'Giải bóng rổ 3x3 Tân Bình' } }),
    ]);
    const body = JSON.stringify(list);
    for (const leaked of [BUYER_PHONE, '@', oldest.orderId, oldest.buyer.userId]) expect(body).not.toContain(leaked);
    // Mục `unmatched` không gắn Sự kiện nào: với Thành viên (kể cả manager của mọi Sự kiện) như không tồn tại, nên không
    // đọc được Đơn ứng viên (Đơn của mọi Sự kiện trong BTC).
    for (const query of [undefined, a.event.id]) {
      const denied = await h.http.get(candidatesPath(org.orgId, itemId, query)).set('cookie', manager.cookie).expect(404);
      expect(ErrorResponse.parse(denied.body).error.code).toBe('REVIEW_ITEM_NOT_FOUND');
      for (const code of [newest.code, review.code, oldest.code]) expect(denied.text).not.toContain(code);
    }
    // Lọc theo Sự kiện (id viết HOA vẫn khớp).
    expect((await candidatesOf(org, itemId, a.event.id)).candidates.map((c) => c.code)).toEqual([oldest.code]);
    expect((await candidatesOf(org, itemId, b.event.id.toUpperCase())).candidates.map((c) => c.code)).toEqual([
      newest.code,
      review.code,
    ]);
    // Số tiền khác → không ứng viên.
    expect(await candidatesOf(org, await unmatched(org, PRICE + 1))).toEqual({ candidates: [], truncated: false });
    // Mục không có "Ghép" (lệch tiền, trùng) → danh sách rỗng.
    expect(await candidatesOf(org, duplicate)).toEqual({ candidates: [], truncated: false });
    const mismatch = (await queueOf(org)).items.find((i) => i.type === 'amount_mismatch')!;
    expect(await candidatesOf(org, mismatch.id)).toEqual({ candidates: [], truncated: false });
    // Mục gắn Đơn của Sự kiện trong phạm vi: Thành viên đọc được (rỗng như Owner).
    expect(await candidatesOf(org, mismatch.id, undefined, manager.cookie)).toEqual({ candidates: [], truncated: false });
  });

  it('Sự kiện đã hủy / đã kết thúc (đồng hồ DB) / bị khóa → ứng viên kèm lý do tắt', async () => {
    const org = await freshOrg();
    const sales = [
      await saleEvent(org, 'Sự kiện còn bán'),
      await saleEvent(org, 'Sự kiện đã hủy'),
      await saleEvent(org, 'Sự kiện đã kết thúc'),
      await saleEvent(org, 'Sự kiện bị khóa'),
    ];
    const orders = [];
    for (const sale of sales) orders.push(await expired(org, sale, 'Người mua'));
    await h.db.pool.query("UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1", [sales[1]!.event.id]);
    await setEnded(sales[2]!.event.id);
    await h.db.pool.query("UPDATE events SET locked_at = now(), locked_by = '00000000-0000-4000-8000-000000000001', lock_reason = 'test' WHERE id = $1", [sales[3]!.event.id]);
    const list = await candidatesOf(org, await unmatched(org, PRICE));
    expect(list.candidates.map((c) => [c.code, c.blockedReason])).toEqual([
      [orders[3]!.code, 'event_locked'],
      [orders[2]!.code, 'event_ended'],
      [orders[1]!.code, 'event_cancelled'],
      [orders[0]!.code, null],
    ]);
  });

  it('nhiều hơn 100 Đơn → 100 Đơn mới nhất kèm truncated; lọc theo Sự kiện thu hẹp', async () => {
    const org = await freshOrg();
    const a = await saleEvent(org, 'Sự kiện đông');
    const b = await saleEvent(org, 'Sự kiện vắng');
    const target = await expired(org, b, 'Người ở Sự kiện vắng');
    // 101 Đơn hết hạn cùng số tiền ở Sự kiện A, chèn bằng SQL (mỗi Đơn cũ hơn Đơn sau một giây, đều mới hơn `target`).
    const prefix = Array.from({ length: 3 }, () => ORDER_CODE_ALPHABET[randomInt(ORDER_CODE_ALPHABET.length)]).join('');
    await h.db.pool.query(
      `INSERT INTO orders (code, user_id, event_id, organization_id, status, total_amount, buyer_name, buyer_phone,
                           buyer_email, idempotency_key, expires_at, created_at)
       SELECT 'TK' || $4 || lpad(g::text, 5, '0'), $5, $1, $2, 'expired', $3, 'Người mua ' || g, '0912345678',
              'nguoi-mua@vidu.vn', gen_random_uuid(), now(), now() + make_interval(secs => g)
         FROM generate_series(1, 101) AS g`,
      [a.event.id, org.orgId, PRICE, prefix, target.buyer.userId],
    );
    const itemId = await unmatched(org, PRICE);
    const list = await candidatesOf(org, itemId);
    expect(list.truncated).toBe(true);
    expect(list.candidates).toHaveLength(100);
    expect(list.candidates[0]).toMatchObject({ code: `TK${prefix}00101`, buyerName: 'Người mua 101', ticketCount: 0 });
    expect(list.candidates.at(-1)!.code).toBe(`TK${prefix}00002`);
    expect(list.candidates.map((c) => c.code)).not.toContain(target.code);
    expect(await candidatesOf(org, itemId, b.event.id)).toEqual({
      candidates: [expect.objectContaining({ code: target.code })],
      truncated: false,
    });
  });

  it('mục của BTC khác, id ngẫu nhiên, sai dạng → 404 REVIEW_ITEM_NOT_FOUND; Sự kiện của BTC khác, lạ, sai dạng → 404 EVENT_NOT_FOUND; người ngoài, Owner BTC khác → 403; chưa đăng nhập → 401', async () => {
    const org = await freshOrg();
    const other = await freshOrg('CLB khác');
    const otherSale = await saleEvent(other, 'Sự kiện BTC khác');
    const [itemId] = await insertUnmatched(org.orgId, 1);
    const [foreign] = await insertUnmatched(other.orgId, 1);
    for (const id of [foreign!, randomUUID(), 'khong-phai-uuid']) {
      const res = await h.http.get(candidatesPath(org.orgId, id)).set('cookie', org.owner.cookie).expect(404);
      expect(ErrorResponse.parse(res.body).error.code, id).toBe('REVIEW_ITEM_NOT_FOUND');
    }
    for (const eventId of [otherSale.event.id, randomUUID(), 'khong-phai-uuid', '']) {
      const res = await h.http.get(candidatesPath(org.orgId, itemId!, eventId)).set('cookie', org.owner.cookie).expect(404);
      expect(ErrorResponse.parse(res.body).error.code, eventId).toBe('EVENT_NOT_FOUND');
    }
    const stranger = await signUp(h);
    for (const cookie of [stranger.cookie, other.owner.cookie]) {
      const res = await h.http.get(candidatesPath(org.orgId, itemId!)).set('cookie', cookie).expect(403);
      expect(ErrorResponse.parse(res.body).error.code).toBe('NOT_A_MEMBER');
    }
    await h.http.get(candidatesPath(org.orgId, itemId!)).expect(401);
  });
});

describe('Story 10.1: hàng Cần xử lý lọc theo eventScope(review_queue.handle)', () => {
  const candidatesPath = (orgId: string, itemId: string, eventId?: string) =>
    `${itemPath(orgId, itemId)}/match-candidates${eventId === undefined ? '' : `?eventId=${encodeURIComponent(eventId)}`}`;

  /** BTC có Sự kiện A và B, mỗi Sự kiện một mục `open` (lệch số tiền), và một mục `unmatched` (không Đơn). */
  async function twoEvents() {
    const org = await freshOrg('CLB Hai Sự kiện');
    const a = await saleEvent(org, 'Sự kiện A của hàng');
    const b = await saleEvent(org, 'Sự kiện B của hàng');
    const orderA = await place(a, 'Người mua ở A');
    const orderB = await place(b, 'Người mua ở B');
    const itemA = await itemIdOf(await ipn(org, orderA.code, 250_000));
    const itemB = await itemIdOf(await ipn(org, orderB.code, 100_000));
    const stray = strayCode();
    const unmatched = await itemIdOf(await ipn(org, stray, 75_000));
    return { org, a, b, orderA, orderB, itemA, itemB, unmatched, stray };
  }

  async function notFound(path: string, cookie: string, code: string) {
    const res = await h.http.get(path).set('cookie', cookie);
    expect(res.status, `${path}: ${res.text}`).toBe(404);
    expect(ErrorResponse.parse(res.body).error.code, path).toBe(code);
    return res;
  }

  it('Thành viên có review_queue.handle chỉ ở A: danh sách và summary chỉ mục của A; mục của B và mục chưa khớp → 404 REVIEW_ITEM_NOT_FOUND; ?eventId=B → 404 EVENT_NOT_FOUND; Owner vẫn thấy tất cả', async () => {
    const { org, a, b, orderA, orderB, itemA, itemB, unmatched, stray } = await twoEvents();
    const handler = await signUpEventMember(h, a.event.id, [Permission.REVIEW_QUEUE_HANDLE]);
    // Quyền khác ở B (không phải `review_queue.handle`) không mở mục của B.
    await addEventMember(h, { eventId: b.event.id, userId: handler.userId, permissions: [Permission.ORDERS_VIEW] });

    // Owner: cả ba mục.
    const all = await queueOf(org);
    expect(all.items.map((i) => i.id)).toEqual([itemA, itemB, unmatched]);
    expect(await openCountOf(org)).toBe(3);

    // Thành viên: đúng dòng của A như Owner thấy.
    const mine = await queueOf(org, undefined, handler.cookie);
    expect(mine).toEqual({ event: null, items: all.items.filter((i) => i.id === itemA) });
    expect(await openCountOf(org, handler.cookie)).toBe(1);
    expect(await queueOf(org, a.event.id, handler.cookie)).toEqual({
      event: { id: a.event.id, name: 'Sự kiện A của hàng' },
      items: mine.items,
    });
    const raw = await h.http.get(listPath(org.orgId)).set('cookie', handler.cookie).expect(200);
    for (const leak of [itemB, unmatched, orderB.code, b.event.id, 'Sự kiện B của hàng', 'Người mua ở B']) {
      expect(raw.text, leak).not.toContain(leak);
    }

    // Chi tiết và Đơn ứng viên: A đọc được; B và mục chưa khớp như không tồn tại.
    expect(await detailOf(org, itemA, handler.cookie)).toEqual(await detailOf(org, itemA));
    await h.http.get(candidatesPath(org.orgId, itemA)).set('cookie', handler.cookie).expect(200);
    for (const itemId of [itemB, unmatched]) {
      for (const path of [itemPath(org.orgId, itemId), candidatesPath(org.orgId, itemId)]) {
        const res = await notFound(path, handler.cookie, 'REVIEW_ITEM_NOT_FOUND');
        for (const leak of [orderB.code, stray, 'Sự kiện B của hàng']) expect(res.text, leak).not.toContain(leak);
      }
    }
    // Cùng câu với mục không có thật: không lộ mục có tồn tại.
    const real = await notFound(itemPath(org.orgId, itemB), handler.cookie, 'REVIEW_ITEM_NOT_FOUND');
    const fake404 = await notFound(itemPath(org.orgId, randomUUID()), handler.cookie, 'REVIEW_ITEM_NOT_FOUND');
    expect(real.body).toEqual(fake404.body);

    // Lọc theo Sự kiện ngoài phạm vi: như Sự kiện không tồn tại (cả danh sách lẫn Đơn ứng viên).
    const outOfScope = await notFound(listPath(org.orgId, b.event.id), handler.cookie, 'EVENT_NOT_FOUND');
    const unknown = await notFound(listPath(org.orgId, randomUUID()), handler.cookie, 'EVENT_NOT_FOUND');
    expect(outOfScope.body).toEqual(unknown.body);
    await notFound(candidatesPath(org.orgId, itemA, b.event.id), handler.cookie, 'EVENT_NOT_FOUND');

    // Owner vẫn đọc mọi thứ.
    expect((await detailOf(org, itemB)).order?.code).toBe(orderB.code);
    expect((await detailOf(org, unmatched)).type).toBe('unmatched');
    expect((await queueOf(org, b.event.id)).items.map((i) => i.id)).toEqual([itemB]);
    expect(orderA.code).not.toBe(orderB.code);
  });

  it('quyền đọc lại mỗi request: thêm review_queue.handle ở B → thấy mục của B; thu hồi dòng ở A → chỉ còn B', async () => {
    const { org, a, b, itemA, itemB, unmatched } = await twoEvents();
    const handler = await signUpEventMember(h, a.event.id, [Permission.REVIEW_QUEUE_HANDLE]);
    expect((await queueOf(org, undefined, handler.cookie)).items.map((i) => i.id)).toEqual([itemA]);

    await addEventMember(h, { eventId: b.event.id, userId: handler.userId, permissions: [Permission.REVIEW_QUEUE_HANDLE] });
    expect((await queueOf(org, undefined, handler.cookie)).items.map((i) => i.id)).toEqual([itemA, itemB]);
    expect(await openCountOf(org, handler.cookie)).toBe(2);
    await notFound(itemPath(org.orgId, unmatched), handler.cookie, 'REVIEW_ITEM_NOT_FOUND');

    await h.db.pool.query(
      `UPDATE event_members SET status = 'revoked', revoked_by = $3, revoked_at = now() WHERE event_id = $1 AND user_id = $2`,
      [a.event.id, handler.userId, org.owner.userId],
    );
    expect((await queueOf(org, undefined, handler.cookie)).items.map((i) => i.id)).toEqual([itemB]);
    expect(await openCountOf(org, handler.cookie)).toBe(1);
    await notFound(itemPath(org.orgId, itemA), handler.cookie, 'REVIEW_ITEM_NOT_FOUND');
    await notFound(listPath(org.orgId, a.event.id), handler.cookie, 'EVENT_NOT_FOUND');
  });

  it('Thành viên không có review_queue.handle ở Sự kiện nào (chỉ orders.view, hoặc chỉ Soát vé) → 403 FORBIDDEN_ROLE ở mọi route; không lộ mục', async () => {
    const { org, a, b, orderA, itemA } = await twoEvents();
    const viewer = await signUpEventMember(h, a.event.id, [Permission.ORDERS_VIEW]);
    await addEventMember(h, { eventId: b.event.id, userId: viewer.userId, permissions: [Permission.ORDERS_VIEW] });
    const scanner = await signUpEventMember(h, a.event.id, SCANNER);
    // Mọi quyền cấp Sự kiện trừ `review_queue.handle`.
    const almost = await signUpEventMember(
      h,
      a.event.id,
      MANAGER.filter((p) => p !== Permission.REVIEW_QUEUE_HANDLE),
    );
    for (const user of [viewer, scanner, almost]) {
      for (const path of [
        listPath(org.orgId),
        listPath(org.orgId, a.event.id),
        summaryPath(org.orgId),
        itemPath(org.orgId, itemA),
        candidatesPath(org.orgId, itemA),
      ]) {
        const res = await h.http.get(path).set('cookie', user.cookie);
        expect(res.status, path).toBe(403);
        expect(ErrorResponse.parse(res.body).error, path).toMatchObject({
          code: 'FORBIDDEN_ROLE',
          details: { permission: 'review_queue.handle' },
        });
        expect(res.text).not.toContain(orderA.code);
      }
    }
  });
});
