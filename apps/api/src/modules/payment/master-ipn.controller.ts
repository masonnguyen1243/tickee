import type { IncomingMessage } from 'node:http';
import { Controller, HttpCode, Inject, Logger, Post, Req } from '@nestjs/common';
import { ErrorCode, ORDER_CODE_PATTERN, TINGEE_IPN_PATH } from '@tickee/contracts';
import { OpsAlerts } from '../../platform/alerts/index.js';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { AppError, Public } from '../../platform/http/index.js';
import { organizationOfMerchant } from '../organizer/index.js';
import { TINGEE_MASTER, type TingeeMasterClient } from '../tingee/index.js';
import { BANK_LINK_WEBHOOK_SETTINGS, type BankLinkWebhookSettings } from './bank-link-webhook.controller.js';
import { BankLinkWebhookProcessor, isBankLinkWebhook } from './bank-link-webhook.processor.js';
import { IPN_ACK, IPN_MAX_BODY_BYTES, isBalanceChangeWebhook, readRawBody } from './ipn.controller.js';
import { IpnFailureMonitor, isServerError } from './ipn-failure-alert.js';
import { PAYMENT_UNMATCHED_ALERT, IpnProcessor, TingeeIpn } from './ipn-processor.js';
import { answerSharedUrlValidation, isUrlValidationRequest, type UrlValidationResponse } from './ipn-url-validation.js';

/*
 * IPN CHUNG của nhà cung cấp cho mọi BTC theo mô hình Master Merchant: `POST /v1/payments/tingee/ipn` (không có khóa trên
 * đường dẫn), `@Public` với guard người dùng, ký bằng secret của key Master (HMAC-SHA512 `timestamp:body`, như mọi webhook
 * của nhà cung cấp). Đường cũ theo BTC `POST /v1/payments/tingee/ipn/:ipnKey` (`ipn.controller.ts`) vẫn chạy song song cho
 * BTC còn credential riêng, tới khi Task 10 gỡ.
 *
 * Thứ tự: đọc byte thô (tối đa 64 KB; parser JSON toàn cục bỏ qua tiền tố `TINGEE_IPN_PATH`) → request xác thực URL thì trả
 * `{plainToken, encryptedToken}` ký bằng secret Master (chỉ khi chứng minh đúng key Master), dừng → `verifyWebhook` (sai →
 * 401 `IPN_SIGNATURE_INVALID`) → webhook `balance-change` thì ACK, dừng → parse JSON + `TingeeIpn` và đọc `merchantId` (sai
 * hay thiếu → 400, nhà cung cấp gửi lại) → BTC CHỈ qua `organizationOfMerchant(merchantId)`: không có → cảnh báo vận hành
 * `payment_unmatched`, ACK `00`, không lưu và không đụng Đơn nào; có → `IpnProcessor.process(organizationId, ipn)` rồi ACK.
 * `merchantId` của BTC A mà `orderId` của BTC B: lõi xử lý chỉ cho Đơn của chính BTC A đổi, còn lại là mục chưa khớp của A.
 *
 * Hình dạng IPN thật của Master chưa quan sát được (theo tài liệu), nên mỗi lần từ chối ghi MỘT dòng `warn` với lý do, TÊN
 * các trường của body và TÊN các header có mặt: để lần thử UAT kế tiếp chẩn đoán được mà không log giá trị, body, chữ ký hay
 * secret.
 */

/** Lý do từ chối (chỉ để log). */
type SharedIpnRejection =
  | 'bad_timestamp'
  | 'bad_signature'
  | 'invalid_json'
  | 'invalid_payload'
  | 'missing_merchant_id';

/** Phản hồi 200: ACK IPN, hoặc phản hồi xác thực URL. */
export type SharedIpnReply = typeof IPN_ACK | UrlValidationResponse;

