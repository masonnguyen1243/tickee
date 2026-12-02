import { randomBytes, randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { ErrorCode } from '@tickee/contracts';
import { z } from 'zod';
import { masterServiceReasonOf, TINGEE_ORDER_NOT_FOUND_CODE } from './errors.js';
import { parseTingeeTimestamp, sign, tingeeTimestamp, urlValidationToken, verifySignature } from './signing.js';
import {
  HttpTingeeClient,
  parseAccountItems,
  resolveCreateLink,
  TINGEE_ACCOUNT_PAGE_SIZE,
  TINGEE_ACCOUNTS_PATH,
  TINGEE_CREATE_LINK_PATH,
  TINGEE_GET_ORDER_PATH,
  TINGEE_ORDER_STATUS_TIMEOUT_MS,
  TINGEE_TIMEOUT_MS,
  TINGEE_PAYMENT_LINK_TIMEOUT_MS,
  TINGEE_SERVICE_STATUS_TIMEOUT_MS,
  tingeeError,
  type MerchantServiceStatus,
  type ParsedAccount,
  type PaymentLinkInput,
  type TingeeClientOptions,
  type TingeeCredential,
} from './tingee.client.js';

/*
 * Client Master Merchant (đợt 2): mọi lời gọi ký bằng key Master của nền tảng (HMAC-SHA512 như client theo key BTC) và
 * mang `merchantId` của merchant con trong body JSON. Dùng lại phần gửi/đo/timeout của `HttpTingeeClient` (cùng một
 * đường ký, span, histogram), không lặp lại.
 *
 * Dạng phản hồi của các API chỉ-Master (`merchant/create`, `merchant/get-paging`, `shop/create-or-update`,
 * `create-bank-link-session`, tên trường id của `get-va-paging`) CHƯA kiểm trên UAT: mọi phép đọc chúng nằm ở một chỗ,
 * các hàm `…Of` bên dưới, đọc khoan dung (nhận vài dạng thường gặp). Thử UAT xong chỉ sửa đúng khối này và Tingee fake.
 */

/** Token DI của `TingeeMasterClient`; test thay bằng client trỏ vào Tingee fake. */
export const TINGEE_MASTER = Symbol('TINGEE_MASTER');

/** `merchant/create`: tạo merchant con dưới Master (không bao giờ gọi `merchant/delete`). */
export const TINGEE_MERCHANT_CREATE_PATH = '/v1/merchant/create';
/** `merchant/get-paging`: danh sách merchant con của Master. */
export const TINGEE_MERCHANT_LIST_PATH = '/v1/merchant/get-paging';
/** `shop/create-or-update`: cửa hàng của merchant con (một số cấu hình Bank Link đòi `shopId`). */
export const TINGEE_SHOP_PATH = '/v1/shop/create-or-update';
/** `create-bank-link-session`: phiên liên kết ngân hàng, trả URL để mở bằng SDK Bank Link. */
export const TINGEE_BANK_LINK_SESSION_PATH = '/v1/create-bank-link-session';

/** `get-banks`: danh sách ngân hàng (GET, trả thẳng một mảng, không có envelope). */
export const TINGEE_BANKS_PATH = '/v1/get-banks';

/** Webhook của Tingee lệch giờ quá chừng này (cả hai chiều) thì bị từ chối, như `IPN_MAX_SKEW_MS` của IPN. */
export const TINGEE_WEBHOOK_MAX_SKEW_MS = 10 * 60 * 1000;

/** Số dòng mỗi trang và số trang tối đa khi tìm một merchant trong `merchant/get-paging`. */
const MERCHANT_PAGE_SIZE = 500;
/** Độ dài mật khẩu ngẫu nhiên gửi kèm `merchant/create` (trước phần đệm đảm bảo đủ loại ký tự). */
const MERCHANT_PASSWORD_BYTES = 18;
/** `fullAddress` của `merchant/create` dài tối đa chừng này ký tự. */
const FULL_ADDRESS_MAX = 250;

/**
 * Mật khẩu ngẫu nhiên mỗi lần gọi, đạt chính sách của Tingee (từ 6 ký tự, có chữ thường, hoa, số, ký tự đặc biệt): không
 * gửi thì Tingee đặt mật khẩu mặc định đoán được. Không lưu, không log.
 */
function randomMerchantPassword(): string {
  return `${randomBytes(MERCHANT_PASSWORD_BYTES).toString('base64url')}aA1!`;
}
const MERCHANT_MAX_PAGES = 50;

/** Tài khoản `active` của merchant con kèm id dòng trên Master (`null` khi Tingee không trả). */
export type MasterAccount = ParsedAccount;

/** Một ngân hàng trong `get-banks`: `code` là giá trị `allowedBanks`/`disallowedBanks` nhận, `bin` là mã BIN. */
export interface BankInfo {
  code: string;
  bin: string;
}

export interface MasterMerchantInput {
  name: string;
  phoneNumber: string;
  /** Địa chỉ đầy đủ; client cắt còn tối đa 250 ký tự (`fullAddress` của Tingee). */
  fullAddress?: string;
  /** Mã Tickee tự đặt cho merchant (để tìm lại, đối chiếu khi trùng số điện thoại). */
  code: string;
}

export interface MasterMerchantInfo {
  merchantId: number;
  /** Tên merchant trong danh sách của nhà cung cấp (`null` khi thiếu). */
  name: string | null;
  code: string | null;
  creationTime: Date | null;
}

export type WebhookCheck = 'ok' | 'bad_timestamp' | 'bad_signature';

/**
 * Cổng gọi Tingee bằng key Master (AD-5, AD-9). Lỗi là `AppError` mang mã miền (`MERCHANT_NOT_UNDER_MASTER` cho 1094,
 * 1095, 1096; `MERCHANT_SUSPENDED` cho 1033, 1007, 1034; `TINGEE_CREDENTIAL_INVALID` cho key Master sai…) hoặc
 * `CreateLinkError` (`createPaymentLink`). Không bao giờ gọi bên trong transaction DB.
 */
export interface TingeeMasterClient {
  /** `merchant/create`; số điện thoại đã có thì Tingee trả merchant cũ (giữ `code` và `creationTime` cũ). */
  createMerchant(input: MasterMerchantInput): Promise<number>;
  /**
   * Tìm merchant theo id qua `merchant/get-paging` (đọc các trang tới khi thấy); không có → `null`. `hint.filter` (vd.
   * SĐT) thu hẹp tìm kiếm; không thấy id trong kết quả lọc thì quét lại không lọc. Dòng của Tingee không có `code`
   * (`code: null`); `creationTime` là bằng chứng "vừa tạo".
   */
  findMerchant(merchantId: number, hint?: { filter?: string }): Promise<MasterMerchantInfo | null>;
  /** `shop/create-or-update` theo tên; gọi lại cùng tên trả cùng `shopId`. */
  ensureShop(merchantId: number, name: string): Promise<number>;
  /** `create-bank-link-session`: URL phiên liên kết. `metadata` quay lại trong webhook bank-link. */
  createBankLinkSession(input: {
    merchantId: number;
    shopId?: number;
    disallowedBanks: string[];
    metadata: string;
  }): Promise<string>;
  /**
   * `GET get-banks`: danh sách ngân hàng (mã và BIN). Khác các API còn lại, phản hồi là mảng trần (không có `{ code,
   * message, data }`) và ký `timestamp:{}`. Lỗi mạng, HTTP lỗi, phản hồi sai dạng → ném `PAYMENT_PROVIDER_UNAVAILABLE`.
   */
  listBanks(): Promise<BankInfo[]>;
  /** `get-va-paging` của merchant con: tài khoản `active` nhận được tiền. */
  listAccounts(merchantId: number): Promise<MasterAccount[]>;
  /** `create-link` cho merchant con. Lỗi luôn là `CreateLinkError`; `rejected` kèm `platformReason` theo key Master. */
  createPaymentLink(merchantId: number, input: PaymentLinkInput): Promise<string>;
  /** Tra đơn Gateway theo `orderId` của merchant con; không thấy → `null`. */
  getGatewayOrder(merchantId: number, orderId: string): Promise<unknown | null>;
  /** Dò dịch vụ của merchant con (`get-va-paging` một dòng). Không bao giờ ném. */
  getMerchantServiceStatus(merchantId: number): Promise<MerchantServiceStatus>;
  /** Kiểm timestamp (lệch tối đa 10 phút) và chữ ký của webhook Tingee gửi tới (bank-link, url-validation). */
  verifyWebhook(input: {
    timestamp: string | undefined;
    signature: string | undefined;
    rawBody: Buffer;
  }): WebhookCheck;
  /** `encryptedToken` trả lời `webhook-type: url-validation` (HMAC-SHA256 của `plainToken` bằng secret Master). */
  urlValidationReply(plainToken: string): string;
}

export interface TingeeMasterClientOptions extends TingeeClientOptions {
  /** Key Master của nền tảng. Không bao giờ log, không xuống trình duyệt. */
  master: TingeeCredential;
}

/* ---- Đọc phản hồi của API chỉ-Master (một chỗ, khoan dung) ---- */

const positiveId = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isSafeInteger(v) && v > 0) return v;
  if (typeof v === 'string' && /^[1-9]\d{0,15}$/.test(v.trim())) return Number(v);
  return null;
};

