import {
  EVENT_REPORT_REASONS,
  EventReportGroupFilter,
  EventReportGroupStatus,
  REPORTER_IP_LABEL_LENGTH,
  type AdminEventReport,
  type EventReportGroup,
  type EventReportGroupDetail,
  type EventReportReasonCount,
  type EventReportsCloseResult,
  type LockState,
  type ModeratedEvent,
  type ModeratedOrganization,
  type ModerationAction,
  type ModerationLogEntry,
  type ModerationTarget,
} from '@tickee/contracts';
import { and, count, desc, eq, inArray, max, or, sql } from 'drizzle-orm';
import {
  platformAdminScope,
  type PlatformAdminContext,
  type PlatformAdminReader,
} from '../../platform/access/index.js';
import { audit } from '../../platform/audit/index.js';
import type { Database, Tx } from '../../platform/db/index.js';
import { eventNotFound, moderatedEventsOf, saleEventById, type ModeratedEventRow } from '../event/index.js';
import { userContacts } from '../identity/index.js';
import { moderatedOrganizationsOf, type ModeratedOrganizationRow } from '../organizer/index.js';
import { eventReports, moderationLog } from './schema.js';

/*
 * Mục Báo cáo của Quản trị Tingee (Story 7.4, FR-35): `admin` sở hữu `event_reports` (Story 7.3) và nhật ký khóa
 * `moderation_log`. Đọc chéo BTC chỉ qua `tx` đã qua `platformAdminScope` (audit `platform_admin.read`); Sự kiện, BTC và
 * email Quản trị Tingee đọc qua read model của `event`, `organizer`, `identity`. Quản trị Tingee không thấy email, tên
 * hay id người báo cáo: mỗi báo cáo chỉ kèm nhãn nhóm IP ngắn (đầu `reporter_ip_hmac`). Không route `/v1/orgs/*` nào gọi
 * file này.
 */

const toLockState = (lock: { lockedAt: Date; reason: string } | null): LockState | null =>
  lock ? { lockedAt: lock.lockedAt.toISOString(), reason: lock.reason } : null;

const eventDto = (event: ModeratedEventRow): ModeratedEvent => ({
  id: event.id,
  name: event.name,
  slug: event.slug,
  status: event.status,
  lock: toLockState(event.lock),
});

const organizationDto = (organization: ModeratedOrganizationRow): ModeratedOrganization => ({
  id: organization.id,
  name: organization.name,
  lock: toLockState(organization.lock),
});

const groupStatusOf = (openCount: number): EventReportGroupStatus =>
  openCount > 0 ? EventReportGroupStatus.PENDING : EventReportGroupStatus.RESOLVED;

/** Lý do kèm số lượng: nhiều trước, cùng số thì theo thứ tự danh mục. */
function sortReasons(counts: readonly EventReportReasonCount[]): EventReportReasonCount[] {
  const rank = (reason: EventReportReasonCount['reason']) => EVENT_REPORT_REASONS.indexOf(reason);
  return [...counts].sort((a, b) => b.count - a.count || rank(a.reason) - rank(b.reason));
}

/**
 * Danh sách nhóm báo cáo (`GET /v1/admin/event-reports`): mỗi Sự kiện có báo cáo một nhóm, báo cáo mới nhất trước (rồi id
 * Sự kiện giảm dần). `pending` chỉ giữ nhóm còn báo cáo `open`. Ba truy vấn cố định (nhóm, lý do theo nhóm, Sự kiện) cộng
 * một cho BTC, không tăng theo số nhóm. Sự kiện không còn (không xảy ra: báo cáo có FK) thì bỏ nhóm.
 */
