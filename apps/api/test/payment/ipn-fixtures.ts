import { TINGEE_IPN_PATH } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { expect } from 'vitest';
import { TEST_MASTER } from '../helpers.js';
import type { Harness } from '../identity/harness.js';
import { paidReadyOrg, type PaidOrg } from '../ordering/order-fixtures.js';
import { signIpn, type FakeIpnPayload, type SignedIpn, type SignIpnOptions, type TingeeFake } from '../tingee-fake/server.js';

/*
 * Dùng chung cho test IPN (Story 3.5, 3.6): gửi IPN đã ký tới api đúng byte đã ký, đọc lại `payment_events` và
 * `review_items`, và kiểm bất biến tồn kho – Vé sau mỗi nhánh.
 */

export const ipnPath = (ipnKey: string) => `${TINGEE_IPN_PATH}/${ipnKey}`;

/** Gửi IPN như Tingee: header đã ký và nguyên chuỗi body đã ký (không serialize lại). */
export function postIpn(h: Harness, ipnKey: string, ipn: SignedIpn, path = ipnPath(ipnKey)) {
  return h.http.post(path).set(ipn.headers).send(ipn.body);
}

/**
 * Gửi IPN tới đường dẫn CHUNG `POST /v1/payments/tingee/ipn` như nhà cung cấp gửi cho key Master: ký bằng secret Master
 * (`TEST_MASTER`), body có `merchantId`. `body` dạng chuỗi được ký và gửi nguyên văn; `secret` ký bằng secret khác;
 * `headers` thêm hoặc ghi đè header (`undefined` = bỏ header).
 */
export function postMasterIpn(
  h: Harness,
  body: string | FakeIpnPayload,
  options: SignIpnOptions & { secret?: string; headers?: Record<string, string | undefined> } = {},
) {
  const signed = signIpn(options.secret ?? TEST_MASTER.secretToken, body, options);
  const headers: Record<string, string | undefined> = { ...signed.headers, ...options.headers };
  const request = h.http.post(TINGEE_IPN_PATH);
  for (const [name, value] of Object.entries(headers)) if (value !== undefined) request.set(name, value);
  return request.send(signed.body);
}

/**
 * BTC theo mô hình Master Merchant: merchant con `ready` + tài khoản nhận tiền mặc định, KHÔNG có credential riêng, KHÔNG
 * có `ipnKey` (như BTC đăng ký sau đợt 2). `fake`: đăng ký merchant và VA vào Master của Tingee giả. Credential tạm của
 * `paidReadyOrg` dùng Client ID không có trong fake (không có cầu nối tới merchant cũ) và bị gỡ ngay sau đó.
 */
export async function masterOnlyOrg(h: Harness, options: { name?: string; fake?: TingeeFake } = {}): Promise<PaidOrg> {
  const org = await paidReadyOrg(h, {
    ...(options.name ? { name: options.name } : {}),
    credential: { clientId: `tg-tam-${Math.random().toString(36).slice(2, 10)}`, secretToken: 'tg-tam-secret-0123456789' },
    ...(options.fake ? { fake: options.fake } : {}),
  });
  await h.db.orm.execute(sql`UPDATE payout_accounts SET tingee_credential_id = NULL WHERE organization_id = ${org.orgId}`);
  await h.db.orm.execute(sql`DELETE FROM tingee_credentials WHERE organization_id = ${org.orgId}`);
  await h.db.orm.execute(sql`UPDATE organizations SET tingee_ipn_key = NULL WHERE id = ${org.orgId}`);
  return org;
}

/** Body thành công đúng như Tingee chờ (so trên chuỗi, không chỉ trên object). */
export const ACK_TEXT = '{"code":"00","message":"Success"}';

export interface PaymentEventRow {
  id: string;
  organization_id: string;
  order_id: string | null;
  kind: string;
  status: string;
  provider_order_id: string;
  provider_transaction_code: string | null;
  amount: string | null;
  paid_amount: string | null;
  paid_at: Date | null;
  status_code: string | null;
  payment_method: string | null;
  bill_id: string | null;
  merchant_id: string | null;
  request_id: string | null;
  received_at: Date;
}

