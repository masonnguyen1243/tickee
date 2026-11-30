import type { IncomingMessage } from 'node:http';
import { Controller, HttpCode, Inject, Logger, Param, Post, Req } from '@nestjs/common';
import { ErrorCode, ORDER_CODE_PATTERN, TINGEE_IPN_PATH } from '@tickee/contracts';
import type { SecretBox } from '../../platform/crypto/index.js';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { AppError, Public } from '../../platform/http/index.js';
import { orderForPayment } from '../ordering/index.js';
import { ipnRecipientOf, payoutAccountCredentialOf, type IpnCredential } from '../organizer/index.js';
import { parseTingeeTimestamp, verifySignature } from '../tingee/index.js';
import { IpnFailureMonitor, isServerError } from './ipn-failure-alert.js';
import { IpnProcessor, TingeeIpn } from './ipn-processor.js';
import {
  answerUrlValidation,
  isUrlValidationRequest,
  type UrlValidationRejection,
  type UrlValidationResponse,
} from './ipn-url-validation.js';

/*
 * Endpoint nhận IPN của Tingee (Story 3.5, AD-7): `POST /v1/payments/tingee/ipn/:ipnKey`, `@Public` với guard người
 * dùng. Thứ tự: tra BTC theo `ipnKey` (lạ → 404, chưa đọc byte body nào) → đọc byte thô tối đa 64 KB (parser JSON toàn
 * cục bỏ qua tiền tố `TINGEE_IPN_PATH`) → request xác thực URL của Tingee (`webhook-type: url-validation`,
 * `ipn-url-validation.ts`) thì trả `{plainToken, encryptedToken}` và dừng → kiểm `x-request-timestamp` và `x-signature`
 * trên đúng byte nhận được → webhook biến động số dư (`webhook-type: balance-change`) thì ACK và dừng → parse JSON +
 * schema → (chỉ khớp secret của credential đã thay: ràng với Đơn của credential đó) → lõi xử lý (`IpnProcessor`). Không bao giờ log secret, chữ ký, token xác thực, raw body hay `customerEmail`.
 * Request IPN kết thúc bằng 401, 400 body hỏng hay 5xx được ghi nhận cho luật cảnh báo `ipn_failures` (Story 4.6-e,
 * `IpnFailureMonitor`); ghi nhận không đổi mã trả về hay log. Request xác thực URL bị từ chối (400) không được ghi nhận:
 * đó là lỗi cấu hình lúc BTC thiết lập, không phải IPN lỗi.
 */

/** Token DI của cấu hình IPN. */
export const IPN_SETTINGS = Symbol('IPN_SETTINGS');

export interface IpnSettings {
  /** Giải mã Secret Token Tingee của BTC (khóa `TINGEE_CREDENTIAL_KEYS`). */
  secretBox: SecretBox;
}

/** Body IPN lớn hơn chừng này byte → 413. */
export const IPN_MAX_BODY_BYTES = 64 * 1024;

/** `x-request-timestamp` lệch đồng hồ server quá chừng này (cả hai chiều) → từ chối. */
export const IPN_MAX_SKEW_MS = 10 * 60 * 1000;

/** Phản hồi thành công mà Tingee chờ (kể cả IPN lặp). */
export const IPN_ACK = { code: '00', message: 'Success' } as const;

/** `ipnKey` do `organizer` sinh: base64url 128 bit. Dạng khác không thể có BTC nào → 404 mà không cần tra DB. */
const IPN_KEY_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

/** Lý do từ chối chữ ký (chỉ để log). */
export type IpnSignatureRejection =
  | 'timestamp_missing'
  | 'timestamp_invalid'
  | 'timestamp_skew'
  | 'signature_missing'
  | 'no_credential'
  | 'signature_mismatch';

/**
 * Lý do từ chối IPN chỉ khớp secret của credential đã thay mà không ràng được với Đơn của credential đó (chỉ để log):
 * body không đọc được (JSON/schema hỏng), mã sai `ORDER_CODE_PATTERN`, không có Đơn, Đơn thuộc BTC khác, Đơn chưa có
 * link thanh toán, Đơn có link tạo bằng credential khác.
 */
