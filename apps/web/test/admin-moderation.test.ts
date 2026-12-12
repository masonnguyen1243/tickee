import { ErrorCode, LOCK_REASON_MAX, LOCK_REASON_MIN } from '@tickee/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ADMIN_QUERY_KEY, EVENT_REPORTS_QUERY_KEY } from '@/lib/admin/api';
import {
  ADMIN_EVENT_REPORTS_TAB_PATH,
  adminEventCancelPreviewQueryKey,
  adminOrganizationEventsQueryKey,
  CANCEL_EVENT_LABEL,
  CANCEL_EVENT_TOAST,
  canCancelLockedEvent,
  cancelLockedEventConsequences,
  closeReportsConsequence,
  closeReportsToast,
  EVENT_REPORT_FILTER_LABEL,
  EVENT_REPORT_FILTERS,
  EVENT_REPORT_GROUP_STATUS_BADGE,
  EVENT_REPORT_STATUS_BADGE,
  DOWNLOAD_REFUNDS_CSV_LABEL,
  downloadAdminEventRefundsCsv,
  eventReportGroupQueryKey,
  eventReportGroupsQueryKey,
  fetchAdminEventCancelPreview,
  fetchAdminOrganizationEvents,
  fetchEventReportGroup,
  fetchEventReportGroups,
  isSettledLockedEventCancelError,
  isSettledModerationError,
  LOCK_EVENT_CONSEQUENCE,
  lockConsequence,
  lockReasonError,
  lockReasonHint,
  MODERATION_ACTION_LABEL,
  moderationActorLabel,
  moderationApiPath,
  moderationDoneToast,
  EVENT_STATUS_LABEL,
  ORGANIZATION_EVENTS_EMPTY,
  ORGANIZATION_EVENTS_TITLE,
  postCloseEventReports,
  postLockedEventCancel,
  postModeration,
  reasonCountLabel,
  reportCountLabel,
  UNLOCK_CONSEQUENCE,
  unlockButtonLabel,
  unlockTitle,
} from '@/lib/admin/moderation';
import { ApiError, serviceUnavailableError } from '@/lib/api/errors';

/*
 * Story 7.4-b: mục Báo cáo của Quản trị Tingee — khóa query, gọi api (danh sách, chi tiết, khóa/mở khóa, đóng báo cáo:
 * header `Idempotency-Key`, body), kiểm lý do ở máy khách, nhãn và câu chữ của bảng, chi tiết và `Dialog`.
 */

const EVENT = '019a3b2c-0712-7abc-8def-0123456789ab';
const OTHER_EVENT = '019a3b2c-0712-7abc-8def-0123456789ac';
const ORG = '019a3b2c-5678-7abc-8def-0123456789ab';
const KEY = '019a3b2c-0000-4abc-8def-0123456789ab';
const LOCKED_AT = '2026-11-30T03:00:00.000Z';

const moderatedEvent = (lock: { lockedAt: string; reason: string } | null = null) => ({
  id: EVENT,
  name: 'Giải chạy Hà Nội 2026',
  slug: 'giai-chay-ha-noi-2026-c4d5',
  status: 'published',
  lock,
});
const moderatedOrganization = (lock: { lockedAt: string; reason: string } | null = null) => ({
  id: ORG,
  name: 'CLB Cờ Vua Quận 3',
  lock,
});

describe('khóa query', () => {
  it('danh sách và chi tiết nằm dưới gốc mục Báo cáo, cùng dưới gốc khu admin (một lệnh invalidate tải lại cả hai)', () => {
    const pending = eventReportGroupsQueryKey('pending');
    const all = eventReportGroupsQueryKey('all');
    const detail = eventReportGroupQueryKey(EVENT);
    for (const key of [pending, all, detail]) {
      expect(key.slice(0, EVENT_REPORTS_QUERY_KEY.length)).toEqual([...EVENT_REPORTS_QUERY_KEY]);
      expect(key.slice(0, ADMIN_QUERY_KEY.length)).toEqual([...ADMIN_QUERY_KEY]);
    }
    expect(pending).not.toEqual(all);
    expect(detail).not.toEqual(eventReportGroupQueryKey(OTHER_EVENT));
  });

  it('"Quay lại" về tab Báo cáo của /admin', () => {
    expect(ADMIN_EVENT_REPORTS_TAB_PATH).toBe('/admin?tab=bao-cao');
  });
});

