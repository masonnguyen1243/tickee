import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import {
  BuyerOrderView,
  EventDetail,
  FormQuestion,
  guestOrderApiPath,
  guestOrderLiveApiPath,
  guestPaymentLinkApiPath,
  IDEMPOTENCY_KEY_HEADER,
  TicketTypeDetail,
} from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import type { Response } from 'supertest';
import { expect } from 'vitest';
import {
  CreateLinkError,
  TINGEE_MASTER,
  type TingeeCredential,
  type TingeeMasterClient,
} from '../../src/modules/tingee/index.js';
import { parseCredentialKeys, SecretBox } from '../../src/platform/crypto/index.js';
import { TEST_CREDENTIAL_KEYS } from '../helpers.js';
import { signUp, type Harness } from '../identity/harness.js';
import { fakeAccount, type TingeeFake } from '../tingee-fake/server.js';
import { createOrg } from '../organizer/org-fixtures.js';

/*
 * Dựng dữ liệu cho test tạo Đơn (Story 3.2): một Owner, BTC có tài khoản nhận tiền mặc định
 * (bán được Vé có phí), Sự kiện đã mở bán với Hạng vé theo yêu cầu, và Người mua mới (đã đồng ý NĐ 13). Mỗi test dùng
 * Sự kiện mới nên không lẫn tồn kho của nhau.
 *
 * Story 3.4: tạo Đơn có phí gọi Tingee `create-link` ngay sau TX1. Test của 3.2/3.3 thay Tingee bằng
 * `REJECTING_TINGEE` (`create-link` luôn bị từ chối bằng mã thường): Đơn có phí vẫn `pending`, chưa có link, hạn Giữ chỗ
 * của TX1, như trước Story 3.4. Test của 3.4 dùng Tingee fake thật với merchant khớp credential của BTC.
 */

export type User = Awaited<ReturnType<typeof signUp>>;

export const EVENT_DRAFT = {
  name: 'Giải Pickleball mùa thu',
  startsAt: '2099-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  refundPolicy: 'Hoàn 100% trước 7 ngày.',
};

export interface Org {
  h: Harness;
  owner: User;
  orgId: string;
}

/** Khóa giải mã credential của api trong test (`TEST_CREDENTIAL_KEYS`): niêm Secret Token như `organizer` lưu. */
export const testSecretBox = new SecretBox(parseCredentialKeys(TEST_CREDENTIAL_KEYS));

/** Tài khoản nhận tiền của BTC trong test: VA (khớp một tài khoản `active` của merchant trên Tingee fake), tên, ngân hàng. */
export interface PayoutSpec {
  vaAccountNumber: string;
  accountName: string;
  bankName: string;
}

export const DEFAULT_PAYOUT: PayoutSpec = {
  vaAccountNumber: '9600000001',
  accountName: 'NGUYEN VAN A',
  bankName: 'MB Bank',
};

/** Hai mô hình sống chung tới Task 8/10: số này của merchant con không đụng dải id của Tingee giả (30_000 + ngẫu nhiên). */
const NO_FAKE_MERCHANT_BASE = 10_000_000_000;

/** BTC mới của test: kết quả của `linkPayoutAccount`. */
export interface LinkedPayout {
  credentialId: string;
  payoutAccountId: string;
  /** `organizations.tingee_merchant_id` của BTC (merchant con ở trạng thái `ready`). */
  merchantId: number;
}