const recordOf = (v: unknown): Record<string, unknown> | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Id từ `data`: số/chuỗi số thẳng, hoặc trường đầu tiên trong `keys` là số dương. */
function idOf(data: unknown, keys: readonly string[]): number | null {
  const direct = positiveId(data);
  if (direct !== null) return direct;
  const record = recordOf(data);
  if (!record) return null;
  for (const key of keys) {
    const id = positiveId(record[key]);
    if (id !== null) return id;
  }
  return null;
}

/** URL phiên liên kết: `data` là chuỗi URL, hoặc `data.url` / `data.link` / `data.sessionUrl`. Chỉ http(s). */
function sessionUrlOf(data: unknown): string | null {
  const record = recordOf(data);
  const candidate = typeof data === 'string' ? data : (record?.url ?? record?.link ?? record?.sessionUrl);
  const url = z.url({ protocol: /^https?$/ }).safeParse(candidate);
  return url.success ? url.data : null;
}

/** Danh sách dòng của một trang: `data.items`, hoặc chính `data` nếu là mảng. */
function itemsOf(data: unknown): { items: unknown[]; totalCount: number | null } | null {
  if (Array.isArray(data)) return { items: data, totalCount: null };
  const record = recordOf(data);
  if (!record || !Array.isArray(record.items)) return null;
  const total = Number(record.totalCount);
  return { items: record.items, totalCount: Number.isFinite(total) ? total : null };
}