describe('gọi api', () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', 'http://api.test');
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  const json = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

  it('danh sách theo bộ lọc, kèm cookie; chi tiết theo id Sự kiện', async () => {
    fetchMock.mockResolvedValue(json([]));
    expect(await fetchEventReportGroups('pending')).toEqual([]);
    expect(fetchMock.mock.calls[0]![0]).toBe('http://api.test/v1/admin/event-reports?status=pending');
    expect(fetchMock.mock.calls[0]![1]?.credentials).toBe('include');
    fetchMock.mockResolvedValue(json([]));
    await fetchEventReportGroups('all');
    expect(fetchMock.mock.calls[1]![0]).toBe('http://api.test/v1/admin/event-reports?status=all');

    const detail = {
      event: moderatedEvent({ lockedAt: LOCKED_AT, reason: 'Lừa đảo rõ ràng' }),
      organization: moderatedOrganization(),
      status: 'pending',
      openCount: 1,
      reports: [
        {
          id: '019a3b2c-0a00-7abc-8def-0123456789ab',
          reason: 'scam',
          description: null,
          createdAt: LOCKED_AT,
          status: 'open',
          closedAt: null,
          reporterIpLabel: 'a1b2c3',
        },
      ],
      log: [],
    };
    fetchMock.mockResolvedValue(json(detail));
    expect(await fetchEventReportGroup(EVENT)).toEqual(detail);
    expect(fetchMock.mock.calls[2]![0]).toBe(`http://api.test/v1/admin/event-reports/${EVENT}`);
  });

  it('khóa/mở khóa Sự kiện hay BTC: POST đúng route, body { reason } đã trim, header Idempotency-Key', async () => {
    const cases = [
      ['lock', 'event', `/admin/events/${EVENT}/lock`],
      ['unlock', 'event', `/admin/events/${EVENT}/unlock`],
      ['lock', 'organization', `/admin/organizations/${ORG}/lock`],
      ['unlock', 'organization', `/admin/organizations/${ORG}/unlock`],
    ] as const;
    for (const [index, [kind, target, path]] of cases.entries()) {
      const id = target === 'event' ? EVENT : ORG;
      expect(moderationApiPath({ kind, target, id })).toBe(path);
      const status = { target, id, lock: kind === 'lock' ? { lockedAt: LOCKED_AT, reason: 'Lừa đảo rõ ràng' } : null };
      fetchMock.mockResolvedValue(json(status));
      expect(await postModeration({ kind, target, id, reason: '  Lừa đảo rõ ràng \n' }, KEY)).toEqual(status);
      const [url, init] = fetchMock.mock.calls[index]!;
      expect(url).toBe(`http://api.test/v1${path}`);
      expect(init?.method).toBe('POST');
      expect(new Headers(init?.headers).get('idempotency-key')).toBe(KEY);
      expect(new Headers(init?.headers).get('content-type')).toBe('application/json');
      expect(JSON.parse(init?.body as string)).toEqual({ reason: 'Lừa đảo rõ ràng' });
    }
  });

  it('"Đánh dấu đã xử lý": POST …/close kèm Idempotency-Key, không body', async () => {
    fetchMock.mockResolvedValue(json({ eventId: EVENT, status: 'resolved', closedCount: 3 }));
    expect(await postCloseEventReports(EVENT, KEY)).toEqual({ eventId: EVENT, status: 'resolved', closedCount: 3 });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`http://api.test/v1/admin/event-reports/${EVENT}/close`);
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('idempotency-key')).toBe(KEY);
    expect(init?.body ?? null).toBeNull();
  });
});

describe('lỗi đã chốt của thao tác', () => {
  it('404 và 400 đã chốt (bỏ khóa, toast, tải lại); mạng, 5xx thì không', () => {
    expect(isSettledModerationError(new ApiError(ErrorCode.EVENT_NOT_FOUND, 'x', null, 404))).toBe(true);
    expect(isSettledModerationError(new ApiError(ErrorCode.NOT_FOUND, 'x', null, 404))).toBe(true);
    expect(isSettledModerationError(new ApiError(ErrorCode.VALIDATION_FAILED, 'x', null, 400))).toBe(true);
    expect(isSettledModerationError(serviceUnavailableError(new Error('offline')))).toBe(false);
    expect(isSettledModerationError(new ApiError(ErrorCode.INTERNAL_ERROR, 'x', null, 500))).toBe(false);
    expect(isSettledModerationError(new Error('x'))).toBe(false);
  });
});

