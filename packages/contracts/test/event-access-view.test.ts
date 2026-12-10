import { describe, expect, it } from 'vitest';
import {
  checkinProgressSourceOf,
  EVENT_BLOCK_PERMISSIONS,
  EVENT_PERMISSION_PRESETS,
  EVENT_TAB_KEYS,
  EVENT_TAB_PERMISSIONS,
  eventEntryOf,
  eventViewOf,
  isScannerOnly,
  landingOf,
  OWNER_ONLY,
  type EventMembership,
  type EventPermission,
  type MembershipList,
} from '../src/index.js';

const ORG = '019a3b2c-0c00-7abc-8def-000000000001';
const ORG_2 = '019a3b2c-0c00-7abc-8def-000000000002';
const EVENT = '019a3b2c-0c00-7abc-8def-0000000000a1';
const EVENT_2 = '019a3b2c-0c00-7abc-8def-0000000000a2';

const SCANNER = EVENT_PERMISSION_PRESETS.scanner;
const MANAGER = EVENT_PERMISSION_PRESETS.manager;

const membership = (permissions: readonly EventPermission[], overrides: Partial<EventMembership> = {}): EventMembership => ({
  eventId: EVENT,
  eventName: 'Đêm nhạc',
  status: 'published',
  ended: false,
  startsAt: '2026-12-20T12:00:00.000Z',
  organizationId: ORG,
  organizationName: 'CLB',
  permissions: [...permissions],
  ...overrides,
});

const list = (events: EventMembership[], organizations: MembershipList['organizations'] = []): MembershipList => ({
  organizations,
  events,
});

describe('bảng quyền của tab và khối (Story 10.4)', () => {
  it('đúng bảng "Always": Tổng quan, Đơn → Xem Đơn; Hạng vé, Form mua → Sửa; Check-in → Xem Đơn hoặc Quản lý CTV; Cài đặt → Sửa hoặc Vòng đời; Thành viên → chỉ Owner', () => {
    expect(EVENT_TAB_PERMISSIONS).toEqual({
      'tong-quan': ['orders.view'],
      don: ['orders.view'],
      'hang-ve': ['event.edit'],
      'form-mua': ['event.edit'],
      'check-in': ['orders.view', 'checkers.manage'],
      'thanh-vien': OWNER_ONLY,
      'cai-dat': ['event.edit', 'event.lifecycle'],
    });
    expect(Object.keys(EVENT_TAB_PERMISSIONS)).toEqual([...EVENT_TAB_KEYS]);
  });

  it('khối: thông tin, Google Sheets, thiết lập → Sửa; Ẩn/Kết thúc/Hủy và "Mở bán" → Vòng đời; tài khoản nhận tiền → chỉ Owner; Màn quét → Soát vé', () => {
    expect(EVENT_BLOCK_PERMISSIONS).toEqual({
      info: ['event.edit'],
      sheets: OWNER_ONLY,
      setup: ['event.edit'],
      lifecycle: ['event.lifecycle'],
      publish: ['event.lifecycle'],
      payout: OWNER_ONLY,
      'review-handle': ['review_queue.handle'],
      'checkin-progress': ['orders.view', 'checkin.scan'],
      'checker-manage': ['checkers.manage'],
      scan: ['checkin.scan'],
    });
  });
});