/**
 * Cho BTC `orgId` một merchant con `ready` + tài khoản nhận tiền mặc định, như sau khi BTC liên kết ngân hàng:
 * `tingee_merchant_id` (duy nhất; BTC đã có thì giữ), `tingee_merchant_state = 'ready'`, một dòng `payout_accounts`
 * mặc định. Khi có `fake` (Tingee giả chế độ Master): đăng ký merchant (lần đầu) và VA `active` của tài khoản vào
 * Master của fake, để `create-link` bằng key Master chấp nhận `merchantId` và `vaAccountNumber`.
 *
 * Đường cũ theo credential (tới Task 10): vẫn lưu credential (Secret Token niêm bằng `testSecretBox`) và sinh `ipnKey`
 * (`ipnKeyOf`), gắn credential vào tài khoản (`tingee_credential_id`), để test của đường IPN `/ipn/:ipnKey` và Đối soát bù
 * bằng credential còn chạy. `bridge: true` (cần `fake`): cho merchant cũ của credential biết nó cùng chủ với merchant con
 * (`masterMerchantIds`), để link tạo qua Master tra được và ký IPN được bằng credential đó; mặc định KHÔNG nối: IPN của
 * link Master đi đường chung ký bằng secret Master (`ipn-shared.test.ts`). Trả id tài khoản.
 */
export async function linkPayoutAccount(
  org: Org,
  credential: TingeeCredential,
  payout: PayoutSpec = DEFAULT_PAYOUT,
  options: { fake?: TingeeFake; bridge?: boolean } = {},
): Promise<LinkedPayout> {
  const { h, owner, orgId } = org;
  const { fake } = options;
  const existing = await h.db.pool.query<{ merchant_id: string | null }>(
    'SELECT tingee_merchant_id AS merchant_id FROM organizations WHERE id = $1',
    [orgId],
  );
  let merchantId = existing.rows[0]?.merchant_id == null ? null : Number(existing.rows[0].merchant_id);
  if (merchantId === null) {
    merchantId = fake ? fake.master.addMerchant().merchantId : NO_FAKE_MERCHANT_BASE + randomInt(0, 1_000_000_000);
  }
  await h.db.orm.execute(sql`
    UPDATE organizations
       SET tingee_ipn_key = COALESCE(tingee_ipn_key, ${randomBytes(16).toString('base64url')}),
           tingee_merchant_id = ${merchantId}, tingee_merchant_state = 'ready',
           tingee_conflict_merchant_id = NULL, tingee_merchant_conflict_since = NULL
     WHERE id = ${orgId}`);
  const created = await h.db.orm.execute<{ id: string }>(sql`
    INSERT INTO tingee_credentials (organization_id, client_id, secret_token_ciphertext, created_by)
    VALUES (${orgId}, ${credential.clientId}, ${testSecretBox.seal(credential.secretToken)}, ${owner.userId})
    RETURNING id`);
  const credentialId = created.rows[0]!.id;
  const account = await h.db.orm.execute<{ id: string }>(sql`
    INSERT INTO payout_accounts
      (organization_id, tingee_credential_id, va_account_number, bank_bin, bank_name, account_type, account_last4,
       account_name, created_by, is_default)
    VALUES (${orgId}, ${credentialId}, ${payout.vaAccountNumber}, '970422', ${payout.bankName}, 'personal-account',
      ${payout.vaAccountNumber.slice(-4)}, ${payout.accountName}, ${owner.userId}, true)
    RETURNING id`);
  if (fake) {
    // Merchant có thể do lần gọi trước tạo (cùng `fake`); id lạ với fake này (BTC dựng từ fake khác) thì chỉ ghi DB.
    if (fake.master.merchants.has(merchantId)) {
      fake.master.addAccount(
        merchantId,
        fakeAccount({
          vaAccountNumber: payout.vaAccountNumber,
          accountName: payout.accountName,
          bankName: payout.bankName,
        }),
      );
    }
    if (options.bridge) {
      try {
        const bridged = fake.merchant(credential.clientId);
        (bridged.masterMerchantIds ??= new Set()).add(merchantId);
      } catch {
        // Tingee giả không có merchant cũ với Client ID này: không có gì để nối.
      }
    }
  }
  return { credentialId, payoutAccountId: account.rows[0]!.id, merchantId };
}