describe('lý do khóa / mở khóa', () => {
  it(`bắt buộc, ${LOCK_REASON_MIN}–${LOCK_REASON_MAX} ký tự sau trim`, () => {
    expect(lockReasonError('')).toBe('Nhập lý do.');
    expect(lockReasonError('   \n ')).toBe('Nhập lý do.');
    expect(lockReasonError('abcd')).toBe(`Lý do cần ít nhất ${LOCK_REASON_MIN} ký tự.`);
    expect(lockReasonError('  abcd  ')).toBe(`Lý do cần ít nhất ${LOCK_REASON_MIN} ký tự.`);
    expect(lockReasonError('abcde')).toBeNull();
    expect(lockReasonError(`  ${'a'.repeat(LOCK_REASON_MAX)}  `)).toBeNull();
    expect(lockReasonError('a'.repeat(LOCK_REASON_MAX + 1))).toBe(`Lý do tối đa ${LOCK_REASON_MAX} ký tự.`);
  });

  it('bộ đếm theo độ dài sau trim', () => {
    expect(lockReasonHint('')).toBe('Bắt buộc, từ 5 đến 500 ký tự · 0/500');
    expect(lockReasonHint('  Lừa đảo  ')).toBe('Bắt buộc, từ 5 đến 500 ký tự · 7/500');
  });
});

describe('nhãn', () => {
  it('trạng thái nhóm và báo cáo: "Chờ xử lý" (warning) / "Đã xử lý" (neutral); bộ lọc "Chờ xử lý" trước "Tất cả"', () => {
    expect(EVENT_REPORT_GROUP_STATUS_BADGE).toEqual({
      pending: { label: 'Chờ xử lý', tone: 'warning' },
      resolved: { label: 'Đã xử lý', tone: 'neutral' },
    });
    expect(EVENT_REPORT_STATUS_BADGE.open.label).toBe('Chờ xử lý');
    expect(EVENT_REPORT_STATUS_BADGE.closed.label).toBe('Đã xử lý');
    expect(EVENT_REPORT_FILTERS.map((f) => EVENT_REPORT_FILTER_LABEL[f])).toEqual(['Chờ xử lý', 'Tất cả']);
  });

  it('lý do kèm số theo nhãn của danh mục; số báo cáo mở/tổng', () => {
    expect(reasonCountLabel({ reason: 'scam', count: 2 })).toBe('Lừa đảo, thu tiền mà không tổ chức (2)');
    expect(reasonCountLabel({ reason: 'other', count: 1 })).toBe('Lý do khác (1)');
    expect(reportCountLabel(2, 3)).toBe('2/3');
    expect(reportCountLabel(0, 4)).toBe('0/4');
  });

  it('người làm của dòng nhật ký', () => {
    expect(moderationActorLabel({ actorEmail: 'admin@tingee.vn' })).toBe('admin@tingee.vn');
    expect(moderationActorLabel({ actorEmail: null })).toBe('Không rõ');
  });
});

describe('câu chữ Dialog và toast', () => {
  it('hậu quả của khóa theo đối tượng; mở khóa; đóng báo cáo nêu số báo cáo', () => {
    expect(lockConsequence('event', 'CLB Cờ Vua Quận 3')).toBe(LOCK_EVENT_CONSEQUENCE);
    expect(LOCK_EVENT_CONSEQUENCE).toBe(
      'Sự kiện ngừng nhận Đơn ngay. Đơn đang chờ thanh toán vẫn được trả tiền và phát Vé; Vé đã phát vẫn hợp lệ. BTC không sửa được Sự kiện này.',
    );
    expect(lockConsequence('organization', 'CLB Cờ Vua Quận 3')).toBe(
      'Mọi Sự kiện của CLB Cờ Vua Quận 3 ngừng nhận Đơn; BTC không tạo hay sửa Sự kiện nào. BTC vẫn xem Đơn, check-in và xuất danh sách.',
    );
    expect(UNLOCK_CONSEQUENCE).toBe('Sự kiện bán lại nếu còn bán được. Khóa khác (Sự kiện hoặc BTC) vẫn giữ.');
    expect(closeReportsConsequence(3)).toMatch(/^Đóng 3 báo cáo đang chờ xử lý của Sự kiện này\./);
    expect(unlockTitle('event')).toBe('Mở khóa Sự kiện?');
    expect(unlockTitle('organization')).toBe('Mở khóa BTC?');
    expect(unlockButtonLabel('organization')).toBe('Mở khóa BTC');
  });

  it('toast kết quả', () => {
    expect(moderationDoneToast({ kind: 'lock', target: 'event' })).toBe('Đã khóa Sự kiện.');
    expect(moderationDoneToast({ kind: 'unlock', target: 'organization' })).toBe('Đã mở khóa BTC.');
    expect(closeReportsToast(2)).toBe('Đã đánh dấu đã xử lý 2 báo cáo.');
    expect(closeReportsToast(0)).toBe('Không còn báo cáo nào chờ xử lý.');
  });
});

