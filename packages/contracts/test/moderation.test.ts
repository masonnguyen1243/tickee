import { describe, expect, it } from 'vitest';
import {
  ADMIN_EVENT_REPORTS_API_PATH,
  adminEventCancelApiPath,
  adminEventCancelPreviewApiPath,
  adminEventLockApiPath,
  adminEventRefundsExportApiPath,
  adminEventReportApiPath,
  adminEventReportCloseApiPath,
  adminEventReportPath,
  adminEventUnlockApiPath,
  adminOrganizationEventsApiPath,
  adminOrganizationLockApiPath,
  adminOrganizationUnlockApiPath,
} from '../src/admin.js';
import { ErrorCode } from '../src/errors.js';
import { EventDetail } from '../src/event.js';
import {
  ModeratedOrganizationEventList,
  EventReportGroupQuery,
  LOCK_REASON_MAX,
  LOCK_REASON_MIN,
  LockedEventCancelRequest,
  LockedEventCancelResult,
  LockRequest,
  LockStatus,
  ModerationLogEntry,
} from '../src/moderation.js';
import { STATUS_NOTICE_PRIORITY, StatusNoticeCode } from '../src/reporting.js';

const ID = '019a3b2c-5678-7abc-8def-0123456789ab';

describe('khóa và mở khóa (Story 7.4)', () => {
  it('lý do bắt buộc, trim, 5–500 ký tự', () => {
    expect(LockRequest.parse({ reason: '  abcde  ' })).toEqual({ reason: 'abcde' });
    expect(LockRequest.parse({ reason: 'x'.repeat(LOCK_REASON_MAX) }).reason).toHaveLength(LOCK_REASON_MAX);
    for (const reason of [undefined, '', '   ', 'x'.repeat(LOCK_REASON_MIN - 1), ` ${'x'.repeat(LOCK_REASON_MIN - 1)} `, 'x'.repeat(LOCK_REASON_MAX + 1), 42]) {
      expect(LockRequest.safeParse({ reason }).success, String(reason)).toBe(false);
    }
  });

  it('LockStatus: khóa hiện tại hoặc null', () => {
    expect(LockStatus.safeParse({ target: 'event', id: ID, lock: null }).success).toBe(true);
    expect(
      LockStatus.safeParse({ target: 'organization', id: ID, lock: { lockedAt: '2026-11-29T03:04:05.123Z', reason: 'Vi phạm' } })
        .success,
    ).toBe(true);
    expect(LockStatus.safeParse({ target: 'ticket', id: ID, lock: null }).success).toBe(false);
  });

  it('mã lỗi ORGANIZATION_LOCKED; hai notice khóa đứng đầu thứ tự ưu tiên', () => {
    expect(ErrorCode.ORGANIZATION_LOCKED).toBe('ORGANIZATION_LOCKED');
    expect(STATUS_NOTICE_PRIORITY.slice(0, 2)).toEqual([StatusNoticeCode.ORGANIZATION_LOCKED, StatusNoticeCode.EVENT_LOCKED]);
  });

  it('EventDetail: lock và organizationLocked, mặc định khi vắng (phản hồi của api cũ)', () => {
    const base = {
      id: ID,
      slug: 'giai-chay-ab12',
      name: 'Giải chạy',
      status: 'published',
      startsAt: '2026-11-16T07:00:00+07:00',
      endsAt: '2026-11-16T17:00:00+07:00',
      effectiveEndAt: '2026-11-16T17:00:00+07:00',
      imageUrl: null,
      payoutAccountId: null,
      payoutAccount: null,
      organizationId: ID,
      endedManuallyAt: null,
      venue: null,
      description: null,
      refundPolicy: null,
      imageKey: null,
      maxTicketsPerOrder: 10,
      createdAt: '2026-11-01T07:00:00+07:00',
      updatedAt: '2026-11-01T07:00:00+07:00',
    };
    expect(EventDetail.parse(base)).toMatchObject({ lock: null, organizationLocked: false, cancelledByPlatform: false });
    // Story 7.5: Quản trị Tingee đã hủy.
    expect(
      EventDetail.parse({ ...base, status: 'cancelled', cancelledAt: '2026-12-12T10:00:00+07:00', cancelledByPlatform: true })
        .cancelledByPlatform,
    ).toBe(true);
    expect(
      EventDetail.parse({ ...base, lock: { lockedAt: '2026-11-29T10:00:00+07:00' }, organizationLocked: true }),
    ).toMatchObject({ lock: { lockedAt: '2026-11-29T10:00:00+07:00' }, organizationLocked: true });
  });
});

