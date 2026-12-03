import { randomInt, randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import { sign, tingeeTimestamp } from '../../src/modules/tingee/signing.js';
import type { FakeAccount, FakeLink, FakeMerchant, IpnDeliveryResult, Reply } from './server.js';

/*
 * Chế độ Master của Tingee fake: một Client ID + Secret Token Master quản nhiều merchant con theo `merchantId` trong body.
 * Nối vào `server.ts` bằng `createFakeMaster` (server lo ký, giờ, route cũ; file này lo logic Master).
 *
 * API (dạng phản hồi là GIẢ ĐỊNH, chưa kiểm trên UAT; client đọc khoan dung, xem `master.client.ts`):
 *  - `merchant/create` `{ name, phoneNumber, password?, fullAddress?, code }` → `data: { merchantId }`. Số điện thoại đã có thì trả
 *    merchant cũ, giữ `code` và `creationTime` cũ.
 *  - `merchant/get-paging` `{ skipCount, maxResultCount, filter? }` → `data: { totalCount, items: [{ id, name,
 *    phoneNumber, creationTime }] }` (sắp theo id giảm dần; KHÔNG có `code`, trừ khi `listingShape = 'with_code'`).
 *  - `shop/create-or-update` `{ merchantId, name, isActive }` → `data: { shopId, name }` (một shop cho mỗi tên).
 *  - `create-bank-link-session` `{ merchantId, shopId?, disallowedBanks?, metadata }` → `data` là chuỗi URL (như tài
 *    liệu), `url` = `GET /bank-link/:sessionId` của fake. Phiên dùng một lần: hoàn tất xong thì URL không còn mở được.
 *  - `GET /v1/get-banks` (ký `timestamp:{}`) → mảng trần `[{ code, bin, name }]` (không có envelope), gồm VietinBank
 *    (`ICB`, `970415`).
 *  - `get-va-paging` `{ merchantId, skipCount, maxResultCount }` → `data: { totalCount, items }`; mỗi dòng có thêm
 *    `merchantAccountNumberId`.
 *  - `payment-gateway/create-link`, `payment-gateway/get-order`: như merchant thường (dùng lại `route` của server) cộng
 *    `merchantId`; đơn của merchant khác như không có. IPN của đơn ký bằng secret Master và có `merchantId`.
 *  Mọi API theo merchant: thiếu `merchantId` → 400; `merchantId` không thuộc Master → 1094.
 *
 * Bank Link: `GET /js/tingee-bank-link.js` (SDK `window.TingeeBankLink`), `GET /bank-link/:sessionId` (trang giả, nút
 * "Liên kết (giả lập)" và "Đóng"), `POST /bank-link/:sessionId/complete` (endpoint của chính fake mà trang gọi: thêm VA
 * `active`, gửi webhook bank-link, trả dữ liệu cho `onSuccess`, rồi hủy phiên). Test không có trình duyệt gọi `completeLink`.
 */

export const MERCHANT_CREATE_PATH = '/v1/merchant/create';
export const MERCHANT_LIST_PATH = '/v1/merchant/get-paging';
export const SHOP_PATH = '/v1/shop/create-or-update';
export const BANK_LINK_SESSION_PATH = '/v1/create-bank-link-session';
const ACCOUNTS_PATH = '/v1/get-va-paging';
const CREATE_LINK_PATH = '/v1/payment-gateway/create-link';
const GET_ORDER_PATH = '/v1/payment-gateway/get-order';

/** Mã "merchant không thuộc Master" của Tingee. */
export const NOT_UNDER_MASTER_CODE = '1094';

export interface MasterOptions {
  clientId: string;
  secretToken: string;
  /** URL nhận webhook bank-link (api của Tickee); có thể đặt sau bằng `fake.master.bankLinkWebhookUrl`. */
  bankLinkWebhookUrl?: string;
  /** "Đường dẫn IPN" của Master cho trang thanh toán giả (một URL chung cho mọi merchant con). */
  ipnUrl?: string;
}

/** Phản hồi cài trước cho lần gọi Master kế tiếp: mã Tingee (kèm thông điệp, HTTP, `data`) hoặc treo. */
export type FakeMasterReply = { code: string; message?: string; httpStatus?: number; data?: unknown } | 'hang';

export interface FakeMasterMerchant {
  merchantId: number;
  name: string;
  phoneNumber: string;
  email: string | null;
  address: string | null;
  /** `code` Tickee gửi lúc tạo; sửa thành `null` để giả Tingee không trả `code`. */
  code: string | null;
  creationTime: string;
  /** Sửa trực tiếp mảng này giữa hai lời gọi để giả merchant đổi tài khoản. */
  accounts: FakeAccount[];
}

/** Một lần fake gửi webhook bank-link (chỉ nằm trong bộ nhớ của test: có chữ ký). */
export interface BankLinkDelivery {
  url: string;
  headers: Record<string, string>;
  body: string;
  result: IpnDeliveryResult;
}

/** Một ngân hàng của `GET /v1/get-banks`. */
export interface FakeBank {
  code: string;
  bin: string;
  name: string;
}

const DEFAULT_BANKS: readonly FakeBank[] = [
  { code: 'BIDV', bin: '970418', name: 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam' },
  { code: 'ICB', bin: '970415', name: 'Ngân hàng TMCP Công Thương Việt Nam (VietinBank)' },
  { code: 'ACB', bin: '970416', name: 'Ngân hàng TMCP Á Châu' },
  { code: 'MB', bin: '970422', name: 'Ngân hàng TMCP Quân đội' },
];

export interface FakeMaster {
  readonly clientId: string;
  readonly secretToken: string;
  bankLinkWebhookUrl: string | null;
  ipnUrl: string | null;
  /** Phản hồi của các lần gọi Master kế tiếp (mọi API, sau kiểm key), lấy lần lượt từ đầu mảng. */
  replies: FakeMasterReply[];
  /** Hoãn mọi phản hồi `create-link` chừng này ms (giả Tingee chậm, để test gọi song song chồng nhau). */
  linkDelayMs: number;
  merchants: Map<number, FakeMasterMerchant>;
  webhookDeliveries: BankLinkDelivery[];
  /** Danh sách của `GET /v1/get-banks`; `reset` đưa về mặc định. */
  banks: FakeBank[];
  /**
   * Dạng dòng của `merchant/get-paging`. `docs` (mặc định, như tài liệu của Tingee): `id`, `name`, `phoneNumber`,
   * `creationTime`, KHÔNG có `code`. `with_code`: thêm `code` (giả định cũ, để test cả hai dạng).
   */
  listingShape: 'docs' | 'with_code';
  /**
   * Xóa trạng thái tạm của Master: phiên liên kết, webhook đã gửi, phản hồi cài trước, độ trễ, dạng danh sách, danh sách
   * ngân hàng. GIỮ merchant con, tài khoản và cửa hàng (như `reset` giữ merchant thường: test dựng BTC một lần ở
   * `beforeAll`) và cấu hình URL.
   */
  reset(): void;
  /** `merchantId` cố định (merchant demo của seed, dưới dải id tự sinh) hoặc bỏ trống để fake tự sinh. Id đã có → lỗi. */
  addMerchant(init?: {
    merchantId?: number;
    name?: string;
    phoneNumber?: string;
    code?: string | null;
    creationTime?: Date;
  }): FakeMasterMerchant;
  /** Thêm tài khoản cho merchant con (mặc định `active`); gán `merchantAccountNumberId` nếu chưa có. */
  addAccount(merchantId: number, account?: FakeAccount): FakeAccount;
  /**
   * Hoàn tất phiên liên kết như người dùng bấm "Liên kết (giả lập)": thêm VA vào merchant, gửi webhook bank-link ký
   * bằng secret Master tới `bankLinkWebhookUrl` (không đặt thì không gửi, `delivery` là `null`). Phiên lạ → lỗi.
   */
  completeLink(sessionId: string, account?: FakeAccount): Promise<{ account: FakeAccount; delivery: BankLinkDelivery | null }>;
}

/** Phần nối vào server: thứ `server.ts` cung cấp và phần Master trả lại. */
export interface MasterHooks {
  master: FakeMaster;
  /** Dạng `FakeMerchant` của Master để server ký IPN và nhớ `ipnUrl`; `accounts` luôn rỗng. */
  principal: FakeMerchant;
  handleApi(path: string, body: Record<string, unknown>): Promise<Reply | 'hang'>;
  /** Phản hồi của `GET /v1/get-banks` sau khi qua kiểm key (mảng trần, không envelope). */
  banksReply(): FakeBank[];
  /** Trang và script Bank Link; `true` nếu đã trả lời. */
  handlePage(method: string, path: string, res: ServerResponse): Promise<boolean>;
}

export interface MasterContext {
  baseUrl(): string;
  links: Map<string, FakeLink>;
  /** `route` của server (create-link, get-order dùng lại logic của merchant thường). */
  route(path: string, body: Record<string, unknown>, merchant: FakeMerchant): Reply;
  fakeAccount(overrides?: FakeAccount): FakeAccount;
  log?: (line: string) => void;
}

const ok = (data: unknown): Reply => ({ code: '00', message: 'Success', data });
const fail = (code: string, message: string, httpStatus = 200): Reply => ({ httpStatus, code, message });

const positiveInt = (v: unknown): number | null =>
  typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null;
const nonNegativeInt = (v: unknown, fallback: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : fallback;
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Gửi webhook đã ký; không ném. */
async function postSigned(url: string, headers: Record<string, string>, body: string): Promise<IpnDeliveryResult> {
  const signal = AbortSignal.timeout(10_000);
  try {
    const response = await fetch(url, { method: 'POST', headers, body, redirect: 'manual', signal });
    return { kind: 'replied', httpStatus: response.status, body: await response.text() };
  } catch (err) {
    if (signal.aborted) return { kind: 'failed', reason: 'timeout', code: null };
    const code = (err as { cause?: { code?: unknown } } | null)?.cause?.code;
    return { kind: 'failed', reason: 'network', code: typeof code === 'string' ? code : null };
  }
}

/**
 * Script SDK giả: định nghĩa `window.TingeeBankLink.Setup` và `Url.Open`, với các callback của SDK thật: `onSuccess`,
 * `onFailed`, `onCancelled`, `onError`, `onClose` (`onClose` luôn gọi cuối cùng). Chỉ nhận thông điệp từ đúng cửa sổ vừa
 * mở (`event.source`) và đúng origin của URL phiên; báo origin của trang mẹ cho trang phiên qua `#origin=` để trang chỉ
 * gửi thông điệp tới đúng origin đó.
 */
const SDK_SCRIPT = `(function () {
  var SOURCE = 'tingee-bank-link-fake';
  var settings = {};
  window.TingeeBankLink = {
    Setup: function (options) { settings = options || {}; },
    Url: {
      Open: function (url) {
        var target = new URL(url, window.location.href);
        var origin = target.origin;
        target.hash = 'origin=' + encodeURIComponent(window.location.origin);
        var popup = window.open(target.href, 'tingee-bank-link-fake', 'width=480,height=640');
        if (!popup) {
          if (settings.onError) settings.onError({ status: 'error', errorCode: 'POPUP_BLOCKED' });
          if (settings.onClose) settings.onClose();
          return;
        }
        var done = false;
        var timer;
        function finish(name, arg) {
          if (done) return;
          done = true;
          window.removeEventListener('message', onMessage);
          clearInterval(timer);
          if (name && settings[name]) settings[name](arg);
          if (settings.onClose) settings.onClose();
        }
        function onMessage(event) {
          var data = event.data;
          if (event.source !== popup || event.origin !== origin || !data || data.source !== SOURCE) return;
          if (data.type === 'success') finish('onSuccess', Object.assign({ status: 'success' }, data.payload));
          else if (data.type === 'failed') finish('onFailed', Object.assign({ status: 'failed' }, data.payload));
          else if (data.type === 'close') finish('onCancelled', { status: 'cancelled', errorCode: 'USER_CLOSED' });
        }
        window.addEventListener('message', onMessage);
        // Cửa sổ đóng mà chưa có kết quả: chờ một nhịp cho thông điệp "success" (gửi ngay trước khi đóng) tới nơi.
        timer = setInterval(function () {
          if (popup.closed) setTimeout(function () { finish('onCancelled', { status: 'cancelled', errorCode: 'USER_CLOSED' }); }, 300);
        }, 500);
      }
    }
  };
})();
`;

interface Session {
  merchantId: number;
  shopId: number | null;
  metadata: string | null;
}

export function createFakeMaster(options: MasterOptions, ctx: MasterContext): MasterHooks {
  const merchants = new Map<number, FakeMasterMerchant>();
  const sessions = new Map<string, Session>();
  const shops = new Map<string, number>();
  const webhookDeliveries: BankLinkDelivery[] = [];
  const banks: FakeBank[] = DEFAULT_BANKS.map((b) => ({ ...b }));
  // Khởi đầu ngẫu nhiên: DB test được giữ lại giữa các lần chạy, `tingee_merchant_id` là unique nên id không được lặp lại.
  let merchantSeq = 30_000 + randomInt(0, 1_000_000_000);
  let shopSeq = 8_000;
  let accountNumberSeq = 50_000;

  const master: FakeMaster = {
    clientId: options.clientId,
    secretToken: options.secretToken,
    bankLinkWebhookUrl: options.bankLinkWebhookUrl ?? null,
    ipnUrl: options.ipnUrl ?? null,
    replies: [],
    linkDelayMs: 0,
    merchants,
    webhookDeliveries,
    banks,
    listingShape: 'docs',
    reset() {
      sessions.clear();
      webhookDeliveries.length = 0;
      banks.splice(0, banks.length, ...DEFAULT_BANKS.map((b) => ({ ...b })));
      master.replies.length = 0;
      master.linkDelayMs = 0;
      master.listingShape = 'docs';
    },
    addMerchant(init = {}) {
      const id = init.merchantId ?? (merchantSeq += 1);
      if (merchants.has(id)) throw new Error(`Tingee fake: merchant con ${id} đã có`);
      const merchant: FakeMasterMerchant = {
        merchantId: id,
        name: init.name ?? `Merchant ${id}`,
        phoneNumber: init.phoneNumber ?? `09${String(id).padStart(8, '0')}`,
        email: null,
        address: null,
        code: init.code === undefined ? `fake-${id}` : init.code,
        creationTime: (init.creationTime ?? new Date()).toISOString(),
        accounts: [],
      };
      merchants.set(merchant.merchantId, merchant);
      return merchant;
    },
    addAccount(merchantId, account) {
      const merchant = merchants.get(merchantId);
      if (!merchant) throw new Error(`Tingee fake: không có merchant con ${merchantId}`);
      accountNumberSeq += 1;
      const row = { merchantAccountNumberId: accountNumberSeq, ...(account ?? ctx.fakeAccount()) };
      merchant.accounts.push(row);
      return row;
    },
    async completeLink(sessionId, account) {
      const session = sessions.get(sessionId);
      if (!session) throw new Error(`Tingee fake: không có phiên liên kết ${sessionId}`);
      // Phiên dùng một lần: hoàn tất xong là hết hiệu lực (gọi lại, hay hai tab cùng bấm, chỉ một lần được).
      sessions.delete(sessionId);
      const row = master.addAccount(
        session.merchantId,
        ctx.fakeAccount({ ...(session.shopId === null ? {} : { shopId: session.shopId }), ...account }),
      );
      const url = master.bankLinkWebhookUrl;
      if (!url) return { account: row, delivery: null };
      const body = JSON.stringify({
        merchantId: session.merchantId,
        type: 'bank-link',
        merchantAccountNumberId: row.merchantAccountNumberId,
        accountType: row.accountType,
        vaAccountNumber: row.vaAccountNumber,
        bankName: row.bankName,
        bankBin: row.bankBin,
        shopId: row.shopId ?? session.shopId,
        status: 'success',
        metadata: session.metadata,
      });
      const timestamp = tingeeTimestamp(new Date());
      const headers = {
        'content-type': 'application/json',
        'x-request-timestamp': timestamp,
        'x-signature': sign(timestamp, body, options.secretToken),
        'webhook-type': 'bank-link',
      };
      const delivery: BankLinkDelivery = { url, headers, body, result: await postSigned(url, headers, body) };
      webhookDeliveries.push(delivery);
      ctx.log?.(`bank-link webhook merchant ${session.merchantId} → ${delivery.result.kind === 'replied' ? `HTTP ${delivery.result.httpStatus}` : delivery.result.reason}`);
      return { account: row, delivery };
    },
  };

  /** Merchant con của một API theo merchant: 400 nếu thiếu `merchantId`, 1094 nếu lạ. */
  const merchantOf = (body: Record<string, unknown>): FakeMasterMerchant | Reply => {
    const id = positiveInt(body.merchantId);
    if (id === null) return fail('400', 'merchantId bắt buộc');
    return merchants.get(id) ?? fail(NOT_UNDER_MASTER_CODE, 'Merchant không thuộc Master');
  };

  const principal: FakeMerchant = {
    clientId: options.clientId,
    secretToken: options.secretToken,
    accounts: [],
    get ipnUrl() {
      return master.ipnUrl ?? undefined;
    },
    set ipnUrl(value: string | undefined) {
      master.ipnUrl = value ?? null;
    },
  };

  function route(path: string, body: Record<string, unknown>): Reply {
    switch (path) {
      case MERCHANT_CREATE_PATH: {
        const name = text(body.name);
        const phoneNumber = text(body.phoneNumber);
        if (!name || !phoneNumber) return fail('400', 'name và phoneNumber bắt buộc');
        // Số điện thoại đã có: trả merchant cũ, không đổi `code` và `creationTime`.
        let merchant = [...merchants.values()].find((m) => m.phoneNumber === phoneNumber);
        if (!merchant) {
          merchant = master.addMerchant({ name, phoneNumber, code: text(body.code) });
          merchant.address = text(body.fullAddress);
        }
        // Dạng của tài liệu: `data: { merchantId }`.
        return ok({ merchantId: merchant.merchantId });
      }
      case MERCHANT_LIST_PATH: {
        const skip = nonNegativeInt(body.skipCount, 0);
        const max = Math.min(nonNegativeInt(body.maxResultCount, 10), 2000);
        // Như Tingee: sắp theo id giảm dần; `filter` tìm gần đúng theo mã, tên, SĐT.
        const filter = text(body.filter)?.toLowerCase() ?? null;
        const all = [...merchants.values()]
          .filter((m) => filter === null || [m.code, m.name, m.phoneNumber].some((v) => v?.toLowerCase().includes(filter)))
          .sort((a, b) => b.merchantId - a.merchantId);
        return ok({ totalCount: all.length, items: all.slice(skip, skip + max).map(merchantItem) });
      }
      case SHOP_PATH: {
        const merchant = merchantOf(body);
        if (!('merchantId' in merchant)) return merchant;
        const name = text(body.name);
        if (!name) return fail('400', 'name bắt buộc');
        const key = `${merchant.merchantId}:${name}`;
        let shopId = shops.get(key);
        if (shopId === undefined) {
          shopSeq += 1;
          shopId = shopSeq;
          shops.set(key, shopId);
        }
        return ok({ shopId, name });
      }
      case BANK_LINK_SESSION_PATH: {
        const merchant = merchantOf(body);
        if (!('merchantId' in merchant)) return merchant;
        const sessionId = randomUUID();
        sessions.set(sessionId, {
          merchantId: merchant.merchantId,
          shopId: positiveInt(body.shopId),
          metadata: typeof body.metadata === 'string' ? body.metadata : null,
        });
        // Dạng của tài liệu: `data` là chuỗi URL của phiên.
        return ok(`${ctx.baseUrl()}/bank-link/${sessionId}`);
      }
      case ACCOUNTS_PATH: {
        const merchant = merchantOf(body);
        if (!('merchantId' in merchant)) return merchant;
        const skip = nonNegativeInt(body.skipCount, 0);
        const max = Math.min(nonNegativeInt(body.maxResultCount, 10), 2000);
        return ok({ totalCount: merchant.accounts.length, items: merchant.accounts.slice(skip, skip + max) });
      }
      case CREATE_LINK_PATH: {
        const merchant = merchantOf(body);
        if (!('merchantId' in merchant)) return merchant;
        const { merchantId: _merchantId, ...rest } = body;
        const reply = ctx.route(path, rest, { ...principal, accounts: merchant.accounts });
        const orderId = rest.orderId;
        const link = typeof orderId === 'string' ? ctx.links.get(orderId) : undefined;
        if (reply.code === '00' && link) link.merchantId = merchant.merchantId;
        return reply;
      }
      case GET_ORDER_PATH: {
        const merchant = merchantOf(body);
        if (!('merchantId' in merchant)) return merchant;
        const { merchantId: _merchantId, ...rest } = body;
        const link = typeof rest.orderId === 'string' ? ctx.links.get(rest.orderId) : undefined;
        // Đơn của merchant con khác: như Tingee, merchant này không thấy đơn đó.
        if (link && link.merchantId !== merchant.merchantId) return fail('2004', 'Không tìm thấy đơn hàng');
        return ctx.route(path, rest, principal);
      }
      default:
        return fail('404', 'Không có API này');
    }
  }

  const merchantItem = (m: FakeMasterMerchant) => ({
    id: m.merchantId,
    name: m.name,
    ...(master.listingShape === 'with_code' ? { code: m.code } : {}),
    phoneNumber: m.phoneNumber,
    creationTime: m.creationTime,
  });

  async function handleApi(path: string, body: Record<string, unknown>): Promise<Reply | 'hang'> {
    if (path === CREATE_LINK_PATH && master.linkDelayMs > 0) await new Promise((r) => setTimeout(r, master.linkDelayMs));
    const scripted = master.replies.shift();
    if (scripted === 'hang') return 'hang';
    if (scripted) {
      return { httpStatus: scripted.httpStatus, code: scripted.code, message: scripted.message ?? 'Kịch bản test', data: scripted.data };
    }
    return route(path, body);
  }

  const sendBody = (res: ServerResponse, status: number, type: string, content: string | object) => {
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
    res.end(typeof content === 'string' ? content : JSON.stringify(content));
  };

  function pageHtml(sessionId: string, session: Session): string {
    const id = JSON.stringify(sessionId);
    return (
      `<!doctype html><html lang="vi"><meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width, initial-scale=1"><title>Tingee fake · Liên kết ngân hàng</title>` +
      `<h1>Tingee fake · Liên kết ngân hàng</h1><p>Merchant ${session.merchantId}. Đây là trang giả: không có tài khoản thật nào được liên kết.</p>` +
      `<p><button id="link" type="button">Liên kết (giả lập)</button> <button id="close" type="button">Đóng</button></p>` +
      `<p id="status" role="status"></p>` +
      `<script>(function(){var SOURCE='tingee-bank-link-fake';var id=${id};` +
      `var target=new URLSearchParams(window.location.hash.slice(1)).get('origin');` +
      `function post(message){if(window.opener&&target){window.opener.postMessage(Object.assign({source:SOURCE},message),target);}}` +
      `document.getElementById('link').addEventListener('click',function(){` +
      `fetch('/bank-link/'+encodeURIComponent(id)+'/complete',{method:'POST'}).then(function(r){return r.json();}).then(function(data){` +
      `post({type:'success',payload:data});document.getElementById('status').textContent='Đã liên kết (giả lập).';window.close();});});` +
      `document.getElementById('close').addEventListener('click',function(){post({type:'close'});window.close();});` +
      `})();</script></html>`
    );
  }

  async function handlePage(method: string, path: string, res: ServerResponse): Promise<boolean> {
    if (method === 'GET' && path === '/js/tingee-bank-link.js') {
      sendBody(res, 200, 'application/javascript; charset=utf-8', SDK_SCRIPT);
      return true;
    }
    const match = /^\/bank-link\/([^/]+)(\/complete)?$/.exec(path);
    if (!match) return false;
    let sessionId: string;
    try {
      sessionId = decodeURIComponent(match[1]!);
    } catch {
      sessionId = '';
    }
    const session = sessions.get(sessionId);
    if (!session) {
      sendBody(res, 404, 'text/plain; charset=utf-8', 'Tingee fake: không có phiên liên kết này');
      return true;
    }
    if (match[2] === undefined && method === 'GET') {
      sendBody(res, 200, 'text/html; charset=utf-8', pageHtml(sessionId, session));
      return true;
    }
    if (match[2] !== undefined && method === 'POST') {
      const { account } = await master.completeLink(sessionId);
      sendBody(res, 200, 'application/json', {
        bankName: account.bankName,
        merchantAccountNumberId: account.merchantAccountNumberId,
        vaAccountNumber: account.vaAccountNumber,
        shopId: account.shopId ?? null,
      });
      return true;
    }
    return false;
  }

  const banksReply = () => banks.map((b) => ({ ...b }));

  return { master, principal, handleApi, banksReply, handlePage };
}