/** `ipnKey` của BTC (URL IPN `/v1/payments/tingee/ipn/:ipnKey`); BTC chưa kết nối Tingee → lỗi. */
export async function ipnKeyOf(h: Harness, orgId: string): Promise<string> {
  const { rows } = await h.db.pool.query<{ key: string | null }>(
    'SELECT tingee_ipn_key AS key FROM organizations WHERE id = $1',
    [orgId],
  );
  const key = rows[0]?.key;
  if (!key) throw new Error('BTC chưa có ipnKey');
  return key;
}

/** Credential giả của BTC trong test của 3.2/3.3 (Tingee là `REJECTING_TINGEE`, không bao giờ gọi HTTP). */
export const TEST_CREDENTIAL: TingeeCredential = { clientId: 'tg-client-test', secretToken: 'tg-secret-test-0123456789' };

/** BTC của `paidReadyOrg`: thêm merchant con và tài khoản mặc định vừa dựng. */
export interface PaidOrg extends Org {
  merchantId: number;
  payoutAccountId: string;
}

/**
 * BTC mới của một Owner mới, có merchant con `ready` và tài khoản nhận tiền mặc định (bán được Vé có phí); cầu nối
 * credential của `linkPayoutAccount` ký bằng `credential`. `fake`: đăng ký merchant và VA vào Master của Tingee giả; `bridge`: xem `linkPayoutAccount`.
 */
export async function paidReadyOrg(
  h: Harness,
  options: { name?: string; credential?: TingeeCredential; payout?: PayoutSpec; fake?: TingeeFake; bridge?: boolean } = {},
): Promise<PaidOrg> {
  const owner = await signUp(h);
  const orgId = (
    await createOrg(h, owner, { name: options.name ?? 'CLB ABC' })
  ).id as string;
  const org = { h, owner, orgId };
  const linked = await linkPayoutAccount(org, options.credential ?? TEST_CREDENTIAL, options.payout, {
    fake: options.fake,
    bridge: options.bridge,
  });
  return { ...org, merchantId: linked.merchantId, payoutAccountId: linked.payoutAccountId };
}

/**
 * Client Master giả cho test của 3.2/3.3: `create-link` luôn bị từ chối rõ ràng bằng mã thường (`1006`), nên Đơn có phí
 * vẫn `pending`, chưa có link (`payment.linkError = 'provider_error'`) và hết hạn theo job (a) như trước Story 3.4.
 * Không có link nên không có Đối soát bù; lỡ tra thì Tingee "không tìm thấy đơn".
 */
export const REJECTING_TINGEE: TingeeMasterClient = {
  createMerchant: () => Promise.reject(new Error('REJECTING_TINGEE: createMerchant')),
  findMerchant: () => Promise.resolve(null),
  ensureShop: () => Promise.reject(new Error('REJECTING_TINGEE: ensureShop')),
  createBankLinkSession: () => Promise.reject(new Error('REJECTING_TINGEE: createBankLinkSession')),
  listBanks: () => Promise.reject(new Error('REJECTING_TINGEE: listBanks')),
  listAccounts: () => Promise.resolve([]),
  createPaymentLink: () => Promise.reject(CreateLinkError.rejected('1006')),
  getGatewayOrder: () => Promise.resolve(null),
  // Không có lần ngắt nào (mã 1006 không bật cờ dịch vụ thanh toán): lỡ dò thì không kết luận được.
  getMerchantServiceStatus: () => Promise.resolve({ status: 'unknown' }),
  verifyWebhook: () => 'bad_signature',
  urlValidationReply: () => '',
};

/** Override của harness cho test của 3.2/3.3 (`REJECTING_TINGEE`). */
export const rejectingTingee = { provide: TINGEE_MASTER, useValue: REJECTING_TINGEE };

export const eventsPath = (org: Org, eventId = '') => `/v1/orgs/${org.orgId}/events${eventId ? `/${eventId}` : ''}`;

export interface TierSpec {
  name: string;
  price: number;
  capacity: number;
  saleStartsAt?: string | null;
  saleEndsAt?: string | null;
}

export interface QuestionSpec {
  label: string;
  kind: 'text' | 'choice';
  required: boolean;
  options?: string[];
}