describe('mục Báo cáo (Story 7.4)', () => {
  it('bộ lọc mặc định pending, nhận all, từ chối giá trị khác', () => {
    expect(EventReportGroupQuery.parse({})).toEqual({ status: 'pending' });
    expect(EventReportGroupQuery.parse({ status: 'all' })).toEqual({ status: 'all' });
    expect(EventReportGroupQuery.safeParse({ status: 'open' }).success).toBe(false);
  });

  it('đường dẫn', () => {
    expect(ADMIN_EVENT_REPORTS_API_PATH).toBe('/admin/event-reports');
    expect(adminEventReportApiPath(ID)).toBe(`/admin/event-reports/${ID}`);
    expect(adminEventReportCloseApiPath(ID)).toBe(`/admin/event-reports/${ID}/close`);
    expect(adminEventLockApiPath(ID)).toBe(`/admin/events/${ID}/lock`);
    expect(adminEventUnlockApiPath(ID)).toBe(`/admin/events/${ID}/unlock`);
    expect(adminOrganizationLockApiPath(ID)).toBe(`/admin/organizations/${ID}/lock`);
    expect(adminOrganizationUnlockApiPath(ID)).toBe(`/admin/organizations/${ID}/unlock`);
    expect(adminEventReportPath(ID)).toBe(`/admin/bao-cao/${ID}`);
  });
});

describe('Quản trị Tingee hủy Sự kiện đang bị khóa (Story 7.5)', () => {
  const lock = { lockedAt: '2026-12-12T03:04:05.123Z', reason: 'Nhiều báo cáo lừa đảo' };

  it('body như khóa: lý do bắt buộc, trim, 5–500 ký tự', () => {
    expect(LockedEventCancelRequest.parse({ reason: '  Lừa đảo đã xác minh  ' })).toEqual({ reason: 'Lừa đảo đã xác minh' });
    for (const reason of [undefined, '', '    ', 'abcd', 'x'.repeat(LOCK_REASON_MAX + 1)]) {
      expect(LockedEventCancelRequest.safeParse({ reason }).success, String(reason)).toBe(false);
    }
  });

  it('kết quả: Sự kiện cancelled, khóa giữ nguyên (hoặc null khi chỉ BTC bị khóa)', () => {
    const event = { id: ID, name: 'Giải chạy', slug: 'giai-chay-ab12', status: 'cancelled', lock };
    expect(LockedEventCancelResult.parse(event)).toEqual(event);
    expect(LockedEventCancelResult.parse({ ...event, lock: null }).lock).toBeNull();
    expect(LockedEventCancelResult.safeParse({ ...event, status: 'published' }).success).toBe(false);
  });

  it('Sự kiện của BTC: published/hidden/cancelled (không nháp), kèm khóa và số Vé valid', () => {
    const row = { id: ID, name: 'Giải chạy', slug: 'giai-chay-ab12', status: 'published', lock: null, validTickets: 3 };
    const list = [row, { ...row, status: 'hidden', lock, validTickets: 0 }, { ...row, status: 'cancelled', validTickets: 0 }];
    expect(ModeratedOrganizationEventList.parse(list)).toEqual(list);
    for (const bad of [{ status: 'draft' }, { status: 'voided' }, { validTickets: -1 }, { validTickets: 1.5 }]) {
      expect(ModeratedOrganizationEventList.safeParse([{ ...row, ...bad }]).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it('nhật ký có hành động cancelled; mã lỗi EVENT_NOT_LOCKED', () => {
    const entry = { id: ID, target: 'event', action: 'cancelled', reason: 'Lừa đảo', actorEmail: null, createdAt: lock.lockedAt };
    expect(ModerationLogEntry.parse(entry)).toEqual(entry);
    expect(ModerationLogEntry.safeParse({ ...entry, action: 'voided' }).success).toBe(false);
    expect(ErrorCode.EVENT_NOT_LOCKED).toBe('EVENT_NOT_LOCKED');
  });

  it('đường dẫn', () => {
    expect(adminEventCancelApiPath(ID)).toBe(`/admin/events/${ID}/cancel`);
    expect(adminEventCancelPreviewApiPath(ID)).toBe(`/admin/events/${ID}/cancel-preview`);
    expect(adminOrganizationEventsApiPath(ID)).toBe(`/admin/organizations/${ID}/events`);
    expect(adminEventRefundsExportApiPath(ID)).toBe(`/admin/events/${ID}/refunds/export`);
  });
});