export type RetiredKeyRejection =
  | 'retired_key_unreadable_body'
  | 'retired_key_invalid_order_code'
  | 'retired_key_order_not_found'
  | 'retired_key_other_organization'
  | 'retired_key_order_without_link'
  | 'retired_key_other_credential';

/** Kết quả kiểm chữ ký IPN. */
export type IpnSignatureCheck =
  | { ok: false; reason: IpnSignatureRejection }
  /** Khớp secret của credential hiện hành: có hiệu lực với mọi IPN của BTC. */
  | { ok: true; current: true }
  /**
   * Chỉ khớp secret của credential đã thay: id mọi credential cũ khớp (thường một; nhiều hơn khi BTC từng nhập lại cùng
   * Secret Token). Chỉ có hiệu lực với IPN của Đơn có link tạo bằng một trong các credential này (AD-35).
   */
  | { ok: true; current: false; retiredCredentialIds: string[] };

/**
 * Kiểm `x-request-timestamp` (`yyyyMMddHHmmssSSS` UTC+7, lệch `now` không quá `IPN_MAX_SKEW_MS` theo cả hai chiều) và
 * `x-signature` = HMAC-SHA512(`timestamp:body`). Thử secret của credential hiện hành trước (khớp thì không cần ràng gì
 * thêm), rồi secret của các credential đã thay; trả các credential cũ đã khớp để bên gọi ràng với Đơn.
 */
export function checkIpnSignature(input: {
  timestamp: string | undefined;
  signature: string | undefined;
  body: string;
  credentials: readonly Pick<IpnCredential, 'id' | 'secretToken' | 'current'>[];
  now: number;
}): IpnSignatureCheck {
  const reject = (reason: IpnSignatureRejection) => ({ ok: false, reason }) as const;
  if (!input.timestamp) return reject('timestamp_missing');
  const sent = parseTingeeTimestamp(input.timestamp);
  if (!sent) return reject('timestamp_invalid');
  if (Math.abs(input.now - sent.getTime()) > IPN_MAX_SKEW_MS) return reject('timestamp_skew');
  if (!input.signature) return reject('signature_missing');
  if (input.credentials.length === 0) return reject('no_credential');
  const signature = input.signature.trim().toLowerCase();
  const timestamp = input.timestamp;
  const matches = (credential: Pick<IpnCredential, 'secretToken'>) =>
    verifySignature(timestamp, input.body, credential.secretToken, signature);
  if (input.credentials.some((credential) => credential.current && matches(credential))) return { ok: true, current: true };
  const retiredCredentialIds = input.credentials
    .filter((credential) => !credential.current && matches(credential))
    .map((credential) => credential.id);
  return retiredCredentialIds.length > 0
    ? { ok: true, current: false, retiredCredentialIds }
    : reject('signature_mismatch');
}

/** Body IPN đã parse (JSON + `TingeeIpn`), hoặc lý do hỏng kèm tên trường lỗi (không có giá trị). */
type ParsedIpnBody =
  | { ok: true; ipn: TingeeIpn }
  | { ok: false; reason: 'invalid_json' | 'invalid_payload'; fields: string[] };

function parseIpnBody(body: string): ParsedIpnBody {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return { ok: false, reason: 'invalid_json', fields: [] };
  }
  const parsed = TingeeIpn.safeParse(json);
  if (parsed.success) return { ok: true, ipn: parsed.data };
  const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.') || '(body)'))];
  return { ok: false, reason: 'invalid_payload', fields };
}

const tooLarge = () =>
  new AppError(ErrorCode.VALIDATION_FAILED, `Body IPN vượt ${IPN_MAX_BODY_BYTES} byte.`, { status: 413 });

/**
 * Đọc byte thô của request, tối đa `limit` byte: `content-length` lớn hơn → 413 ngay, không đọc; đọc vượt (chunked) →
 * 413, phần còn lại bị bỏ. Body đã bị parser khác đọc mất → ném (lỗi cấu hình: 500).
 */