export interface SaleEvent {
  event: EventDetail;
  tiers: TicketTypeDetail[];
  questions: FormQuestion[];
}

/** Sự kiện đã mở bán với các Hạng vé (theo thứ tự tạo) và câu hỏi form (theo thứ tự). */
export async function eventOnSale(
  org: Org,
  tiers: TierSpec[],
  options: { questions?: QuestionSpec[]; maxTicketsPerOrder?: number } = {},
): Promise<SaleEvent> {
  const { h, owner } = org;
  const event = EventDetail.parse(
    (await h.http.post(eventsPath(org)).set('cookie', owner.cookie).send(EVENT_DRAFT).expect(201)).body,
  );
  const created: TicketTypeDetail[] = [];
  for (const tier of tiers) {
    const res = await h.http
      .post(`${eventsPath(org, event.id)}/ticket-types`)
      .set('cookie', owner.cookie)
      .send(tier)
      .expect(201);
    created.push(TicketTypeDetail.parse(res.body));
  }
  const questions: FormQuestion[] = [];
  for (const q of options.questions ?? []) {
    const res = await h.http
      .post(`${eventsPath(org, event.id)}/form/questions`)
      .set('cookie', owner.cookie)
      .send({ label: q.label, kind: q.kind, required: q.required, options: (q.options ?? []).map((label) => ({ label })) })
      .expect(201);
    questions.push(FormQuestion.parse(res.body));
  }
  if (options.maxTicketsPerOrder !== undefined) {
    await h.http
      .patch(`${eventsPath(org, event.id)}/order-limit`)
      .set('cookie', owner.cookie)
      .send({ maxTicketsPerOrder: options.maxTicketsPerOrder })
      .expect(200);
  }
  await h.http.post(`${eventsPath(org, event.id)}/publish`).set('cookie', owner.cookie).expect(200);
  return { event, tiers: created, questions };
}

export const ordersPath = (slug: string) => `/v1/events/${slug}/orders`;

/**
 * Gửi Đơn như Người mua không đăng nhập: không cookie (checkout bỏ qua session), Người mua là email trong form. Body có
 * `buyer` mà thiếu `email` thì được điền email của `buyer` (tài khoản test), nên Đơn thuộc đúng `buyer.userId`. `key` mặc
 * định là uuid mới; `null` = không gửi header.
 */
export function postOrder(h: Harness, buyer: Pick<User, 'email'>, slug: string, body: unknown, key: string | null = randomUUID()) {
  const req = h.http.post(ordersPath(slug));
  if (key !== null) req.set(IDEMPOTENCY_KEY_HEADER, key);
  return req.send(withBuyerEmail(body, buyer.email) as object);
}

function withBuyerEmail(body: unknown, email: string): unknown {
  if (typeof body !== 'object' || body === null || !('buyer' in body)) return body;
  const buyer = (body as { buyer: unknown }).buyer;
  if (typeof buyer !== 'object' || buyer === null || 'email' in buyer) return body;
  return { ...body, buyer: { ...buyer, email } };
}

/** Mã truy cập (`k`) của Đơn, đọc thẳng DB (test không có đường nào khác tới Đơn của người mua). */
export async function accessTokenOf(h: Harness, code: string): Promise<string> {
  const { rows } = await h.db.pool.query<{ access_token: string | null }>('SELECT access_token FROM orders WHERE code = $1', [code]);
  return rows[0]?.access_token ?? 'x'.repeat(22);
}

/** `GET /v1/orders/:code?k=`: Đơn theo mã truy cập (cách duy nhất người mua đọc Đơn). Trả response thô. */
export async function getOrder(h: Harness, code: string): Promise<Response> {
  return h.http.get(`/v1${guestOrderApiPath(code, await accessTokenOf(h, code))}`);
}

/** Như `getOrder`, khẳng định 200 và parse `BuyerOrderView`. */
export async function viewOrder(h: Harness, code: string): Promise<BuyerOrderView> {
  const res = await getOrder(h, code);
  expect(res.status, res.text).toBe(200);
  return BuyerOrderView.parse(res.body);
}