export async function listEventReportGroups(
  reader: PlatformAdminReader,
  filter: EventReportGroupFilter,
): Promise<EventReportGroup[]> {
  const t = eventReports;
  const openCount = sql<number>`count(*) filter (where ${t.status} = 'open')`.mapWith(Number);
  const latest = max(t.createdAt);
  const groups = await reader
    .select({ eventId: t.eventId, reportCount: count(), openCount, latest })
    .from(t)
    .groupBy(t.eventId)
    .having(filter === EventReportGroupFilter.PENDING ? sql`${openCount} > 0` : undefined)
    .orderBy(desc(latest), desc(t.eventId));
  if (groups.length === 0) return [];

  const eventIds = groups.map((g) => g.eventId);
  const reasonRows = await reader
    .select({ eventId: t.eventId, reason: t.reason, count: count() })
    .from(t)
    .where(inArray(t.eventId, eventIds))
    .groupBy(t.eventId, t.reason);
  const reasonsByEvent = new Map<string, EventReportReasonCount[]>();
  for (const row of reasonRows) {
    const list = reasonsByEvent.get(row.eventId) ?? [];
    list.push({ reason: row.reason, count: row.count });
    reasonsByEvent.set(row.eventId, list);
  }
  const events = await moderatedEventsOf(reader, eventIds);
  const organizations = await moderatedOrganizationsOf(
    reader,
    [...events.values()].map((e) => e.organizationId),
  );

  return groups.flatMap((group) => {
    const event = events.get(group.eventId);
    const organization = event ? organizations.get(event.organizationId) : undefined;
    if (!event || !organization || !group.latest) return [];
    return [
      {
        event: eventDto(event),
        organization: organizationDto(organization),
        reportCount: group.reportCount,
        openCount: group.openCount,
        reasons: sortReasons(reasonsByEvent.get(group.eventId) ?? []),
        latestReportAt: group.latest.toISOString(),
        status: groupStatusOf(group.openCount),
      },
    ];
  });
}

/**
 * Chi tiết một nhóm (`GET /v1/admin/event-reports/:eventId`): Sự kiện (không còn nháp; nháp hay id sai → `404
 * EVENT_NOT_FOUND`) và BTC kèm khóa hiện tại, mọi báo cáo (mới trước; lý do, mô tả, lúc gửi, trạng thái, lúc đóng, nhãn
 * nhóm IP), nhật ký khóa/mở khóa (và dòng hủy Sự kiện của Story 7.5) của Sự kiện và của BTC (mới trước) kèm email Quản
 * trị Tingee. Sự kiện không có báo cáo nào vẫn trả (danh sách rỗng, `resolved`).
 */
export async function eventReportGroupDetail(
  reader: PlatformAdminReader,
  eventId: string,
): Promise<EventReportGroupDetail> {
  const event = (await moderatedEventsOf(reader, [eventId])).values().next().value;
  if (!event) throw eventNotFound();
  const organization = (await moderatedOrganizationsOf(reader, [event.organizationId])).get(event.organizationId);
  if (!organization) throw eventNotFound();

  const t = eventReports;
  const reportRows = await reader
    .select({
      id: t.id,
      reason: t.reason,
      description: t.description,
      createdAt: t.createdAt,
      status: t.status,
      closedAt: t.closedAt,
      reporterIpHmac: t.reporterIpHmac,
    })
    .from(t)
    .where(eq(t.eventId, event.id))
    .orderBy(desc(t.createdAt), desc(t.id));
  const reports: AdminEventReport[] = reportRows.map((row) => ({
    id: row.id,
    reason: row.reason,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    status: row.status,
    closedAt: row.closedAt ? row.closedAt.toISOString() : null,
    reporterIpLabel: row.reporterIpHmac.slice(0, REPORTER_IP_LABEL_LENGTH),
  }));

  const m = moderationLog;
  const logRows = await reader
    .select({
      id: m.id,
      target: m.target,
      action: m.action,
      reason: m.reason,
      actorUserId: m.actorUserId,
      createdAt: m.createdAt,
    })
    .from(m)
    .where(
      or(
        and(eq(m.target, 'event'), eq(m.eventId, event.id)),
        and(eq(m.target, 'organization'), eq(m.organizationId, event.organizationId)),
      ),
    )
    .orderBy(desc(m.createdAt), desc(m.id));
  const contacts = await userContacts(reader, [...new Set(logRows.map((row) => row.actorUserId))]);
  const log: ModerationLogEntry[] = logRows.map((row) => ({
    id: row.id,
    target: row.target,
    action: row.action,
    reason: row.reason,
    actorEmail: contacts.get(row.actorUserId)?.email ?? null,
    createdAt: row.createdAt.toISOString(),
  }));

  const openCount = reports.filter((r) => r.status === 'open').length;
  return {
    event: eventDto(event),
    organization: organizationDto(organization),
    status: groupStatusOf(openCount),
    openCount,
    reports,
    log,
  };
}