export function readRawBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > limit) return Promise.reject(tooLarge());
  if (req.readableEnded) return Promise.reject(new Error('Body IPN đã bị đọc trước handler (parser toàn cục?)'));
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const cleanup = () => {
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('close', onClose);
    };
    const onData = (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        cleanup();
        // Bỏ phần còn lại (stream vẫn chảy, không giữ trong bộ nhớ).
        req.resume();
        reject(tooLarge());
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = () => {
      cleanup();
      resolve(Buffer.concat(chunks, size));
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const onClose = () => {
      cleanup();
      reject(new AppError(ErrorCode.VALIDATION_FAILED, 'Request IPN bị ngắt giữa chừng.'));
    };
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('close', onClose);
  });
}

/** Request IPN đang ở bước nào (để không đếm client ngắt kết nối khi đang gửi body là IPN lỗi). */
interface ReceiveProgress {
  readingBody: boolean;
}

/**
 * `webhook-type` của webhook biến động số dư (kênh "QR code" trên portal Tingee): mỗi khoản tiền vào tài khoản nhận,
 * kể cả tiền trả qua link. Body có `accountNumber`, `vaAccountNumber`, `transactionCode`, `amount`, `content`… nhưng
 * không có `orderId`, không theo schema `TingeeIpn`. Tickee không dùng: ký đúng thì ACK và bỏ qua.
 */
export const BALANCE_CHANGE_WEBHOOK_TYPE = 'balance-change';

/** Header `webhook-type` là `balance-change` (không phân biệt hoa thường, bỏ khoảng trắng hai đầu). */
export function isBalanceChangeWebhook(webhookType: string | undefined): boolean {
  return webhookType?.trim().toLowerCase() === BALANCE_CHANGE_WEBHOOK_TYPE;
}

/** `webhook-type` để log (chẩn đoán loại webhook lạ): chữ thường, bỏ khoảng trắng, tối đa 64 ký tự; không có → `null`. */
const webhookTypeForLog = (webhookType: string | undefined): string | null =>
  webhookType?.trim().toLowerCase().slice(0, 64) || null;

/** Phản hồi 200 của endpoint: ACK IPN, hoặc phản hồi xác thực URL IPN. */
export type IpnReply = typeof IPN_ACK | UrlValidationResponse;

const headerOf = (req: IncomingMessage, name: string): string | undefined => {
  const value = req.headers[name];
  return typeof value === 'string' ? value : undefined;
};

