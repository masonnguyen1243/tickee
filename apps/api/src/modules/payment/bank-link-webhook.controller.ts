import type { IncomingMessage } from 'node:http';
import { Controller, HttpCode, Inject, Logger, Post, Req } from '@nestjs/common';
import { ErrorCode, TINGEE_BANK_LINK_WEBHOOK_PATH } from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { z } from 'zod';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { AppError, Public } from '../../platform/http/index.js';
import { BOSS } from '../../platform/jobs/index.js';
import { activateLinkedAccount, DefaultPayoutQueues, organizationOfMerchant } from '../organizer/index.js';
import { parseTingeeTimestamp, TINGEE_MASTER, type TingeeMasterClient } from '../tingee/index.js';
import { IpnFailureMonitor, isServerError } from './ipn-failure-alert.js';
import { IPN_ACK, IPN_MAX_BODY_BYTES, readRawBody } from './ipn.controller.js';
import { answerSharedUrlValidation, URL_VALIDATION_EVENT, type UrlValidationResponse } from './ipn-url-validation.js';

/*
 * Webhook liên kết ngân hàng (Bank Link) của nhà cung cấp: `POST /v1/payments/tingee/bank-link`, MỘT URL chung cho mọi BTC,
 * `@Public` với guard người dùng, ký bằng key Master (cấu hình kiểu API Credentials trên portal). Parser JSON toàn cục bỏ
 * qua đường dẫn này (`identity.module.ts`): handler đọc byte thô (tối đa 64 KB) để kiểm chữ ký trên đúng byte nhận được.
 *
 * Thứ tự: đọc byte thô → request xác thực URL (`webhook-type: url-validation`) thì trả `{plainToken, encryptedToken}` ký bằng
 * secret Master, dừng → kiểm `x-request-timestamp` và `x-signature` (sai → 401 `IPN_SIGNATURE_INVALID`) → chỉ xử lý webhook
 * `bank-link` (header `webhook-type` hoặc body `type`; loại khác ACK) → `status` khác `success` thì ACK → tìm BTC CHỈ qua
 * `organizationOfMerchant(merchantId)` (không bao giờ qua `metadata`) → `activateLinkedAccount`. Chữ ký đúng thì luôn ACK
 * `00` (kể cả khi không kích hoạt gì: merchant lạ, BTC chưa `ready`, VA không thuộc merchant, VietinBank), trừ khi nhà cung
 * cấp không trả lời được lúc đọc danh sách tài khoản: 503 để nhà cung cấp gửi lại (tối đa 5 lần). Log chỉ có id và lý do,
 * không có secret, chữ ký, body hay số tài khoản.
 */

/** Token DI của cấu hình webhook. */
export const BANK_LINK_WEBHOOK_SETTINGS = Symbol('BANK_LINK_WEBHOOK_SETTINGS');

export interface BankLinkWebhookSettings {
  /** Client ID của key Master: request xác thực URL mang `clientId` khác thì bị từ chối. */
  masterClientId: string;
}

export const BANK_LINK_WEBHOOK_TYPE = 'bank-link';

/** Body webhook bank-link: chỉ các trường dùng tới; mọi thứ khác (kể cả `metadata`, `bankBin`) bị bỏ qua. */
const BankLinkBody = z.object({
  type: z.string().optional(),
  merchantId: z.coerce.number().int().positive(),
  vaAccountNumber: z.string().trim().min(1).max(64),
  status: z.string().optional(),
});

const headerOf = (req: IncomingMessage, name: string): string | undefined => {
  const value = req.headers[name];
  return typeof value === 'string' ? value : undefined;
};