describe('eventViewOf', () => {
  it('Owner: mọi tab, mọi khối', () => {
    const view = eventViewOf('owner');
    expect(view.tabs).toEqual([...EVENT_TAB_KEYS]);
    expect(view.firstTab).toBe('tong-quan');
    expect(Object.values(view.blocks).every(Boolean)).toBe(true);
  });

  it('bộ manager: mọi tab trừ Thành viên; mọi khối trừ tài khoản nhận tiền và Google Sheets (chỉ Owner)', () => {
    const view = eventViewOf(MANAGER);
    expect(view.tabs).toEqual(['tong-quan', 'don', 'hang-ve', 'form-mua', 'check-in', 'cai-dat']);
    expect(view.blocks.payout).toBe(false);
    expect(view.blocks.sheets).toBe(false);
    const { payout: _payout, sheets: _sheets, ...rest } = view.blocks;
    expect(Object.values(rest).every(Boolean)).toBe(true);
  });

  it('bộ scanner: không tab nào, chỉ khối Màn quét và tiến độ', () => {
    const view = eventViewOf(SCANNER);
    expect(view.tabs).toEqual([]);
    expect(view.firstTab).toBeNull();
    expect(view.blocks).toMatchObject({ scan: true, 'checkin-progress': true, 'checker-manage': false, info: false });
    // Người chỉ Soát vé không gọi được route đọc chung của dashboard; mọi tập quyền khác thì gọi được.
    expect(view.dashboard).toBe(false);
    expect(eventViewOf(['review_queue.handle']).dashboard).toBe(true);
    expect(eventViewOf('owner').dashboard).toBe(true);
  });

  it('Xem Đơn + Xử lý "Cần xử lý": Tổng quan, Đơn, Check-in; không sửa, không vòng đời', () => {
    const view = eventViewOf(['orders.view', 'review_queue.handle']);
    expect(view.tabs).toEqual(['tong-quan', 'don', 'check-in']);
    expect(view.blocks).toMatchObject({
      'review-handle': true,
      'checkin-progress': true,
      'checker-manage': false,
      scan: false,
      info: false,
      lifecycle: false,
      publish: false,
    });
  });

  it('chỉ Sửa: Hạng vé là tab đầu; Cài đặt có thông tin, không Sheets (chỉ Owner), không có vòng đời, không "Mở bán"', () => {
    const view = eventViewOf(['event.edit']);
    expect(view.tabs).toEqual(['hang-ve', 'form-mua', 'cai-dat']);
    expect(view.firstTab).toBe('hang-ve');
    expect(view.blocks).toMatchObject({ info: true, sheets: false, setup: true, lifecycle: false, publish: false, payout: false });
  });

  it('chỉ Vòng đời: chỉ tab Cài đặt với nhóm vòng đời', () => {
    const view = eventViewOf(['event.lifecycle']);
    expect(view.tabs).toEqual(['cai-dat']);
    expect(view.blocks).toMatchObject({ info: false, sheets: false, lifecycle: true, publish: true });
  });

  it('chỉ Quản lý CTV: tab Check-in với khối CTV, không khối tiến độ; chỉ Xử lý "Cần xử lý": không tab nào', () => {
    const checkers = eventViewOf(['checkers.manage']);
    expect(checkers.tabs).toEqual(['check-in']);
    expect(checkers.blocks).toMatchObject({ 'checker-manage': true, 'checkin-progress': false, scan: false });
    expect(eventViewOf(['review_queue.handle']).tabs).toEqual([]);
  });
});

describe('checkinProgressSourceOf', () => {
  it('Owner và người có Soát vé đọc route check-in; Xem Đơn không Soát vé đọc Tổng quan; còn lại không có khối', () => {
    expect(checkinProgressSourceOf('owner', true)).toBe('checkin');
    expect(checkinProgressSourceOf(MANAGER, false)).toBe('checkin');
    expect(checkinProgressSourceOf(['orders.view'], false)).toBe('overview');
    expect(checkinProgressSourceOf(['checkers.manage'], false)).toBeNull();
  });

  it('Sự kiện đã kết thúc hoặc hủy: quyền Soát vé của thành viên đã hết, có Xem Đơn thì đọc Tổng quan', () => {
    expect(checkinProgressSourceOf(MANAGER, true)).toBe('overview');
    expect(checkinProgressSourceOf([...SCANNER, 'checkers.manage'], true)).toBeNull();
  });
});

describe('eventEntryOf, landingOf', () => {
  it('isScannerOnly: tập quyền nằm trong bộ scanner', () => {
    expect(isScannerOnly(SCANNER)).toBe(true);
    expect(isScannerOnly([...SCANNER, 'orders.view'])).toBe(false);
    expect(isScannerOnly([])).toBe(false);
  });

  it('lối vào một Sự kiện: tab đầu tiên có quyền; chỉ Soát vé → Màn quét; chỉ Xử lý "Cần xử lý" → trang Cần xử lý', () => {
    expect(eventEntryOf(membership(MANAGER))).toEqual({ kind: 'event', organizationId: ORG, eventId: EVENT, tab: 'tong-quan' });
    expect(eventEntryOf(membership(['event.lifecycle']))).toMatchObject({ kind: 'event', tab: 'cai-dat' });
    expect(eventEntryOf(membership(SCANNER))).toEqual({ kind: 'scan', eventId: EVENT });
    expect(eventEntryOf(membership(['review_queue.handle']))).toEqual({
      kind: 'review-queue',
      organizationId: ORG,
      eventId: EVENT,
    });
  });

  it('Owner của một BTC → BTC đầu tiên, kể cả khi còn là thành viên Sự kiện ở BTC khác', () => {
    const owned = [{ organizationId: ORG_2, name: 'BTC của tôi', role: 'owner' as const }];
    expect(landingOf(list([membership(MANAGER)], owned))).toEqual({ kind: 'organization', organizationId: ORG_2 });
  });

  it('không là Owner: không Sự kiện → trống; một Sự kiện → vào thẳng (chỉ scanner → Màn quét); từ hai → danh sách', () => {
    expect(landingOf(list([]))).toEqual({ kind: 'empty' });
    expect(landingOf(list([membership(['orders.view'])]))).toEqual({
      kind: 'event',
      organizationId: ORG,
      eventId: EVENT,
      tab: 'tong-quan',
    });
    expect(landingOf(list([membership(SCANNER)]))).toEqual({ kind: 'scan', eventId: EVENT });
    expect(landingOf(list([membership(SCANNER), membership(SCANNER, { eventId: EVENT_2 })]))).toEqual({ kind: 'list' });
  });
});