/**
 * "Đánh dấu đã xử lý" (Quyết định 3 của Story 7.4): trong một transaction, `platformAdminScope` (audit
 * `platform_admin.read` của nhóm, kể cả khi không còn báo cáo nào để đóng) rồi đọc Sự kiện qua reader đó (không còn nháp;
 * nháp hay id sai → `404 EVENT_NOT_FOUND`), mọi báo cáo `open` của Sự kiện → `closed` kèm người đóng và lúc đóng
 * (`now()`), mỗi báo cáo một dòng audit `event_report.closed`. Không còn báo cáo `open` → `closedCount: 0`, không đóng gì
 * (chỉ còn dòng `platform_admin.read`). Hai Quản trị Tingee bấm cùng
 * lúc: `UPDATE … WHERE status = 'open'` để bên sau chờ khóa dòng rồi không thấy báo cáo `open` nào. Báo cáo gửi sau lúc
 * này vẫn `open` (nhóm về "Chờ xử lý"); người cũ báo cáo lại được vì unique chỉ xét báo cáo `open`. Không email hay thông
 * báo cho ai.
 */
export async function closeEventReports(
  db: Database,
  ctx: PlatformAdminContext,
  eventId: string,
): Promise<EventReportsCloseResult> {
  return db.transaction(async (tx) => {
    const reader = await platformAdminScope(tx, ctx, { type: 'event_report_group', id: eventId });
    const event = await saleEventById(reader, eventId);
    const t = eventReports;
    const closed = await tx
      .update(t)
      .set({ status: 'closed', closedAt: sql`now()`, closedBy: ctx.userId })
      .where(and(eq(t.eventId, event.id), eq(t.status, 'open')))
      .returning({ id: t.id, organizationId: t.organizationId });
    for (const report of closed) {
      await audit.record(tx, {
        actorUserId: ctx.userId,
        organizationId: report.organizationId,
        action: 'event_report.closed',
        target: { type: 'event_report', id: report.id },
        changedFields: ['status', 'closed_at', 'closed_by'],
      });
    }
    return { eventId: event.id, status: EventReportGroupStatus.RESOLVED, closedCount: closed.length };
  });
}

/** Một dòng nhật ký khóa/mở khóa, hoặc hủy Sự kiện (Story 7.5) (`flows` ghi qua `appendModerationLog`). */
export interface ModerationLogInput {
  organizationId: string;
  /** Sự kiện bị khóa/mở khóa hay bị hủy (Story 7.5); `null` khi đối tượng là BTC. */
  eventId: string | null;
  target: ModerationTarget;
  action: ModerationAction;
  reason: string;
  actorUserId: string;
}

/**
 * Service công khai của `admin` cho `flows.lockEvent`/`unlockEvent`/`lockOrganization`/`unlockOrganization`: chèn một dòng
 * `moderation_log` trong `tx` của flow (rollback thì không có dòng). Bảng chỉ-thêm: không sửa, không xóa.
 */
export async function appendModerationLog(tx: Tx, entry: ModerationLogInput): Promise<void> {
  await tx.insert(moderationLog).values({
    organizationId: entry.organizationId,
    eventId: entry.target === 'event' ? entry.eventId : null,
    target: entry.target,
    action: entry.action,
    reason: entry.reason,
    actorUserId: entry.actorUserId,
  });
}