/**
 * `POST /v1/orders/:code/payment-link?k=`: thử tạo lại link thanh toán. `await` trả response thô; `.expect(status)` khẳng
 * định mã trạng thái rồi trả response (cùng cách dùng với supertest, vì mã truy cập phải đọc từ DB trước khi gọi).
 */
export function retryLink(h: Harness, code: string): Promise<Response> & { expect(status: number): Promise<Response> } {
  const call = accessTokenOf(h, code).then((token) => h.http.post(`/v1${guestPaymentLinkApiPath(code, token)}`).send() as unknown as Promise<Response>);
  return Object.assign(call, {
    async expect(status: number): Promise<Response> {
      const res = await call;
      expect(res.status, res.text).toBe(status);
      return res;
    },
  });
}

/** Đường SSE `GET /v1/orders/:code/live?k=` của Đơn. */
export const liveOrderPath = async (h: Harness, code: string): Promise<string> =>
  `/v1${guestOrderLiveApiPath(code, await accessTokenOf(h, code))}`;

export const buyerInput = { name: 'Nguyễn Văn An', phone: '0912 345 678', gender: 'male', age: 30 } as const;

export const orderBody = (items: { ticketTypeId: string; quantity: number }[], extra: Record<string, unknown> = {}) => ({
  items,
  buyer: buyerInput,
  answers: {},
  ...extra,
});

export async function inventory(h: Harness, ticketTypeId: string) {
  const { rows } = await h.db.pool.query<{ capacity: number; sold: number; held: number }>(
    'SELECT capacity, sold, held FROM ticket_type_inventory WHERE ticket_type_id = $1',
    [ticketTypeId],
  );
  return rows[0];
}

export async function orderRow(h: Harness, code: string) {
  const { rows } = await h.db.pool.query<{
    id: string;
    status: string;
    expires_at: Date;
    created_at: Date;
    funnel_id: string | null;
    total_amount: string;
  }>('SELECT id, status, expires_at, created_at, funnel_id, total_amount FROM orders WHERE code = $1', [code]);
  return rows[0];
}

export async function ordersOfEvent(h: Harness, eventId: string) {
  const { rows } = await h.db.pool.query<{ code: string; status: string; user_id: string }>(
    'SELECT code, status, user_id FROM orders WHERE event_id = $1 ORDER BY created_at, id',
    [eventId],
  );
  return rows;
}

export const parseOrder = (body: unknown) => BuyerOrderView.parse(body);

/** Xóa bộ đếm tạo Đơn: mọi request test đi từ cùng một IP. */
export async function resetOrderRateLimit(h: Harness): Promise<void> {
  await h.db.orm.execute(sql`DELETE FROM order_create_attempts`);
}

/**
 * Đặt lại cờ dịch vụ thanh toán của BTC về `active` (Story 4.2): `create-link` bị Tingee từ chối bằng mã ngắt dịch vụ
 * bật cờ của BTC, nên test dùng chung một BTC cho nhiều nhánh đặt lại cờ trước mỗi test.
 */
export async function resetPaymentService(h: Harness, orgId: string): Promise<void> {
  await h.db.orm.execute(sql`
    UPDATE organizations
       SET payment_service_status = 'active', payment_service_reason = NULL, payment_service_since = NULL,
           payment_service_checked_at = NULL
     WHERE id = ${orgId}`);
}

/** Cờ dịch vụ thanh toán của BTC (đọc thẳng DB). */
export async function paymentServiceOf(h: Harness, orgId: string) {
  const { rows } = await h.db.pool.query<{
    status: string;
    reason: string | null;
    since: Date | null;
    checked_at: Date | null;
  }>(
    `SELECT payment_service_status AS status, payment_service_reason AS reason, payment_service_since AS since,
            payment_service_checked_at AS checked_at
       FROM organizations WHERE id = $1`,
    [orgId],
  );
  return rows[0]!;
}