/**
 * `creationTime` chỉ đọc được khi chuỗi ISO 8601 mang `Z` hoặc độ lệch múi giờ tường minh; thiếu thì `null` (không đoán
 * múi giờ: `new Date` hiểu giờ không độ lệch là giờ của máy chủ, sai lệch hàng giờ làm merchant cũ trông như vừa tạo).
 */
function creationTimeOf(value: unknown): Date | null {
  if (typeof value !== 'string' || !/T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(value.trim())) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Một dòng `merchant/get-paging` → thông tin merchant; dòng không có id đọc được → `null`. */
function merchantOf(raw: unknown): MasterMerchantInfo | null {
  const record = recordOf(raw);
  const merchantId = record ? idOf(record, ['merchantId', 'id']) : null;
  if (!record || merchantId === null) return null;
  const code = typeof record.code === 'string' && record.code.trim() !== '' ? record.code : null;
  const name = typeof record.name === 'string' ? record.name : null;
  return { merchantId, name, code, creationTime: creationTimeOf(record.creationTime) };
}

class MasterTransportError extends Error {
  override readonly name = 'MasterTransportError';
}

/** `TingeeMasterClient` qua HTTP, ký bằng key Master. */
export class HttpTingeeMasterClient implements TingeeMasterClient {
  private readonly logger = new Logger('TingeeMaster');
  private readonly http: HttpTingeeClient;
  private readonly credential: TingeeCredential;
  private readonly orderStatusTimeoutMs: number;
  private readonly serviceStatusTimeoutMs: number;
  private readonly paymentLinkTimeoutMs: number;
  private readonly now: () => Date;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: TingeeMasterClientOptions) {
    const { master, ...clientOptions } = options;
    this.baseUrl = options.baseUrl;
    this.timeoutMs = options.timeoutMs ?? TINGEE_TIMEOUT_MS;
    this.http = new HttpTingeeClient(clientOptions);
    this.credential = { clientId: master.clientId, secretToken: master.secretToken };
    this.paymentLinkTimeoutMs = options.paymentLinkTimeoutMs ?? TINGEE_PAYMENT_LINK_TIMEOUT_MS;
    this.orderStatusTimeoutMs = options.orderStatusTimeoutMs ?? TINGEE_ORDER_STATUS_TIMEOUT_MS;
    this.serviceStatusTimeoutMs = options.serviceStatusTimeoutMs ?? TINGEE_SERVICE_STATUS_TIMEOUT_MS;
    this.now = options.now ?? (() => new Date());
  }

  /** `data` của một lời gọi thành công, không thì ném lỗi miền. */
  private post(path: string, body: Record<string, unknown>): Promise<unknown> {
    return this.http.post(this.credential, path, body);
  }

  private malformed(path: string): never {
    this.logger.warn({ path }, 'Tingee trả dữ liệu không đúng dạng');
    throw tingeeError(ErrorCode.PAYMENT_PROVIDER_UNAVAILABLE, new MasterTransportError(`${path}: dữ liệu sai dạng`));
  }

  async createMerchant(input: MasterMerchantInput): Promise<number> {
    const path = TINGEE_MERCHANT_CREATE_PATH;
    // Không gửi trường rỗng: Tingee từ chối chuỗi rỗng.
    const body: Record<string, unknown> = {
      name: input.name,
      phoneNumber: input.phoneNumber,
      code: input.code,
      password: randomMerchantPassword(),
    };
    if (input.fullAddress) body.fullAddress = input.fullAddress.slice(0, FULL_ADDRESS_MAX);
    const id = idOf(await this.post(path, body), ['merchantId', 'id']);
    return id ?? this.malformed(path);
  }

  async findMerchant(merchantId: number, hint: { filter?: string } = {}): Promise<MasterMerchantInfo | null> {
    if (hint.filter) {
      const filtered = await this.scanMerchants(merchantId, hint.filter);
      if (filtered) return filtered;
    }
    return this.scanMerchants(merchantId, null);
  }

  /** Đọc các trang `merchant/get-paging` (có thể kèm `filter`) tới khi thấy `merchantId`, hết trang hoặc hết số dòng. */
  private async scanMerchants(merchantId: number, filter: string | null): Promise<MasterMerchantInfo | null> {
    const path = TINGEE_MERCHANT_LIST_PATH;
    for (let page = 0; page < MERCHANT_MAX_PAGES; page += 1) {
      const skipCount = page * MERCHANT_PAGE_SIZE;
      const body: Record<string, unknown> = { skipCount, maxResultCount: MERCHANT_PAGE_SIZE };
      if (filter) body.filter = filter;
      const list = itemsOf(await this.post(path, body)) ?? this.malformed(path);
      for (const raw of list.items) {
        const merchant = merchantOf(raw);
        if (merchant?.merchantId === merchantId) return merchant;
      }
      const next = skipCount + list.items.length;
      if (list.items.length === 0 || (list.totalCount !== null && next >= list.totalCount)) return null;
      if (list.totalCount === null && list.items.length < MERCHANT_PAGE_SIZE) return null;
    }
    this.logger.warn({ path }, 'Danh sách merchant dài hơn giới hạn tìm kiếm');
    return null;
  }

  async ensureShop(merchantId: number, name: string): Promise<number> {
    const path = TINGEE_SHOP_PATH;
    const id = idOf(await this.post(path, { merchantId, name, isActive: true }), ['shopId', 'id']);
    return id ?? this.malformed(path);
  }

  async createBankLinkSession(input: {
    merchantId: number;
    shopId?: number;
    disallowedBanks: string[];
    metadata: string;
  }): Promise<string> {
    const path = TINGEE_BANK_LINK_SESSION_PATH;
    const body: Record<string, unknown> = { merchantId: input.merchantId };
    if (input.shopId !== undefined) body.shopId = input.shopId;
    if (input.disallowedBanks.length > 0) body.disallowedBanks = input.disallowedBanks;
    body.metadata = input.metadata;
    // Không log URL phiên (cho phép liên kết tài khoản của merchant).
    return sessionUrlOf(await this.post(path, body)) ?? this.malformed(path);
  }

  async listBanks(): Promise<BankInfo[]> {
    const path = TINGEE_BANKS_PATH;
    const timestamp = tingeeTimestamp(this.now());
    let json: unknown;
    try {
      const response = await fetch(new URL(path, this.baseUrl), {
        method: 'GET',
        headers: {
          'content-type': 'application/json',
          'x-client-id': this.credential.clientId,
          'x-request-timestamp': timestamp,
          // GET không có body: Tingee ký `timestamp:{}`.
          'x-signature': sign(timestamp, '{}', this.credential.secretToken),
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        this.logger.warn({ path, httpStatus: response.status }, 'Tingee trả lỗi HTTP');
        throw new MasterTransportError(`${path}: HTTP ${response.status}`);
      }
      json = await response.json();
    } catch (err) {
      if (!(err instanceof MasterTransportError)) this.logger.warn({ path }, 'Không đọc được danh sách ngân hàng');
      throw tingeeError(ErrorCode.PAYMENT_PROVIDER_UNAVAILABLE, err instanceof Error ? err : new MasterTransportError(path));
    }
    // Lỗi xác thực (mã 90, 91, 92, 97) cũng trả HTTP 200 nhưng là một object `{ code, … }`, không phải mảng.
    if (!Array.isArray(json)) {
      const code = recordOf(json)?.code;
      this.logger.warn({ path, tingeeCode: typeof code === 'string' || typeof code === 'number' ? String(code) : null }, 'Danh sách ngân hàng sai dạng');
      throw tingeeError(ErrorCode.PAYMENT_PROVIDER_UNAVAILABLE, new MasterTransportError(`${path}: không phải mảng`));
    }
    const banks: BankInfo[] = [];
    for (const raw of json) {
      const row = recordOf(raw);
      if (row && typeof row.code === 'string' && row.code !== '' && typeof row.bin === 'string') {
        banks.push({ code: row.code, bin: row.bin });
      }
    }
    return banks;
  }

  async listAccounts(merchantId: number): Promise<MasterAccount[]> {
    const path = TINGEE_ACCOUNTS_PATH;
    const data = await this.post(path, { merchantId, skipCount: 0, maxResultCount: TINGEE_ACCOUNT_PAGE_SIZE });
    const list = itemsOf(data) ?? this.malformed(path);
    const { accounts, skipped } = parseAccountItems(list.items);
    // Chỉ log số dòng, không bao giờ log nội dung dòng (có số tài khoản).
    if (skipped > 0) this.logger.warn({ path, skipped }, 'Bỏ dòng tài khoản sai dạng');
    if (list.totalCount !== null && list.totalCount > list.items.length) {
      this.logger.warn({ path, totalCount: list.totalCount, received: list.items.length }, 'Danh sách tài khoản bị cắt');
    }
    return accounts;
  }

  async createPaymentLink(merchantId: number, input: PaymentLinkInput): Promise<string> {
    const payload = {
      requestId: randomUUID(),
      merchantId,
      orderId: input.orderId,
      amount: input.amount,
      vaAccountNumber: input.vaAccountNumber,
      expireInMinute: input.expireInMinute,
      returnUrl: input.returnUrl,
      description: input.description,
    };
    const sent = await this.http.send(this.credential, TINGEE_CREATE_LINK_PATH, payload, this.paymentLinkTimeoutMs);
    return resolveCreateLink(sent, true);
  }

  async getGatewayOrder(merchantId: number, orderId: string): Promise<unknown | null> {
    const path = TINGEE_GET_ORDER_PATH;
    const envelope = await this.http.reply(
      this.credential,
      path,
      { requestId: randomUUID(), merchantId, orderId },
      this.orderStatusTimeoutMs,
      [TINGEE_ORDER_NOT_FOUND_CODE],
    );
    if (envelope.code === TINGEE_ORDER_NOT_FOUND_CODE) return null;
    return this.http.dataOf(path, envelope);
  }

  async getMerchantServiceStatus(merchantId: number): Promise<MerchantServiceStatus> {
    const path = TINGEE_ACCOUNTS_PATH;
    const sent = await this.http.send(
      this.credential,
      path,
      { merchantId, skipCount: 0, maxResultCount: 1 },
      this.serviceStatusTimeoutMs,
    );
    if (sent.kind === 'failed') {
      this.logger.warn({ path, reason: sent.reason, httpStatus: sent.httpStatus }, 'Dò dịch vụ: không gọi được Tingee');
      return { status: 'unknown' };
    }
    const { envelope, httpStatus } = sent;
    if (!envelope) {
      this.logger.warn({ path, httpStatus }, 'Dò dịch vụ: phản hồi Tingee không đúng dạng');
      return { status: 'unknown' };
    }
    if (envelope.code === '00') return httpStatus >= 200 && httpStatus < 300 ? { status: 'active' } : { status: 'unknown' };
    // Mã của key Master (402, 2008, 92…) và mã lạ: không kết luận gì về merchant con.
    const reason = masterServiceReasonOf(envelope.code);
    this.logger.warn({ path, httpStatus, tingeeCode: envelope.code, serviceReason: reason }, 'Dò dịch vụ: Tingee từ chối');
    return reason ? { status: 'suspended', reason } : { status: 'unknown' };
  }

  verifyWebhook(input: { timestamp: string | undefined; signature: string | undefined; rawBody: Buffer }): WebhookCheck {
    if (!input.timestamp) return 'bad_timestamp';
    const sent = parseTingeeTimestamp(input.timestamp);
    if (!sent) return 'bad_timestamp';
    if (Math.abs(this.now().getTime() - sent.getTime()) > TINGEE_WEBHOOK_MAX_SKEW_MS) return 'bad_timestamp';
    if (!input.signature) return 'bad_signature';
    const signature = input.signature.trim().toLowerCase();
    return verifySignature(input.timestamp, input.rawBody.toString('utf8'), this.credential.secretToken, signature)
      ? 'ok'
      : 'bad_signature';
  }

  urlValidationReply(plainToken: string): string {
    return urlValidationToken(this.credential.secretToken, plainToken);
  }
}