const parseJson = (body: string): unknown => {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export type BankLinkWebhookReply = typeof IPN_ACK | UrlValidationResponse;

@Public()
@Controller(TINGEE_BANK_LINK_WEBHOOK_PATH.replace(/^\/v1\//, ''))
export class BankLinkWebhookController {
  private readonly logger = new Logger('BankLinkWebhookController');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(TINGEE_MASTER) private readonly master: TingeeMasterClient,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(DefaultPayoutQueues) private readonly queues: DefaultPayoutQueues,
    @Inject(IpnFailureMonitor) private readonly failures: IpnFailureMonitor,
    @Inject(BANK_LINK_WEBHOOK_SETTINGS) private readonly settings: BankLinkWebhookSettings,
  ) {}

  /**
   * `200 {"code":"00","message":"Success"}` khi chữ ký đúng (kể cả không kích hoạt gì); `401 IPN_SIGNATURE_INVALID`
   * timestamp hoặc chữ ký sai; `413` body > 64 KB; `400 VALIDATION_FAILED` request xác thực URL hỏng; `503
   * PAYMENT_PROVIDER_UNAVAILABLE` không đọc được tài khoản của merchant (nhà cung cấp gửi lại).
   */
  @Post()
  @HttpCode(200)
  async receive(@Req() req: IncomingMessage): Promise<BankLinkWebhookReply> {
    const progress = { readingBody: false };
    try {
      return await this.handle(req, progress);
    } catch (err) {
      // Client ngắt kết nối khi đang gửi body (endpoint công khai): không phải lỗi của Tickee, không đếm cho `ipn_failures`.
      const clientGone = progress.readingBody && !req.complete;
      if (isServerError(err) && !clientGone) await this.failures.record('server_error');
      throw err;
    }
  }

  private async handle(req: IncomingMessage, progress: { readingBody: boolean }): Promise<BankLinkWebhookReply> {
    progress.readingBody = true;
    const rawBody = await readRawBody(req, IPN_MAX_BODY_BYTES);
    progress.readingBody = false;
    const body = rawBody.toString('utf8');
    const webhookType = headerOf(req, 'webhook-type')?.trim().toLowerCase();
    const json = parseJson(body);

    // Trước bước kiểm chữ ký: nhà cung cấp không ký request xác thực URL theo công thức webhook.
    if (webhookType === URL_VALIDATION_EVENT || (isRecord(json) && json.event === URL_VALIDATION_EVENT)) {
      return this.validateUrl(json);
    }

    const check = this.master.verifyWebhook({
      timestamp: headerOf(req, 'x-request-timestamp'),
      signature: headerOf(req, 'x-signature'),
      rawBody,
    });
    if (check !== 'ok') {
      this.logger.warn({ reason: check }, 'Từ chối webhook liên kết ngân hàng: chữ ký hoặc timestamp không hợp lệ');
      // Endpoint công khai: chỉ request tự nhận là của key Master (cấu hình nhà cung cấp sai) mới được đếm cho cảnh báo vận
      // hành; request ẩn danh sai chữ ký không được làm kêu hay làm tê liệt cảnh báo.
      if (headerOf(req, 'x-client-id') === this.settings.masterClientId) await this.failures.record('signature');
      throw new AppError(ErrorCode.IPN_SIGNATURE_INVALID, 'Chữ ký webhook không hợp lệ.');
    }

    const bodyType = isRecord(json) && typeof json.type === 'string' ? json.type.trim().toLowerCase() : undefined;
    if (webhookType !== BANK_LINK_WEBHOOK_TYPE && bodyType !== BANK_LINK_WEBHOOK_TYPE) {
      this.logger.log({ webhookType: webhookType?.slice(0, 64) ?? null }, 'Bỏ qua webhook không phải liên kết ngân hàng');
      return IPN_ACK;
    }

    const parsed = BankLinkBody.safeParse(json);
    if (!parsed.success) {
      const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.') || '(body)'))];
      this.logger.warn({ fields }, 'Webhook liên kết ngân hàng đúng chữ ký nhưng body sai dạng; bỏ qua');
      return IPN_ACK;
    }
    const { merchantId, vaAccountNumber, status } = parsed.data;
    if (status?.trim().toLowerCase() !== 'success') {
      this.logger.log({ merchantId, status: status?.slice(0, 32) ?? null }, 'Webhook liên kết ngân hàng không thành công; bỏ qua');
      return IPN_ACK;
    }

    // BTC chỉ tìm được qua merchantId của merchant con (`ready`); `metadata` không bao giờ được tin.
    const organizationId = await organizationOfMerchant(this.db.orm, merchantId);
    if (!organizationId) {
      this.logger.warn({ merchantId }, 'Webhook liên kết ngân hàng của merchant không thuộc BTC `ready` nào; bỏ qua');
      return IPN_ACK;
    }

    let result: Awaited<ReturnType<typeof activateLinkedAccount>>;
    try {
      result = await activateLinkedAccount(
        { db: this.db, master: this.master, boss: this.boss, queues: this.queues },
        { organizationId, vaAccountNumber, actorUserId: null, eventAt: parseTingeeTimestamp(headerOf(req, 'x-request-timestamp') ?? '') ?? undefined },
      );
    } catch (err) {
      // Lỗi của client Master mang thông điệp cho luồng khác: chỉ log mã. 503 để nhà cung cấp gửi lại.
      const code = err instanceof AppError ? err.code : err instanceof Error ? err.name : 'unknown';
      this.logger.warn({ organizationId, merchantId, error: code }, 'Không kích hoạt được tài khoản từ webhook liên kết ngân hàng');
      throw new AppError(ErrorCode.PAYMENT_PROVIDER_UNAVAILABLE, 'Chưa xử lý được webhook. Gửi lại sau.');
    }
    this.logger.log(
      { organizationId, merchantId, result, ...(result === 'superseded' ? { reason: 'superseded_by_unlink' } : {}) },
      'Xử lý webhook liên kết ngân hàng',
    );
    return IPN_ACK;
  }

  /**
   * Trả lời xác thực URL bằng secret Master, chỉ khi request chứng minh đúng key Master (`answerSharedUrlValidation`: `clientId`
   * và `timestamp` có và hợp lệ). Không thì 400, không kèm token. Không log token hay secret.
   */
  private validateUrl(json: unknown): UrlValidationResponse {
    const answer = answerSharedUrlValidation(json, { masterClientId: this.settings.masterClientId, now: Date.now() });
    if (!answer.ok) {
      this.logger.warn({ reason: answer.reason }, 'Từ chối xác thực URL webhook liên kết ngân hàng');
      throw new AppError(ErrorCode.VALIDATION_FAILED, 'Request xác thực URL không hợp lệ.');
    }
    return { plainToken: answer.plainToken, encryptedToken: this.master.urlValidationReply(answer.plainToken) };
  }
}
