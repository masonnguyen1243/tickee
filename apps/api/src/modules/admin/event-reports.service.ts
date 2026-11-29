import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ErrorCode,
  EVENT_REPORT_RATE_LIMITS,
  EventReportOutcome,
  EventReportRequest,
  type EventReportRateLimitedDetails,
  type EventReportResult,
} from '@tickee/contracts';
import { and, eq } from 'drizzle-orm';
import { DATABASE, uniqueViolation, type Database } from '../../platform/db/index.js';
import { AppError, idempotencyKeyOf, parseRequest } from '../../platform/http/index.js';
import { advisoryLock, hmacHex, hmacKeyOf, retryAfterSeconds } from '../../platform/rate-limit/index.js';
import { publicEventBySlug } from '../event/index.js';
import { eventReports } from './schema.js';

/** Token DI của cấu hình báo cáo Sự kiện (env vai api). */
export const EVENT_REPORTS_CONFIG = Symbol('EVENT_REPORTS_CONFIG');

export interface EventReportsConfig {
  /** Khóa gốc HMAC IP của người báo cáo (tách miền bằng HKDF nhãn `admin.event-reports`, như các bộ đếm khác). */
  BETTER_AUTH_SECRET: string;
}

/** Marker của dòng log `info` khi tạo một báo cáo (chỉ id). */
export const EVENT_REPORT_CREATED = 'event_report_created';
/** Marker của dòng log `warn` khi chặn một lần gửi báo cáo vì vượt giới hạn (chỉ id). */
export const EVENT_REPORT_LIMITED = 'event_report_limited';

const ONE_OPEN_KEY = 'event_reports_one_open_per_reporter_event_key';

/** Người gửi báo cáo: tài khoản của session và IP (`clientIp`, chỉ để tính HMAC). */
export interface Reporter {
  userId: string;
  ip: string;
}

type Created = { outcome: 'created'; reportId: string; eventId: string; organizationId: string };
type AlreadyOpen = { outcome: 'already_open' };
type Limited = { outcome: 'limited'; eventId: string; retryAfterSeconds: number };

/**
 * Người mua báo cáo Sự kiện (Story 7.3, FR-35). `admin` sở hữu bảng `event_reports`; Story 7.4 đọc ở khu Quản trị Tingee.
 * Không audit (không thuộc danh sách audit bắt buộc), không email hay thông báo cho ai.
 */
@Injectable()
export class EventReportsService {
  private readonly logger = new Logger('EventReports');
  private readonly ipKey: Buffer;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(EVENT_REPORTS_CONFIG) config: EventReportsConfig,
  ) {
    this.ipKey = hmacKeyOf(config.BETTER_AUTH_SECRET, 'admin.event-reports');
  }

  ipHmac(ip: string): string {
    return hmacHex(this.ipKey, `ip:${ip}`);
  }

  /**
   * `POST /v1/events/:slug/reports`. Thứ tự kiểm: header `Idempotency-Key` (uuid, không lưu: báo cáo mở đã là khóa chống
   * trùng) → body (`EventReportRequest`) → Sự kiện theo slug (nháp/slug sai → `404 EVENT_NOT_FOUND`; mọi trạng thái khác
   * báo cáo được) → báo cáo `open` đã có của người gửi cho Sự kiện (có → `already_open`, không ghi, không đổi gì) → giới
   * hạn tốc độ (`EVENT_REPORT_RATE_LIMITS`, vượt → `429 EVENT_REPORT_RATE_LIMITED` kèm `retryAfterSeconds`) → INSERT.
   * Ba bước sau cùng một transaction, khóa theo tài khoản (`advisoryLock`) trước khi tra báo cáo mở: request song song của
   * cùng người xếp hàng, bên sau thấy báo cáo của bên trước. Unique một phần `(event_id, reporter_user_id) WHERE status =
   * 'open'` vẫn chặn ở DB; lỡ vi phạm thì cũng là `already_open`. Giới hạn đếm trên chính `event_reports`: lần bị chặn
   * trước bước giới hạn không ghi dòng nên không đếm. Giới hạn theo IP không khóa (CGNAT dồn nhiều người vào một IP), nên
   * request song song từ nhiều tài khoản có thể vượt vài lần do đua: chấp nhận được.
   */
  async create(reporter: Reporter, slug: string, rawKey: unknown, body: unknown): Promise<EventReportResult> {
    idempotencyKeyOf(rawKey);
    const { reason, description } = parseRequest(EventReportRequest, body);
    const reporterIpHmac = this.ipHmac(reporter.ip);
    const { windowSeconds, perUser, perIp } = EVENT_REPORT_RATE_LIMITS;
    const t = eventReports;

    let result: Created | AlreadyOpen | Limited;
    try {
      result = await this.db.transaction(async (tx): Promise<Created | AlreadyOpen | Limited> => {
        const event = await publicEventBySlug(tx, slug);
        await advisoryLock(tx, `event-report-user:${reporter.userId}`);
        const [open] = await tx
          .select({ id: t.id })
          .from(t)
          .where(and(eq(t.eventId, event.id), eq(t.reporterUserId, reporter.userId), eq(t.status, 'open')))
          .limit(1);
        if (open) return { outcome: 'already_open' };

        const retryAfter = await retryAfterSeconds(tx, {
          createdAt: t.createdAt,
          rules: [
            { match: eq(t.reporterUserId, reporter.userId), limit: perUser, windowSeconds },
            { match: eq(t.reporterIpHmac, reporterIpHmac), limit: perIp, windowSeconds },
          ],
        });
        if (retryAfter !== null) return { outcome: 'limited', eventId: event.id, retryAfterSeconds: retryAfter };

        const [row] = await tx
          .insert(t)
          .values({
            eventId: event.id,
            organizationId: event.organizationId,
            reporterUserId: reporter.userId,
            reporterIpHmac,
            reason,
            description,
          })
          .returning({ id: t.id });
        return { outcome: 'created', reportId: row!.id, eventId: event.id, organizationId: event.organizationId };
      });
    } catch (err) {
      // Bên thua của hai request cùng người, cùng Sự kiện (lưới chặn cuối sau khóa advisory): báo cáo của bên thắng.
      if (uniqueViolation(err) === ONE_OPEN_KEY) return { result: EventReportOutcome.ALREADY_OPEN };
      throw err;
    }

    if (result.outcome === 'already_open') return { result: EventReportOutcome.ALREADY_OPEN };
    if (result.outcome === 'limited') {
      this.logger.warn(
        {
          marker: EVENT_REPORT_LIMITED,
          userId: reporter.userId,
          eventId: result.eventId,
          retryAfterSeconds: result.retryAfterSeconds,
        },
        'Chặn gửi báo cáo Sự kiện: vượt giới hạn',
      );
      const details: EventReportRateLimitedDetails = { retryAfterSeconds: result.retryAfterSeconds };
      // Câu trung tính: giới hạn theo IP có thể chặn cả tài khoản chưa gửi báo cáo nào.
      throw new AppError(
        ErrorCode.EVENT_REPORT_RATE_LIMITED,
        'Có quá nhiều báo cáo được gửi gần đây. Vui lòng thử lại sau.',
        { details },
      );
    }
    this.logger.log(
      { marker: EVENT_REPORT_CREATED, reportId: result.reportId, eventId: result.eventId, organizationId: result.organizationId },
      'Đã nhận báo cáo Sự kiện',
    );
    return { result: EventReportOutcome.CREATED };
  }
}