@Public()
@Controller(TINGEE_IPN_PATH.replace(/^\/v1\//, ''))
export class TingeeIpnController {
  private readonly logger = new Logger('TingeeIpnController');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(IPN_SETTINGS) private readonly settings: IpnSettings,
    @Inject(IpnProcessor) private readonly processor: IpnProcessor,
    @Inject(IpnFailureMonitor) private readonly failures: IpnFailureMonitor,
  ) {}

  /**
   * `200 {"code":"00","message":"Success"}` khi đã xử lý (kể cả IPN lặp hay nhánh chỉ lưu). `404 NOT_FOUND` `ipnKey` lạ;
   * `413` body > 64 KB; `401 IPN_SIGNATURE_INVALID` timestamp hoặc chữ ký sai, hoặc chỉ khớp secret của credential đã
   * thay mà không ràng được với Đơn có link tạo bằng credential đó (không lưu gì); `400 VALIDATION_FAILED` chữ ký đúng
   * nhưng JSON/schema hỏng (Tingee gửi lại).
   * Request xác thực URL: `200 {"plainToken","encryptedToken"}`; `400 VALIDATION_FAILED` body hỏng, BTC không có
   * credential hiện hành, hoặc `clientId` khác credential hiện hành (không lưu gì).
   * Webhook biến động số dư (`webhook-type: balance-change`) ký đúng: `200` ACK, bỏ qua (không parse, không lưu); ký sai
   * vẫn `401` như IPN.
   * Luật `ipn_failures` (Story 4.6-e): 401 đếm `signature`, 400 body hỏng đếm `invalid_body`, mọi lỗi thành 5xx đếm
   * `server_error`; không đếm 404, 413, client ngắt kết nối khi đang gửi body, hay request xác thực URL bị từ chối.
   */
  @Post(':ipnKey')
  @HttpCode(200)
  async receive(@Param('ipnKey') ipnKey: string, @Req() req: IncomingMessage): Promise<IpnReply> {
    const progress: ReceiveProgress = { readingBody: false };
    try {
      return await this.handle(ipnKey, req, progress);
    } catch (err) {
      // Lỗi stream khi đang đọc body mà request chưa nhận đủ: client ngắt kết nối, không phải lỗi của Tickee.
      const clientGone = progress.readingBody && !req.complete;
      if (isServerError(err) && !clientGone) await this.failures.record('server_error');
      throw err;
    }
  }

  private async handle(ipnKey: string, req: IncomingMessage, progress: ReceiveProgress): Promise<IpnReply> {
    const recipient = IPN_KEY_PATTERN.test(ipnKey)
      ? await ipnRecipientOf(this.db.orm, this.settings.secretBox, ipnKey)
      : null;
    if (!recipient) {
      this.logger.warn({ reason: 'unknown_ipn_key' }, 'IPN Tingee tới ipnKey không thuộc BTC nào');
      throw new AppError(ErrorCode.NOT_FOUND, 'Không tìm thấy tài nguyên.');
    }
    const { organizationId } = recipient;

    progress.readingBody = true;
    const body = (await readRawBody(req, IPN_MAX_BODY_BYTES)).toString('utf8');
    progress.readingBody = false;
    const webhookType = headerOf(req, 'webhook-type');
    // Trước bước kiểm chữ ký: Tingee không ký request xác thực URL theo công thức IPN.
    if (isUrlValidationRequest(webhookType, body)) {
      return this.validateUrl(organizationId, recipient.credentials, body);
    }
    const signature = checkIpnSignature({
      timestamp: headerOf(req, 'x-request-timestamp'),
      signature: headerOf(req, 'x-signature'),
      body,
      credentials: recipient.credentials,
      now: Date.now(),
    });
    if (!signature.ok) throw await this.rejected(organizationId, signature.reason, webhookType);

    if (isBalanceChangeWebhook(webhookType)) {
      // Kênh "QR code" (biến động số dư) của Tingee: cùng giao dịch đã báo qua IPN `payment-link`. ACK để Tingee không
      // gửi lại; không parse, không lưu, không đếm lỗi. Không log body (số tài khoản, nội dung chuyển khoản). Chỉ khớp
      // secret của credential đã thay vẫn ACK (không có gì đổi), nhưng ghi `retiredKey` để thấy key cũ còn được dùng.
      this.logger.log(
        { organizationId, webhookType: BALANCE_CHANGE_WEBHOOK_TYPE, retiredKey: !signature.current },
        'Bỏ qua webhook biến động số dư của Tingee (Tickee đối soát Đơn bằng IPN payment-link)',
      );
      return IPN_ACK;
    }

    const payload = parseIpnBody(body);
    if (!signature.current) {
      // Secret cũ (có thể đã lộ: lý do thường gặp để đổi key) chỉ có hiệu lực với Đơn có link tạo trước khi đổi key.
      const unbound = await this.retiredKeyRejection(organizationId, payload, signature.retiredCredentialIds);
      if (unbound) throw await this.rejected(organizationId, unbound, webhookType);
    }
    if (!payload.ok) {
      // Chỉ log tên trường lỗi, không log giá trị.
      this.logger.error(
        { organizationId, reason: payload.reason, fields: payload.fields, webhookType: webhookTypeForLog(webhookType) },
        'IPN Tingee đúng chữ ký nhưng body không phải JSON hoặc sai schema',
      );
      await this.failures.record('invalid_body');
      throw new AppError(
        ErrorCode.VALIDATION_FAILED,
        payload.reason === 'invalid_json' ? 'Body IPN không phải JSON.' : 'Body IPN không hợp lệ.',
      );
    }

    await this.processor.process(organizationId, payload.ipn);
    return IPN_ACK;
  }

  /**
   * Trả lời request xác thực URL IPN bằng credential hiện hành của BTC (`answerUrlValidation`). Từ chối → log warn
   * `{organizationId, reason}` (kèm tên trường lỗi khi body hỏng) rồi ném 400; không lưu gì, không ghi nhận vào
   * `IpnFailureMonitor`. Không log `plainToken`, `encryptedToken`, secret hay body.
   */
  private validateUrl(
    organizationId: string,
    credentials: readonly IpnCredential[],
    body: string,
  ): UrlValidationResponse {
    const answer = answerUrlValidation(body, credentials);
    if (answer.ok) {
      this.logger.log({ organizationId }, 'Trả lời xác thực URL IPN của Tingee');
      return answer.response;
    }
    const messages: Record<UrlValidationRejection, string> = {
      url_validation_invalid_body: 'Body xác thực URL IPN không hợp lệ.',
      url_validation_no_credential: 'BTC chưa kết nối key Tingee.',
      url_validation_client_mismatch: 'Client ID không khớp key Tingee đang kết nối với Tickee.',
    };
    this.logger.warn(
      answer.reason === 'url_validation_invalid_body'
        ? { organizationId, reason: answer.reason, fields: answer.fields }
        : { organizationId, reason: answer.reason },
      'Từ chối xác thực URL IPN của Tingee',
    );
    throw new AppError(ErrorCode.VALIDATION_FAILED, messages[answer.reason]);
  }

  /**
   * Log warn `{organizationId, reason, webhookType}`, ghi nhận IPN lỗi `signature`, rồi trả lỗi 401 để ném. Không lưu
   * gì.
   */
  private async rejected(
    organizationId: string,
    reason: IpnSignatureRejection | RetiredKeyRejection,
    webhookType: string | undefined,
  ): Promise<AppError> {
    this.logger.warn(
      { organizationId, reason, webhookType: webhookTypeForLog(webhookType) },
      reason.startsWith('retired_key_')
        ? 'Từ chối IPN Tingee: ký bằng key cũ nhưng không thuộc Đơn có link tạo bằng key đó'
        : 'Từ chối IPN Tingee: chữ ký hoặc timestamp không hợp lệ',
    );
    await this.failures.record('signature');
    return new AppError(ErrorCode.IPN_SIGNATURE_INVALID, 'Chữ ký IPN không hợp lệ.');
  }

  /**
   * IPN chỉ khớp secret của các credential đã thay `credentialIds`: hợp lệ (`null`) khi `orderId` là Đơn của chính BTC có
   * link tạo bằng một trong các credential đó (`orders.payout_account_id` → `payout_accounts.tingee_credential_id`; tài
   * khoản chụp ở TX2 không đổi sau đó). IPN `success` hay IPN trạng thái đều như nhau. Không thì lý do từ chối.
   */
  private async retiredKeyRejection(
    organizationId: string,
    payload: ParsedIpnBody,
    credentialIds: readonly string[],
  ): Promise<RetiredKeyRejection | null> {
    if (!payload.ok) return 'retired_key_unreadable_body';
    if (!ORDER_CODE_PATTERN.test(payload.ipn.orderId)) return 'retired_key_invalid_order_code';
    const order = await orderForPayment(this.db.orm, payload.ipn.orderId);
    if (!order) return 'retired_key_order_not_found';
    if (order.organizationId !== organizationId) return 'retired_key_other_organization';
    if (order.payoutAccountId === null) return 'retired_key_order_without_link';
    const credentialId = await payoutAccountCredentialOf(this.db.orm, order.payoutAccountId);
    if (!credentialId || !credentialIds.includes(credentialId)) return 'retired_key_other_credential';
    return null;
  }
}
