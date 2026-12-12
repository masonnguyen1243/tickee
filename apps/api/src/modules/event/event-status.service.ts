import { Inject, Injectable } from '@nestjs/common';
import { ErrorCode, type EventDetail, type EventStatus, type EventStatusConflictDetails } from '@tickee/contracts';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { orgScope, type AccessContext } from '../../platform/access/index.js';
import { audit, type AuditAction } from '../../platform/audit/index.js';
import { DATABASE, type Database, type Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { BOSS } from '../../platform/jobs/index.js';
import { OBJECT_STORAGE, type ObjectStorage } from '../../platform/storage/index.js';
import { detailOf, notFound, payoutAccountOfEvent, UUID } from './event.service.js';
import { enqueuePublicPageRevalidation, PublicPageQueues } from './public-page-jobs.js';
import { events } from './schema.js';
import { assertEventUnlocked, eventLockStateOf, eventNotLocked } from './write-guard.js';

/*
 * Ẩn, Hiện lại và Kết thúc sớm Sự kiện (Story 2.12, AD-14). Cả ba chung một khung: khóa dòng `events` → kiểm trạng
 * thái → compare-and-set → audit → enqueue revalidate trang `/e/{slug}`, tất cả trong một transaction (như
 * `PublishService.publish`). "Kết thúc" không đổi `status`: đặt `ended_manually_at` = `effective_end_at` = lúc bấm;
 * "Đã kết thúc" luôn tính từ `effective_end_at`; `ordering.sellability` xét `effectiveEndAt <= now` trước `hidden` nên
 * "Đã kết thúc" thắng "Ẩn". Vì thế Ẩn/Hiện lại sau khi đã kết thúc vô nghĩa → `409 EVENT_ALREADY_ENDED`.
 *
 * Thứ tự kiểm sau khi khóa dòng (Story 7.4): Sự kiện đã hủy → `409 EVENT_STATUS_CONFLICT` (`details.status: 'cancelled'`,
 * như trước) → Sự kiện bị khóa → `409 EVENT_LOCKED` → BTC bị khóa → `409 ORGANIZATION_LOCKED` → trạng thái khác không cho
 * phép → `409 EVENT_STATUS_CONFLICT` → kiểm riêng của thao tác.
 */

type EventRow = typeof events.$inferSelect;

interface Transition {
  /** Trạng thái cho phép; khác → `409 EVENT_STATUS_CONFLICT` (`details.status`). */
  allowed: readonly EventStatus[];
  action: AuditAction;
  /** Kiểm thêm sau trạng thái (dòng đã khóa, `now` lấy trong transaction); ném `AppError` nếu không được. */
  check?: (row: EventRow, now: Date) => void;
  /** Cột ghi khi đạt. */
  set: (now: Date) => Partial<Pick<EventRow, 'status' | 'endedManuallyAt' | 'effectiveEndAt'>>;
}

const statusConflict = (status: EventStatus) => {
  const details: EventStatusConflictDetails = { status };
  return new AppError(ErrorCode.EVENT_STATUS_CONFLICT, 'Trạng thái Sự kiện đã đổi. Tải lại để xem trạng thái mới.', {
    details,
  });
};

const notEnded = (row: EventRow, now: Date): void => {
  if (row.effectiveEndAt.getTime() <= now.getTime()) {
    throw new AppError(ErrorCode.EVENT_ALREADY_ENDED, 'Sự kiện đã kết thúc.');
  }
};

const HIDE: Transition = {
  allowed: ['published'],
  action: 'event.hidden',
  check: notEnded,
  set: () => ({ status: 'hidden' }),
};
const UNHIDE: Transition = {
  allowed: ['hidden'],
  action: 'event.unhidden',
  check: notEnded,
  set: () => ({ status: 'published' }),
};
const END: Transition = {
  allowed: ['published', 'hidden'],
  action: 'event.ended',
  // "Đã kết thúc" kiểm trước "chưa bắt đầu" (Design Notes).
  check: (row, now) => {
    notEnded(row, now);
    if (row.startsAt.getTime() > now.getTime()) {
      throw new AppError(ErrorCode.EVENT_NOT_STARTED, 'Sự kiện chưa bắt đầu — dùng Ẩn để dừng nhận Đơn.');
    }
  },
  set: (now) => ({ endedManuallyAt: now, effectiveEndAt: now }),
};

/** Trạng thái hủy được (Story 7.1): `draft` chưa bán gì, `cancelled` không hoàn tác. */
const CANCELLABLE: readonly EventStatus[] = ['published', 'hidden'];

/**
 * Bước Sự kiện của "Hủy Sự kiện" (Story 7.1, AD-27), trong `tx` của `flows.cancelEvent`: khóa dòng `events` `FOR UPDATE`
 * theo `orgScope(ctx)` (id lạ, sai dạng hoặc của BTC khác → `404 EVENT_NOT_FOUND`); đã hủy → `409 EVENT_STATUS_CONFLICT`
 * (kể cả lệnh hủy thứ hai chờ khóa rồi đọc `cancelled`); Sự kiện hay BTC bị khóa → `409 EVENT_LOCKED` /
 * `ORGANIZATION_LOCKED` (Story 7.4); trạng thái khác `published`/`hidden` → `409 EVENT_STATUS_CONFLICT` kèm
 * `details.status` (như Ẩn/Kết thúc); rồi compare-and-set `status IN ('published','hidden')` → `cancelled`. Không xét
 * `effective_end_at`: Sự kiện đã quá giờ kết thúc vẫn hủy được. Không audit, không revalidate: flow làm sau khi hủy Đơn
 * và Vé. Trả dòng đã hủy.
 */
export async function cancelEventRow(tx: Tx, ctx: AccessContext, eventId: string): Promise<EventRow> {
  if (!UUID.test(eventId)) throw notFound();
  const scoped = and(orgScope(ctx)(events), eq(events.id, eventId));
  const [current] = await tx.select().from(events).where(scoped).for('update');
  if (!current) throw notFound();
  if (current.status === 'cancelled') throw statusConflict(current.status);
  await assertEventUnlocked(tx, current);
  if (!CANCELLABLE.includes(current.status)) throw statusConflict(current.status);
  const [cancelled] = await tx
    .update(events)
    // `cancelled_at` cùng lệnh chuyển `cancelled` (Story 11.1, CHECK `events_cancelled_at_check`): mốc `accessEndsAt`.
    .set({ status: 'cancelled', cancelledAt: sql`now()` })
    .where(and(scoped, inArray(events.status, [...CANCELLABLE])))
    .returning();
  if (!cancelled) throw statusConflict(current.status);
  return cancelled;
}

/**
 * Bước Sự kiện của "Quản trị Tingee hủy Sự kiện đang bị khóa" (Story 7.5, FR-35, AD-27), trong `tx` của
 * `flows.cancelLockedEvent`: khóa dòng `events` `FOR UPDATE` theo id, không theo BTC (Quản trị Tingee thấy mọi BTC). Thứ
 * tự kiểm:
 * 1. id sai dạng, không có, hoặc Sự kiện nháp → `404 EVENT_NOT_FOUND`;
 * 2. đã hủy (do BTC hay Quản trị Tingee, kể cả gọi lặp) → `409 EVENT_STATUS_CONFLICT` kèm `details.status`;
 * 3. cả Sự kiện lẫn BTC đều không bị khóa → `409 EVENT_NOT_LOCKED` (`eventLockStateOf`, chung với `assertEventUnlocked`).
 * Rồi compare-and-set `status IN ('published','hidden')` → `cancelled`, cùng `cancelled_at` và cờ `cancelled_by_platform`
 * trong một `UPDATE`. Không xét `effective_end_at` (như `cancelEventRow`); cột khóa giữ nguyên. Không audit, không
 * revalidate: flow làm sau khi hủy Đơn và Vé. Trả dòng đã hủy.
 */
export async function cancelLockedEventRow(tx: Tx, eventId: string): Promise<EventRow> {
  if (!UUID.test(eventId)) throw notFound();
  const id = eventId.toLowerCase();
  const [current] = await tx
    .select()
    .from(events)
    .where(and(eq(events.id, id), ne(events.status, 'draft')))
    .for('update');
  if (!current) throw notFound();
  if (current.status === 'cancelled') throw statusConflict(current.status);
  const lock = await eventLockStateOf(tx, current);
  if (!lock.eventLocked && !lock.organizationLocked) throw eventNotLocked();
  const [cancelled] = await tx
    .update(events)
    .set({ status: 'cancelled', cancelledAt: sql`now()`, cancelledByPlatform: true })
    .where(and(eq(events.id, current.id), inArray(events.status, [...CANCELLABLE])))
    .returning();
  // Dòng đã khóa và không còn nháp hay `cancelled`, nên CAS chỉ thua khi có trạng thái mới chưa biết.
  if (!cancelled) throw statusConflict(current.status);
  return cancelled;
}

@Injectable()
export class EventStatusService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(PublicPageQueues) private readonly publicPageQueues: PublicPageQueues,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  /** Ẩn: `published` → `hidden`. Link vẫn mở được, không nhận Đơn mới. Đã kết thúc → `409 EVENT_ALREADY_ENDED`. */
  hide(ctx: AccessContext, eventId: string): Promise<EventDetail> {
    return this.transition(ctx, eventId, HIDE);
  }

  /** Hiện lại: `hidden` → `published`. Đã kết thúc → `409 EVENT_ALREADY_ENDED`. */
  unhide(ctx: AccessContext, eventId: string): Promise<EventDetail> {
    return this.transition(ctx, eventId, UNHIDE);
  }

  /**
   * Kết thúc sớm: `published`/`hidden` và `starts_at <= now < effective_end_at`. Đã kết thúc → `409
   * EVENT_ALREADY_ENDED`; chưa bắt đầu → `409 EVENT_NOT_STARTED`. Không hoàn tác được.
   */
  end(ctx: AccessContext, eventId: string): Promise<EventDetail> {
    return this.transition(ctx, eventId, END);
  }

  private async transition(ctx: AccessContext, eventId: string, t: Transition): Promise<EventDetail> {
    if (!UUID.test(eventId)) throw notFound();
    // pg-boss đã start và queue đã có (ngoài transaction): `boss.send` cần cả hai.
    await this.publicPageQueues.ready();
    const row = await this.db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(events)
        .where(and(orgScope(ctx)(events), eq(events.id, eventId)))
        .for('update');
      if (!current) throw notFound();
      if (current.status === 'cancelled') throw statusConflict(current.status);
      await assertEventUnlocked(tx, current);
      if (!t.allowed.includes(current.status)) throw statusConflict(current.status);
      const now = new Date();
      t.check?.(current, now);
      const [updated] = await tx
        .update(events)
        .set(t.set(now))
        .where(and(orgScope(ctx)(events), eq(events.id, eventId), inArray(events.status, [...t.allowed])))
        .returning();
      if (!updated) throw statusConflict(current.status);
      await audit.record(tx, {
        actorUserId: ctx.userId,
        organizationId: ctx.organizationId,
        action: t.action,
        target: { type: 'event', id: updated.id },
      });
      await enqueuePublicPageRevalidation(this.boss, tx, updated.slug);
      return updated;
    });
    // Vừa qua `assertEventUnlocked` trong cùng transaction.
    return detailOf(row, this.storage, false, await payoutAccountOfEvent(this.db.orm, row));
  }
}