const headerOf = (req: IncomingMessage, name: string): string | undefined => {
  const value = req.headers[name];
  return typeof value === 'string' ? value : undefined;
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const parseJson = (body: string): unknown => {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
};

/** Số tên tối đa ghi vào log (trường body, header). */
const MAX_NAMES = 40;
/** Tên chỉ gồm ký tự an toàn: tên lạ (có thể do người gọi chưa xác thực tự đặt) không vào log nguyên văn. */
const SAFE_NAME = /^[A-Za-z0-9_.-]{1,64}$/;
const namesForLog = (names: readonly string[]): string[] =>
  names.slice(0, MAX_NAMES).map((name) => (SAFE_NAME.test(name) ? name : '(tên lạ)'));

/** Tên các khóa cấp cao nhất của body JSON object (không có giá trị); body khác → `[]`. */
const bodyFieldNames = (json: unknown): string[] => (isRecord(json) ? namesForLog(Object.keys(json)) : []);

/**
 * `merchantId` đọc khoan dung như `positiveId` của `master.client.ts`: số nguyên dương an toàn, hoặc chuỗi số nguyên dương
 * (không số 0 đầu, tối đa 16 chữ số). Không đúng → `null`.
 */
export function positiveMerchantId(value: unknown): number | null {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return value;
  if (typeof value === 'string' && /^[1-9]\d{0,15}$/.test(value.trim())) {
    // Chuỗi 16 chữ số có thể vượt `MAX_SAFE_INTEGER`: `Number` làm tròn sang id của merchant khác.
    const id = Number(value);
    return Number.isSafeInteger(id) ? id : null;
  }
  return null;
}

@Public()
@Controller(TINGEE_IPN_PATH.replace(/^\/v1\//, ''))
export class MasterIpnController {
  private readonly logger = new Logger('MasterIpnController');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(TINGEE_MASTER) private readonly master: TingeeMasterClient,
    @Inject(IpnProcessor) private readonly processor: IpnProcessor,
    @Inject(BankLinkWebhookProcessor) private readonly bankLink: BankLinkWebhookProcessor,
    @Inject(IpnFailureMonitor) private readonly failures: IpnFailureMonitor,
    @Inject(OpsAlerts) private readonly alerts: OpsAlerts,
    @Inject(BANK_LINK_WEBHOOK_SETTINGS) private readonly settings: BankLinkWebhookSettings,
  ) {}

  /**
   * `200 {"code":"00","message":"Success"}` khi chữ ký đúng và IPN đã xử lý (kể cả IPN lặp, `merchantId` lạ, webhook biến
   * động số dư); `401 IPN_SIGNATURE_INVALID` timestamp hoặc chữ ký sai; `413` body > 64 KB; `400 VALIDATION_FAILED` chữ ký
   * đúng nhưng JSON hỏng, sai schema hay thiếu `merchantId`; request xác thực URL: `200 {"plainToken","encryptedToken"}` hoặc
   * `400`. Luật `ipn_failures`: 401 đếm `signature` (chỉ khi request tự nhận là key Master qua `x-client-id`), 400 body hỏng
   * đếm `invalid_body`, 5xx đếm `server_error`.
   */
  @Post()
  @HttpCode(200)
  async receive(@Req() req: IncomingMessage): Promise<SharedIpnReply> {
    const progress = { readingBody: false };
    try {
      return await this.handle(req, progress);
    } catch (err) {
      // Lỗi stream khi đang đọc body mà request chưa nhận đủ: client ngắt kết nối, không phải lỗi của Tickee. Endpoint công
      // khai: không đếm, kẻo người lạ ngắt kết nối giữa chừng làm kêu (hoặc làm tê liệt) cảnh báo `ipn_failures`.
      const clientGone = progress.readingBody && !req.complete;
      if (isServerError(err) && !clientGone) await this.failures.record('server_error');
      throw err;
    }
  }

  private async handle(req: IncomingMessage, progress: { readingBody: boolean }): Promise<SharedIpnReply> {
    progress.readingBody = true;
    const rawBody = await readRawBody(req, IPN_MAX_BODY_BYTES);
    progress.readingBody = false;
    const body = rawBody.toString('utf8');
    const webhookType = headerOf(req, 'webhook-type');

    // Trước bước kiểm chữ ký: nhà cung cấp không ký request xác thực URL theo công thức webhook.
    if (isUrlValidationRequest(webhookType, body)) return this.validateUrl(parseJson(body));

    const check = this.master.verifyWebhook({
      timestamp: headerOf(req, 'x-request-timestamp'),
      signature: headerOf(req, 'x-signature'),
      rawBody,
    });
    if (check !== 'ok') {
      this.reject(req, check, body);
      // Endpoint công khai: chỉ request tự nhận là của key Master (cấu hình nhà cung cấp sai) mới được đếm cho cảnh báo vận
      // hành; request ẩn danh sai chữ ký không được làm kêu hay làm tê liệt cảnh báo.
      if (headerOf(req, 'x-client-id') === this.settings.masterClientId) await this.failures.record('signature');
      throw new AppError(ErrorCode.IPN_SIGNATURE_INVALID, 'Chữ ký IPN không hợp lệ.');
    }

    // Một URL nhận mọi loại thông báo: webhook liên kết ngân hàng gửi về đây cũng được xử lý (chữ ký Master đã kiểm ở trên),
    // như khi gửi tới đường riêng `/v1/payments/tingee/bank-link`.
    if (isBankLinkWebhook(webhookType, parseJson(body))) {
      await this.bankLink.process(parseJson(body), headerOf(req, 'x-request-timestamp'));
      return IPN_ACK;
    }

    if (isBalanceChangeWebhook(webhookType)) {
      // Cùng giao dịch đã báo qua IPN thanh toán: ACK để nhà cung cấp không gửi lại; không parse, không lưu, không log body.
      this.logger.log({ webhookType: 'balance-change' }, 'Bỏ qua webhook biến động số dư (đối soát Đơn bằng IPN thanh toán)');
      return IPN_ACK;
    }

    const json = parseJson(body);
    if (json === undefined) return await this.invalid(req, 'invalid_json', body, 'Body IPN không phải JSON.');
    const parsed = TingeeIpn.safeParse(json);
    if (!parsed.success) {
      const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.') || '(body)'))];
      return await this.invalid(req, 'invalid_payload', body, 'Body IPN không hợp lệ.', fields);
    }
    const ipn = parsed.data;
    const merchantId = positiveMerchantId(isRecord(json) ? json.merchantId : undefined);
    if (merchantId === null) {
      return await this.invalid(req, 'missing_merchant_id', body, 'Body IPN thiếu merchantId.');
    }

    // BTC chỉ tìm được qua merchantId của merchant con `ready`; không tin gì khác trong body.
    const organizationId = await organizationOfMerchant(this.db.orm, merchantId);
    if (!organizationId) {
      await this.unmatched(merchantId, ipn);
      return IPN_ACK;
    }
    await this.processor.process(organizationId, ipn);
    return IPN_ACK;
  }

  /**
   * IPN ký đúng nhưng `merchantId` không thuộc BTC `ready` nào (lạ, đã chuyển, hay BTC đang `conflict`): không lưu gì, không
   * đụng Đơn nào. Log `error` có marker và báo kênh cảnh báo vận hành (chống lặp theo `merchantId` + mã giao dịch hoặc mã
   * Đơn; raise không bao giờ ném). Mã Đơn khác định dạng Tickee là dữ liệu của merchant: không log.
   */
  private async unmatched(merchantId: number, ipn: TingeeIpn): Promise<void> {
    const orderCode = ORDER_CODE_PATTERN.test(ipn.orderId) ? ipn.orderId : null;
    const context = { merchantId, orderCode: orderCode ?? undefined, status: ipn.status };
    this.logger.error(
      { ...context, alert: PAYMENT_UNMATCHED_ALERT },
      'IPN chung của merchant không thuộc BTC `ready` nào; bỏ qua (không lưu, không đổi Đơn)',
    );
    await this.alerts.raise({
      kind: PAYMENT_UNMATCHED_ALERT,
      subjects: [`merchant:${merchantId}:${ipn.providerTransactionCode ?? orderCode ?? ipn.status}`.slice(0, 200)],
      details: {
        merchantId,
        orderCode,
        providerTransactionCode: ipn.providerTransactionCode,
        status: ipn.status,
        reason: 'merchant_unknown',
      },
    });
  }

  /** Chữ ký đúng mà body không dùng được: log chẩn đoán, đếm `invalid_body`, rồi 400 (nhà cung cấp gửi lại). */
  private async invalid(
    req: IncomingMessage,
    reason: Extract<SharedIpnRejection, 'invalid_json' | 'invalid_payload' | 'missing_merchant_id'>,
    body: string,
    message: string,
    fields?: string[],
  ): Promise<never> {
    this.reject(req, reason, body, fields);
    await this.failures.record('invalid_body');
    throw new AppError(ErrorCode.VALIDATION_FAILED, message);
  }

  /**
   * MỘT dòng `warn` cho mỗi lần từ chối: `reason`, tên các trường của body (`bodyFields`), tên các header (`headerNames`) và
   * `webhookType` ngắn. `fields`: tên trường lỗi của schema. Không giá trị, không body, không chữ ký, không secret.
   */
  private reject(req: IncomingMessage, reason: SharedIpnRejection, body: string, fields?: string[]): void {
    this.logger.warn(
      {
        reason,
        bodyFields: bodyFieldNames(parseJson(body)),
        headerNames: namesForLog(Object.keys(req.headers)),
        webhookType: headerOf(req, 'webhook-type')?.trim().toLowerCase().slice(0, 64) || null,
        ...(fields ? { fields: namesForLog(fields) } : {}),
      },
      'Từ chối IPN chung',
    );
  }

  /**
   * Trả lời xác thực URL bằng secret Master, chỉ khi request chứng minh đúng key Master (`answerSharedUrlValidation`: `clientId`
   * và `timestamp` có và hợp lệ). Không thì 400, không kèm token. Không log token hay secret.
   */
  private validateUrl(json: unknown): UrlValidationResponse {
    const answer = answerSharedUrlValidation(json, { masterClientId: this.settings.masterClientId, now: Date.now() });
    if (!answer.ok) {
      this.logger.warn({ reason: answer.reason }, 'Từ chối xác thực URL IPN chung');
      throw new AppError(ErrorCode.VALIDATION_FAILED, 'Request xác thực URL không hợp lệ.');
    }
    return { plainToken: answer.plainToken, encryptedToken: this.master.urlValidationReply(answer.plainToken) };
  }
}
