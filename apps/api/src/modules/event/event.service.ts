import { randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  DASHBOARD_EVENT_PERMISSIONS,
  EVENT_DRAFT_FIELDS,
  EVENT_SLUG_SUFFIX_LENGTH,
  EventDraftInput,
  effectiveEndAt,
  ErrorCode,
  eventImageKeyPrefix,
  slugBase,
  timeOrVenueChanged,
  toEventIso,
  type EventDetail,
  type EventPayoutAccount,
  type EventDraftField,
  type EventList,
  type EventOrderLimitInput,
} from '@tickee/contracts';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import type { z } from 'zod';
import { eventScope, orgScope, type AccessContext, type EventScopeFilter } from '../../platform/access/index.js';
import { audit } from '../../platform/audit/index.js';
import { DATABASE, dbNow, uniqueViolation, type Database, type DbExecutor, type Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { BOSS } from '../../platform/jobs/index.js';
import { OBJECT_STORAGE, type ObjectStorage } from '../../platform/storage/index.js';
import { payoutAccountLabelOf } from '../organizer/index.js';
import { enqueuePublicPageRevalidation, PublicPageQueues } from './public-page-jobs.js';
import { organizationLocked } from './sale-rules.js';
import { events } from './schema.js';
import { assertEventWritable, assertOrganizationUnlocked } from './write-guard.js';

/*
 * Sự kiện nháp (FR-6, Story 2.7): Owner và Thành viên Sự kiện có quyền tạo, sửa, đọc Sự kiện của BTC mình; mọi truy vấn qua `orgScope(ctx)`.
 * Mỗi lần ghi là một transaction có audit (`event.created`, `event.updated` chỉ ghi tên trường đổi). API công khai theo
 * slug (`public-event.ts`) không bao giờ trả Sự kiện nháp: nháp và slug không tồn tại cùng `404 EVENT_NOT_FOUND`.
 * Ảnh Sự kiện (Story 4.8-a) là một trường như các trường khác: `imageKey` do presign cấp
 * (`event-images.controller.ts`), đọc ra thành `imageUrl` công khai qua `ObjectStorage.publicUrlOf`.
 */

/** Token DI của hàm sinh hậu tố slug (test tiêm hàm cố định để ép trùng slug). */
export const EVENT_SLUG_SUFFIX = Symbol('EVENT_SLUG_SUFFIX');
export type SlugSuffixGenerator = () => string;

const SLUG_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
/** Hậu tố ngẫu nhiên `[a-z0-9]{4}` (CSPRNG). */
export const randomSlugSuffix: SlugSuffixGenerator = () =>
  Array.from({ length: EVENT_SLUG_SUFFIX_LENGTH }, () => SLUG_ALPHABET[randomInt(SLUG_ALPHABET.length)]).join('');

/** Unique index của slug; trùng thì sinh lại (không SELECT kiểm trước: hai request có thể chạy song song). */
const SLUG_KEY = 'events_slug_key';
const SLUG_ATTEMPTS = 5;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const notFound = () => new AppError(ErrorCode.EVENT_NOT_FOUND, 'Không tìm thấy Sự kiện này.');

/** Một dòng `events` đầy đủ (kể cả cột nội bộ như `time_venue_version`); trả ra api qua `detailOf`. */
export type EventRow = typeof events.$inferSelect;
/** Body `PATCH`/`POST` Sự kiện sau khi qua `EventDraftInput`. */
export type EventDraftValues = z.output<typeof EventDraftInput>;
/** Phần `ObjectStorage` mà đường đọc Sự kiện cần: dựng URL công khai của ảnh. */
export type EventImageUrls = Pick<ObjectStorage, 'publicUrlOf'>;

/** `imageUrl` của Sự kiện: URL công khai của `image_key`, `null` khi không có ảnh. */
export const eventImageUrlOf = (images: EventImageUrls, imageKey: string | null): string | null =>
  imageKey === null ? null : images.publicUrlOf(imageKey);

/**
 * `EventDetail` của một dòng. `organizationLocked`: BTC của Sự kiện đang bị khóa (Story 7.4) — lệnh ghi đã qua
 * `assertEventUnlocked` trong cùng transaction thì là `false`, đường đọc tự tra. Khóa Sự kiện chỉ trả lúc khóa (lý do chỉ
 * ở `notices`, người khóa không bao giờ ra bề mặt BTC).
 */
export const detailOf = (
  row: EventRow,
  images: EventImageUrls,
  organizationLocked: boolean,
  payoutAccount: EventPayoutAccount | null,
): EventDetail => ({
  id: row.id,
  organizationId: row.organizationId,
  slug: row.slug,
  name: row.name,
  status: row.status,
  startsAt: toEventIso(row.startsAt),
  endsAt: toEventIso(row.endsAt),
  effectiveEndAt: toEventIso(row.effectiveEndAt),
  endedManuallyAt: row.endedManuallyAt ? toEventIso(row.endedManuallyAt) : null,
  cancelledAt: row.cancelledAt ? toEventIso(row.cancelledAt) : null,
  cancelledByPlatform: row.cancelledByPlatform,
  venue: row.venue,
  description: row.description,
  refundPolicy: row.refundPolicy,
  imageKey: row.imageKey,
  imageUrl: eventImageUrlOf(images, row.imageKey),
  maxTicketsPerOrder: row.maxTicketsPerOrder,
  createdAt: toEventIso(row.createdAt),
  updatedAt: toEventIso(row.updatedAt),
  lock: row.lockedAt ? { lockedAt: toEventIso(row.lockedAt) } : null,
  organizationLocked,
  payoutAccountId: row.payoutAccountId,
  payoutAccount,
});

/**
 * Nhãn tài khoản nhận tiền mà Sự kiện đã chọn; `null` khi chưa chọn, hoặc tài khoản đã chọn không còn liên kết hay không
 * thuộc BTC của Sự kiện.
 */
export const payoutAccountOfEvent = (
  db: DbExecutor,
  row: Pick<EventRow, 'organizationId' | 'payoutAccountId'>,
): Promise<EventPayoutAccount | null> =>
  row.payoutAccountId === null
    ? Promise.resolve(null)
    : payoutAccountLabelOf(db, { organizationId: row.organizationId, payoutAccountId: row.payoutAccountId });

/** `eventPayoutAccountIdOf`: id tài khoản nhận tiền đã chọn cho Sự kiện (giá trị lưu); không chọn hoặc không có Sự kiện → `null`. */
export async function eventPayoutAccountIdOf(db: DbExecutor, eventId: string): Promise<string | null> {
  const [row] = await db.select({ payoutAccountId: events.payoutAccountId }).from(events).where(eq(events.id, eventId));
  return row?.payoutAccountId ?? null;
}

/**
 * Id mọi Sự kiện của BTC ở mọi trạng thái (kể cả nháp), mới tạo trước như danh sách Sự kiện: số liệu bán trên thẻ danh
 * sách Sự kiện (`reporting`, 14/12/2026). Một truy vấn, qua `orgScope` và `visible` (`eventScope` của người gọi, AD-13).
 */
export async function organizationEventIdsOf(
  db: DbExecutor,
  scope: Pick<AccessContext, 'organizationId'>,
  visible: EventScopeFilter,
): Promise<string[]> {
  const rows = await db
    .select({ id: events.id })
    .from(events)
    .where(and(orgScope(scope)(events), visible({ eventId: events.id })))
    .orderBy(desc(events.createdAt), desc(events.id));
  return rows.map((row) => row.id);
}

/**
 * Key ảnh phải do presign cấp cho chính BTC này: tiền tố `orgs/{ctx.organizationId}/events/` (dạng key đã kiểm ở
 * `EventDraftInput`). Key của BTC khác → `400 VALIDATION_FAILED` tại `imageKey`, cùng dạng lỗi với `parseRequest`.
 */
export function assertOwnEventImageKey(ctx: Pick<AccessContext, 'organizationId'>, imageKey: string | null): void {
  if (imageKey === null || imageKey.startsWith(eventImageKeyPrefix(ctx.organizationId))) return;
  throw new AppError(ErrorCode.VALIDATION_FAILED, 'Yêu cầu không hợp lệ.', {
    details: { issues: [{ path: 'imageKey', code: 'custom' }] },
  });
}

/**
 * Cột ghi từ input (giờ đã đổi sang `Date`). `effective_end_at` tính lại, trừ khi BTC đã bấm "Kết thúc"
 * (`current.endedManuallyAt`): khi đó giữ nguyên mốc bấm (AD-14, CHECK `events_ended_manually_check`).
 */
function columnsOf(input: EventDraftValues, current?: Pick<EventRow, 'endedManuallyAt'>) {
  const endsAt = new Date(input.endsAt);
  return {
    name: input.name,
    startsAt: new Date(input.startsAt),
    endsAt,
    // CHECK buộc `effective_end_at = ended_manually_at` khi đã bấm: ghi lại đúng mốc đó là giữ nguyên.
    effectiveEndAt: current?.endedManuallyAt ?? effectiveEndAt(endsAt),
    venue: input.venue,
    description: input.description,
    refundPolicy: input.refundPolicy,
    imageKey: input.imageKey,
  };
}

/** Tên các trường đổi (theo `EVENT_DRAFT_FIELDS`), so giờ theo mốc thời gian chứ không theo chuỗi. */
function changedFieldsOf(row: EventRow, next: ReturnType<typeof columnsOf>): EventDraftField[] {
  return EVENT_DRAFT_FIELDS.filter((field) => {
    const before = row[field];
    const after = next[field];
    return before instanceof Date && after instanceof Date ? before.getTime() !== after.getTime() : before !== after;
  });
}

/** Trường giờ của Sự kiện: người không phải Owner không đổi được sau mốc kết thúc (Story 11.4). */
const TIME_FIELDS: readonly EventDraftField[] = ['startsAt', 'endsAt'];

/**
 * Khóa giờ sau mốc kết thúc (Story 11.4, AD-14): người không phải Owner (Thành viên có `event.edit`) đổi `startsAt` hay
 * `endsAt` khi Sự kiện đã kết thúc (đã bấm "Kết thúc", hoặc đồng hồ DB đã tới `effective_end_at`) → `403 FORBIDDEN_ROLE`
 * kèm `details.reason = 'event_ended_time_locked'`: không tự kéo dài quyền của mình. Trường khác vẫn sửa được trong ân hạn.
 * Xét trong `tx` sau `FOR UPDATE` (dòng đã khóa, đồng hồ của transaction).
 */
async function assertTimeEditable(
  tx: Tx,
  ctx: Pick<AccessContext, 'isOwner'>,
  current: EventRow,
  changedFields: readonly EventDraftField[],
): Promise<void> {
  if (ctx.isOwner || !changedFields.some((field) => TIME_FIELDS.includes(field))) return;
  const ended = current.endedManuallyAt !== null || (await dbNow(tx)).getTime() >= current.effectiveEndAt.getTime();
  if (!ended) return;
  throw new AppError(ErrorCode.FORBIDDEN_ROLE, 'Sự kiện đã kết thúc. Chỉ BTC đổi được giờ.', {
    details: { reason: 'event_ended_time_locked' },
  });
}

/** Kết quả của `applyEventEdit`. */
export interface EventEditResult {
  /** Dòng trước lệnh sửa (đã khóa `FOR UPDATE`). */
  before: EventRow;
  /** Dòng sau lệnh sửa; không có trường đổi thì là chính `before`. */
  after: EventRow;
  /** Tên các trường đổi (rỗng: không ghi gì, không audit). */
  changedFields: EventDraftField[];
}

/**
 * Sửa Sự kiện trong `tx` của người gọi (Story 2.12; `flows/event-update.flow.ts` gọi, Story 3.10): thay toàn bộ các
 * trường của `EventDraftInput` ở mọi trạng thái trừ `cancelled` (→ `409 EVENT_CANCELLED`), không sửa được khi Sự kiện hay
 * BTC đang bị khóa (→ `409 EVENT_LOCKED` / `ORGANIZATION_LOCKED`, Story 7.4; `assertEventWritable`). Key ảnh không đúng
 * tiền tố BTC → `400` trước khi chạm DB (Story 4.8-a). Khóa dòng `FOR UPDATE` theo `orgScope`; id lạ, sai dạng hoặc của BTC khác
 * → `404 EVENT_NOT_FOUND`. Slug giữ nguyên; `effective_end_at` tính lại trừ khi đã bấm "Kết thúc". Không có trường đổi
 * → trả luôn, không ghi. Người không phải Owner đổi giờ sau mốc kết thúc → `403 FORBIDDEN_ROLE` (`assertTimeEditable`,
 * Story 11.4). Đổi hay gỡ ảnh là một trường đổi như mọi trường khác. Có thì `UPDATE` (đổi giờ hoặc địa điểm
 * thì tăng `time_venue_version` trong cùng lệnh), audit `event.updated` (`changedFields` là tên trường, không ghi giá
 * trị) và, khi Sự kiện không còn nháp, enqueue revalidate trang `/e/{slug}` bằng `tx` (Story 2.11-c). Người gọi đã
 * `PublicPageQueues.ready()` trước transaction.
 */
export async function applyEventEdit(
  tx: Tx,
  boss: PgBoss,
  ctx: AccessContext,
  eventId: string,
  input: EventDraftValues,
): Promise<EventEditResult> {
  assertOwnEventImageKey(ctx, input.imageKey);
  if (!UUID.test(eventId)) throw notFound();
  const [current] = await tx
    .select()
    .from(events)
    .where(and(orgScope(ctx)(events), eq(events.id, eventId)))
    .for('update');
  if (!current) throw notFound();
  await assertEventWritable(tx, current);
  const next = columnsOf(input, current);
  const changedFields = changedFieldsOf(current, next);
  if (changedFields.length === 0) return { before: current, after: current, changedFields };
  await assertTimeEditable(tx, ctx, current, changedFields);
  const [updated] = await tx
    .update(events)
    .set({
      ...next,
      ...(timeOrVenueChanged(current, next) ? { timeVenueVersion: sql`${events.timeVenueVersion} + 1` } : {}),
    })
    .where(and(orgScope(ctx)(events), eq(events.id, eventId)))
    .returning();
  if (!updated) throw notFound();
  await audit.record(tx, {
    actorUserId: ctx.userId,
    organizationId: ctx.organizationId,
    action: 'event.updated',
    target: { type: 'event', id: updated.id },
    changedFields,
  });
  if (updated.status !== 'draft') await enqueuePublicPageRevalidation(boss, tx, updated.slug);
  return { before: current, after: updated, changedFields };
}

/** Kết quả của `setEventPayoutAccount`. */
export interface EventPayoutAccountChange {
  /** Tài khoản riêng trước lệnh (`null`: dùng tài khoản mặc định của BTC). */
  previousAccountId: string | null;
  /** `false`: giá trị đặt bằng giá trị đang lưu, không ghi gì. */
  changed: boolean;
  /** Dòng Sự kiện sau lệnh (đã khóa), để người gọi lấy tên và dựng `EventDetail`. */
  event: EventRow;
}

/**
 * Đặt (hoặc bỏ, `null`) tài khoản nhận tiền riêng của Sự kiện trong `tx` của người gọi (`flows/event-payout.flow.ts`).
 * Người gọi đã kiểm `payoutAccountId` là tài khoản đang liên kết của BTC. Khóa dòng `FOR UPDATE` theo `orgScope`; id lạ,
 * sai dạng hoặc của BTC khác → `404 EVENT_NOT_FOUND`. Sự kiện đã hủy vẫn đổi được (chỉ đổi nơi nhận tiền của Đơn mới,
 * Đơn đã có link giữ nguyên). Giá trị bằng giá trị đang lưu → không ghi.
 */
export async function setEventPayoutAccount(
  tx: Tx,
  ctx: AccessContext,
  eventId: string,
  payoutAccountId: string | null,
): Promise<EventPayoutAccountChange> {
  if (!UUID.test(eventId)) throw notFound();
  const [current] = await tx
    .select()
    .from(events)
    .where(and(orgScope(ctx)(events), eq(events.id, eventId)))
    .for('update');
  if (!current) throw notFound();
  if (current.payoutAccountId === payoutAccountId) {
    return { previousAccountId: payoutAccountId, changed: false, event: current };
  }
  const [updated] = await tx
    .update(events)
    .set({ payoutAccountId })
    .where(and(orgScope(ctx)(events), eq(events.id, current.id)))
    .returning();
  if (!updated) throw notFound();
  return { previousAccountId: current.payoutAccountId, changed: true, event: updated };
}

@Injectable()
export class EventService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(EVENT_SLUG_SUFFIX) private readonly slugSuffix: SlugSuffixGenerator,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(PublicPageQueues) private readonly publicPageQueues: PublicPageQueues,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  /**
   * Tạo Sự kiện nháp kèm audit `event.created`. Key ảnh không đúng tiền tố BTC → `400`. BTC đang bị khóa → `409
   * ORGANIZATION_LOCKED` (Story 7.4), kiểm trong transaction ngay trước khi chèn. Slug trùng thì sinh hậu tố khác, tối đa
   * `SLUG_ATTEMPTS` lần.
   */
  async create(ctx: AccessContext, input: EventDraftValues): Promise<EventDetail> {
    assertOwnEventImageKey(ctx, input.imageKey);
    const base = slugBase(input.name);
    for (let attempt = 1; ; attempt++) {
      const slug = `${base}-${this.slugSuffix()}`;
      try {
        const row = await this.db.transaction(async (tx) => {
          await assertOrganizationUnlocked(tx, ctx);
          const [created] = await tx
            .insert(events)
            .values({ organizationId: ctx.organizationId, slug, status: 'draft', ...columnsOf(input) })
            .returning();
          if (!created) throw new Error('INSERT events không trả về dòng nào');
          await audit.record(tx, {
            actorUserId: ctx.userId,
            organizationId: ctx.organizationId,
            action: 'event.created',
            target: { type: 'event', id: created.id },
          });
          return created;
        });
        // Vừa qua `assertOrganizationUnlocked` trong cùng transaction.
        return detailOf(row, this.storage, false, null);
      } catch (err) {
        if (attempt < SLUG_ATTEMPTS && uniqueViolation(err) === SLUG_KEY) continue;
        throw err;
      }
    }
  }

  /**
   * Sự kiện của BTC, mới tạo trước. Người không phải Owner chỉ nhận Sự kiện họ có một quyền dashboard (`eventScope`,
   * AD-13); Owner nhận mọi Sự kiện.
   */
  async list(ctx: AccessContext): Promise<EventList> {
    const rows = await this.db.orm
      .select({
        id: events.id,
        slug: events.slug,
        name: events.name,
        status: events.status,
        startsAt: events.startsAt,
        endsAt: events.endsAt,
        effectiveEndAt: events.effectiveEndAt,
        imageKey: events.imageKey,
        venue: events.venue,
        payoutAccountId: events.payoutAccountId,
      })
      .from(events)
      .where(and(orgScope(ctx)(events), eventScope(ctx, DASHBOARD_EVENT_PERMISSIONS)({ eventId: events.id })))
      .orderBy(desc(events.createdAt), desc(events.id));
    return rows.map(({ imageKey, ...row }) => ({
      ...row,
      startsAt: toEventIso(row.startsAt),
      endsAt: toEventIso(row.endsAt),
      effectiveEndAt: toEventIso(row.effectiveEndAt),
      imageUrl: eventImageUrlOf(this.storage, imageKey),
    }));
  }

  /** Một Sự kiện của BTC; id lạ, sai dạng hoặc của BTC khác → `404 EVENT_NOT_FOUND`. */
  async get(ctx: AccessContext, eventId: string): Promise<EventDetail> {
    if (!UUID.test(eventId)) throw notFound();
    const [row] = await this.db.orm
      .select()
      .from(events)
      .where(and(orgScope(ctx)(events), eq(events.id, eventId)));
    if (!row) throw notFound();
    return detailOf(row, this.storage, await organizationLocked(this.db.orm, ctx), await payoutAccountOfEvent(this.db.orm, row));
  }

  /**
   * Đổi giới hạn Vé/Đơn (Story 2.8). Khóa dòng Sự kiện như mọi thao tác Hạng vé; Sự kiện đã hủy → `409 EVENT_CANCELLED`
   * ngay sau khi khóa (Story 7.1, kể cả khi giá trị không đổi), rồi Sự kiện hay BTC bị khóa → `409 EVENT_LOCKED` /
   * `ORGANIZATION_LOCKED` (Story 7.4); audit `event.updated` với
   * `changedFields: ['maxTicketsPerOrder']` chỉ khi giá trị đổi. Trang Sự kiện công khai hiện giới hạn này (Story 3.1)
   * nên Sự kiện đã mở bán mà giá trị đổi thì enqueue revalidate `/e/{slug}` trong cùng transaction.
   */
  async updateOrderLimit(ctx: AccessContext, eventId: string, input: EventOrderLimitInput): Promise<EventDetail> {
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
      await assertEventWritable(tx, current);
      if (current.maxTicketsPerOrder === input.maxTicketsPerOrder) return current;
      const [updated] = await tx
        .update(events)
        .set({ maxTicketsPerOrder: input.maxTicketsPerOrder })
        .where(and(orgScope(ctx)(events), eq(events.id, eventId)))
        .returning();
      if (!updated) throw notFound();
      await audit.record(tx, {
        actorUserId: ctx.userId,
        organizationId: ctx.organizationId,
        action: 'event.updated',
        target: { type: 'event', id: updated.id },
        changedFields: ['maxTicketsPerOrder'],
      });
      if (updated.status !== 'draft') await enqueuePublicPageRevalidation(this.boss, tx, updated.slug);
      return updated;
    });
    // Vừa qua `assertEventWritable` trong cùng transaction.
    return detailOf(row, this.storage, false, await payoutAccountOfEvent(this.db.orm, row));
  }
}
