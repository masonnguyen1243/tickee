import { Inject, Injectable, Logger } from '@nestjs/common';
import { ErrorCode } from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { z } from 'zod';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { BOSS } from '../../platform/jobs/index.js';
import { activateLinkedAccount, DefaultPayoutQueues, organizationOfMerchant } from '../organizer/index.js';
import { parseTingeeTimestamp, TINGEE_MASTER, type TingeeMasterClient } from '../tingee/index.js';

/*
 * Xử lý một webhook liên kết ngân hàng ĐÃ QUA kiểm chữ ký Master. Dùng chung cho hai đường nhận: đường riêng
 * `/v1/payments/tingee/bank-link` và đường IPN chung `/v1/payments/tingee/ipn` (nhà cung cấp cho khai MỘT URL nhận mọi
 * loại thông báo). Người gọi chịu trách nhiệm kiểm chữ ký trước; lớp này không bao giờ được gọi với body chưa xác minh.
 */

export const BANK_LINK_WEBHOOK_TYPE = 'bank-link';

/** Body webhook bank-link: chỉ các trường dùng tới; mọi thứ khác (kể cả `metadata`, `bankBin`) bị bỏ qua. */
const BankLinkBody = z.object({
  type: z.string().optional(),
  merchantId: z.coerce.number().int().positive(),
  vaAccountNumber: z.string().trim().min(1).max(64),
  status: z.string().optional(),
});

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Webhook liên kết ngân hàng: header `webhook-type: bank-link` hoặc body `type: "bank-link"`. */
export function isBankLinkWebhook(webhookType: string | undefined, json: unknown): boolean {
  const bodyType = isRecord(json) && typeof json.type === 'string' ? json.type.trim().toLowerCase() : undefined;
  return webhookType?.trim().toLowerCase() === BANK_LINK_WEBHOOK_TYPE || bodyType === BANK_LINK_WEBHOOK_TYPE;
}

@Injectable()
export class BankLinkWebhookProcessor {
  private readonly logger = new Logger('BankLinkWebhookProcessor');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(TINGEE_MASTER) private readonly master: TingeeMasterClient,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(DefaultPayoutQueues) private readonly queues: DefaultPayoutQueues,
  ) {}

  /**
   * Kích hoạt tài khoản vừa liên kết. Luôn trả về bình thường (người gọi ACK `00`) kể cả khi không kích hoạt gì (body sai
   * dạng, `status` khác `success`, merchant lạ, BTC chưa `ready`, VA không thuộc merchant, VietinBank), trừ khi nhà cung cấp
   * không trả lời được lúc đọc danh sách tài khoản: ném 503 để nhà cung cấp gửi lại. `timestampHeader` là
   * `x-request-timestamp` của request (thời điểm sự kiện). Log chỉ có id và lý do, không có body hay số tài khoản.
   */
  async process(json: unknown, timestampHeader: string | undefined): Promise<void> {
    const parsed = BankLinkBody.safeParse(json);
    if (!parsed.success) {
      const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.') || '(body)'))];
      this.logger.warn({ fields }, 'Webhook liên kết ngân hàng đúng chữ ký nhưng body sai dạng; bỏ qua');
      return;
    }
    const { merchantId, vaAccountNumber, status } = parsed.data;
    if (status?.trim().toLowerCase() !== 'success') {
      this.logger.log({ merchantId, status: status?.slice(0, 32) ?? null }, 'Webhook liên kết ngân hàng không thành công; bỏ qua');
      return;
    }

    // BTC chỉ tìm được qua merchantId của merchant con (`ready`); `metadata` không bao giờ được tin.
    const organizationId = await organizationOfMerchant(this.db.orm, merchantId);
    if (!organizationId) {
      this.logger.warn({ merchantId }, 'Webhook liên kết ngân hàng của merchant không thuộc BTC `ready` nào; bỏ qua');
      return;
    }

    let result: Awaited<ReturnType<typeof activateLinkedAccount>>;
    try {
      result = await activateLinkedAccount(
        { db: this.db, master: this.master, boss: this.boss, queues: this.queues },
        { organizationId, vaAccountNumber, actorUserId: null, eventAt: parseTingeeTimestamp(timestampHeader ?? '') ?? undefined },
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
  }
}