/** `payment_events` của BTC theo thứ tự nhận; lọc theo `provider_order_id` nếu có. */
export async function paymentEventsOf(h: Harness, organizationId: string, providerOrderId?: string): Promise<PaymentEventRow[]> {
  const { rows } = await h.db.pool.query<PaymentEventRow>(
    `SELECT * FROM payment_events
      WHERE organization_id = $1 AND ($2::text IS NULL OR provider_order_id = $2)
      ORDER BY received_at, id`,
    [organizationId, providerOrderId ?? null],
  );
  return rows;
}

export interface ReviewItemRow {
  id: string;
  organization_id: string;
  order_id: string | null;
  payment_event_id: string;
  type: string;
  reason: string | null;
  status: string;
  resolution: string | null;
  created_at: Date;
}

/** `review_items` theo thứ tự tạo, lọc theo Đơn (`orderId`) hoặc theo khoản tiền (`paymentEventId`). */
export async function reviewItemsOf(
  h: Harness,
  filter: { orderId?: string; paymentEventId?: string; organizationId?: string },
): Promise<ReviewItemRow[]> {
  const { rows } = await h.db.pool.query<ReviewItemRow>(
    `SELECT * FROM review_items
      WHERE ($1::uuid IS NULL OR order_id = $1)
        AND ($2::uuid IS NULL OR payment_event_id = $2)
        AND ($3::uuid IS NULL OR organization_id = $3)
      ORDER BY created_at, id`,
    [filter.orderId ?? null, filter.paymentEventId ?? null, filter.organizationId ?? null],
  );
  return rows;
}

export interface OrderState {
  id: string;
  status: string;
  paid_at: Date | null;
  paid_amount: string | null;
  paid_source: string | null;
  tickets: number;
}

export async function orderState(h: Harness, code: string): Promise<OrderState> {
  const { rows } = await h.db.pool.query<OrderState>(
    `SELECT o.id, o.status, o.paid_at, o.paid_amount, o.paid_source,
            (SELECT count(*)::int FROM tickets t WHERE t.order_id = o.id) AS tickets
       FROM orders o WHERE o.code = $1`,
    [code],
  );
  return rows[0]!;
}

/**
 * AC: `sold + held ≤ capacity`; `held` mỗi Hạng vé = tổng Vé của các Đơn `pending`; `sold` = tổng Vé đã phát; mỗi Đơn
 * có 0 Vé hoặc đủ N Vé (Đơn `paid` đủ N, Đơn khác 0).
 */
export async function expectInvariants(h: Harness, eventId: string): Promise<void> {
  const inventory = await h.db.pool.query<{ capacity: number; sold: number; held: number; pending: number; issued: number }>(
    `SELECT i.capacity, i.sold, i.held,
            COALESCE((SELECT SUM(oi.quantity) FROM order_items oi JOIN orders o ON o.id = oi.order_id
                       WHERE oi.ticket_type_id = i.ticket_type_id AND o.status = 'pending'), 0)::int AS pending,
            (SELECT count(*)::int FROM tickets t WHERE t.ticket_type_id = i.ticket_type_id) AS issued
       FROM ticket_type_inventory i WHERE i.event_id = $1`,
    [eventId],
  );
  expect(inventory.rows.length).toBeGreaterThan(0);
  for (const row of inventory.rows) {
    expect(row.sold + row.held).toBeLessThanOrEqual(row.capacity);
    expect(row.held).toBe(row.pending);
    expect(row.sold).toBe(row.issued);
  }
  const orders = await h.db.pool.query<{ code: string; status: string; quantity: number; tickets: number; seqs: number[] }>(
    `SELECT o.code, o.status,
            (SELECT SUM(quantity)::int FROM order_items WHERE order_id = o.id) AS quantity,
            (SELECT count(*)::int FROM tickets WHERE order_id = o.id) AS tickets,
            COALESCE((SELECT array_agg(seq ORDER BY seq) FROM tickets WHERE order_id = o.id), '{}') AS seqs
       FROM orders o WHERE o.event_id = $1`,
    [eventId],
  );
  for (const order of orders.rows) {
    const expected = order.status === 'paid' ? order.quantity : 0;
    expect(order.tickets, `${order.code} (${order.status})`).toBe(expected);
    expect(order.seqs).toEqual(Array.from({ length: expected }, (_, i) => i + 1));
  }
}