describe('hủy Sự kiện đang bị khóa (Story 7.5)', () => {
  const lock = { lockedAt: LOCKED_AT, reason: 'Lừa đảo rõ ràng' };

  it('Sự kiện của BTC dưới gốc khu admin (một lệnh invalidate tải lại chi tiết, danh sách nhóm và Sự kiện của BTC); xem trước nằm ngoài gốc (refresh sau khi hủy không gọi lại cancel-preview)', () => {
    expect(adminOrganizationEventsQueryKey(ORG).slice(0, ADMIN_QUERY_KEY.length)).toEqual([...ADMIN_QUERY_KEY]);
    expect(adminOrganizationEventsQueryKey(ORG)).not.toEqual(adminOrganizationEventsQueryKey(EVENT));
    expect(adminEventCancelPreviewQueryKey(EVENT).slice(0, ADMIN_QUERY_KEY.length)).not.toEqual([...ADMIN_QUERY_KEY]);
    expect(adminEventCancelPreviewQueryKey(EVENT)).toContain(EVENT);
  });

  it('nút "Hủy Sự kiện" chỉ khi Sự kiện published/hidden và Sự kiện hoặc BTC bị khóa', () => {
    for (const status of ['published', 'hidden'] as const) {
      expect(canCancelLockedEvent({ status, lock }, { lock: null }), status).toBe(true);
      expect(canCancelLockedEvent({ status, lock: null }, { lock }), status).toBe(true);
      expect(canCancelLockedEvent({ status, lock }, { lock }), status).toBe(true);
      expect(canCancelLockedEvent({ status, lock: null }, { lock: null }), status).toBe(false);
    }
    for (const status of ['draft', 'cancelled'] as const) {
      expect(canCancelLockedEvent({ status, lock }, { lock }), status).toBe(false);
    }
  });

  it('câu hậu quả theo số liệu xem trước; nhãn, toast, nhãn nhật ký, tiêu đề, câu rỗng và trạng thái của bảng Sự kiện', () => {
    expect(cancelLockedEventConsequences({ validTickets: 1234, emailBuyers: 2 })).toEqual([
      'Mọi Vé (1.234) sẽ bị hủy, kể cả Vé đã check-in.',
      'Email gửi tới 2 Người mua, báo Tingee đã hủy và cách đòi lại tiền.',
      'Không hoàn tác được. Sự kiện vẫn giữ khóa.',
    ]);
    expect(cancelLockedEventConsequences({ validTickets: 0, emailBuyers: 0 })[0]).toBe(
      'Mọi Vé (0) sẽ bị hủy, kể cả Vé đã check-in.',
    );
    expect(CANCEL_EVENT_LABEL).toBe('Hủy Sự kiện');
    expect(CANCEL_EVENT_TOAST).toBe('Đã hủy Sự kiện. Email đang được gửi tới Người mua.');
    expect(MODERATION_ACTION_LABEL).toEqual({ locked: 'Khóa', unlocked: 'Mở khóa', cancelled: 'Hủy Sự kiện' });
    expect(ORGANIZATION_EVENTS_TITLE).toBe('Sự kiện của BTC');
    expect(ORGANIZATION_EVENTS_EMPTY).toBe('BTC không có Sự kiện nào đang bán, ẩn hay đã hủy.');
    // Bảng Sự kiện của BTC (Quyết định 7): Sự kiện đã hủy ghi "Đã hủy" dù do ai hủy.
    expect([EVENT_STATUS_LABEL.published, EVENT_STATUS_LABEL.hidden, EVENT_STATUS_LABEL.cancelled]).toEqual([
      'Đã mở bán',
      'Ẩn',
      'Đã hủy',
    ]);
    expect(DOWNLOAD_REFUNDS_CSV_LABEL).toBe('Tải CSV hoàn tiền');
  });

  it('lỗi đã chốt của lệnh hủy: 404, 400, 409 EVENT_STATUS_CONFLICT, 409 EVENT_NOT_LOCKED; mạng, 5xx, 409 khác thì không', () => {
    expect(isSettledLockedEventCancelError(new ApiError(ErrorCode.EVENT_NOT_FOUND, 'x', null, 404))).toBe(true);
    expect(isSettledLockedEventCancelError(new ApiError(ErrorCode.VALIDATION_FAILED, 'x', null, 400))).toBe(true);
    expect(isSettledLockedEventCancelError(new ApiError(ErrorCode.EVENT_STATUS_CONFLICT, 'x', { status: 'cancelled' }, 409))).toBe(
      true,
    );
    expect(isSettledLockedEventCancelError(new ApiError(ErrorCode.EVENT_NOT_LOCKED, 'x', null, 409))).toBe(true);
    expect(isSettledLockedEventCancelError(new ApiError(ErrorCode.EVENT_LOCKED, 'x', null, 409))).toBe(false);
    expect(isSettledLockedEventCancelError(serviceUnavailableError(new Error('offline')))).toBe(false);
    expect(isSettledLockedEventCancelError(new ApiError(ErrorCode.INTERNAL_ERROR, 'x', null, 500))).toBe(false);
  });

  describe('gọi api', () => {
    const fetchMock = vi.fn<typeof fetch>();
    beforeEach(() => {
      vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', 'http://api.test');
      vi.stubGlobal('fetch', fetchMock);
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      fetchMock.mockReset();
    });

    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

    it('xem trước và Sự kiện của BTC: GET kèm cookie', async () => {
      fetchMock.mockResolvedValue(json({ validTickets: 3, emailBuyers: 2 }));
      expect(await fetchAdminEventCancelPreview(EVENT)).toEqual({ validTickets: 3, emailBuyers: 2 });
      expect(fetchMock.mock.calls[0]![0]).toBe(`http://api.test/v1/admin/events/${EVENT}/cancel-preview`);
      expect(fetchMock.mock.calls[0]![1]?.credentials).toBe('include');
      const events = [
        { id: EVENT, name: 'Giải chạy', slug: 'giai-chay-c4d5', status: 'hidden', lock, validTickets: 4 },
        { id: OTHER_EVENT, name: 'Giải bơi', slug: 'giai-boi-c4d6', status: 'published', lock: null, validTickets: 0 },
        { id: OTHER_EVENT, name: 'Giải đạp', slug: 'giai-dap-c4d7', status: 'cancelled', lock, validTickets: 0 },
      ];
      fetchMock.mockResolvedValue(json(events));
      expect(await fetchAdminOrganizationEvents(ORG)).toEqual(events);
      expect(fetchMock.mock.calls[1]![0]).toBe(`http://api.test/v1/admin/organizations/${ORG}/events`);
    });

    it('hủy: POST …/cancel, body { reason } đã trim, header Idempotency-Key', async () => {
      const result = { ...moderatedEvent(lock), status: 'cancelled' };
      fetchMock.mockResolvedValue(json(result));
      expect(await postLockedEventCancel(EVENT, '  Lừa đảo đã xác minh \n', KEY)).toEqual(result);
      const [url, init] = fetchMock.mock.calls[0]!;
      expect(url).toBe(`http://api.test/v1/admin/events/${EVENT}/cancel`);
      expect(init?.method).toBe('POST');
      expect(new Headers(init?.headers).get('idempotency-key')).toBe(KEY);
      expect(JSON.parse(init?.body as string)).toEqual({ reason: 'Lừa đảo đã xác minh' });
    });

    it('CSV hoàn tiền của admin: tải Blob và tên file của api; thiếu Content-Disposition → hoan-tien.csv', async () => {
      fetchMock.mockResolvedValue(
        new Response('\uFEFFTên người mua\r\n', {
          status: 200,
          headers: {
            'content-type': 'text/csv; charset=utf-8',
            'content-disposition': 'attachment; filename="hoan-tien-giai-chay-c4d5-20261212-1200.csv"',
          },
        }),
      );
      const { filename } = await downloadAdminEventRefundsCsv(EVENT);
      expect(fetchMock.mock.calls[0]![0]).toBe(`http://api.test/v1/admin/events/${EVENT}/refunds/export`);
      expect(filename).toBe('hoan-tien-giai-chay-c4d5-20261212-1200.csv');
      fetchMock.mockResolvedValue(new Response('x', { status: 200, headers: { 'content-type': 'text/csv' } }));
      expect((await downloadAdminEventRefundsCsv(EVENT)).filename).toBe('hoan-tien.csv');
    });
  });
});
