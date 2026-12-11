import { EVENT_PERMISSION_PRESETS, type EventMembership, type EventPermission, type MembershipList } from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import {
  accessSignature,
  assignedEventPath,
  eventIdOfPath,
  eventViewerOf,
  eventViewFor,
  hasDashboardAccess,
  hasEventPermissionSomewhere,
  landingPath,
  landsOnAssignedEvents,
  organizationAccessOf,
  viewerLabel,
} from '@/lib/organizer/viewer';

/*
 * Story 10.4: quyền của người xem dashboard suy từ `GET /v1/me/memberships` (hàm thuần của `lib/organizer/viewer`). Bảng
 * quyền của tab và khối, `eventViewOf` và `landingOf` kiểm ở `packages/contracts/test/event-access-view.test.ts`.
 */

const ORG = '019a3b2c-5678-7abc-8def-000000000001';
const OTHER_ORG = '019a3b2c-5678-7abc-8def-000000000002';
const EVENT_A = '019a3b2c-5678-7abc-8def-0000000000a1';
const EVENT_B = '019a3b2c-5678-7abc-8def-0000000000a2';
const SCANNER = EVENT_PERMISSION_PRESETS.scanner;
const MANAGER = EVENT_PERMISSION_PRESETS.manager;

const assigned = (
  eventId: string,
  permissions: readonly EventPermission[],
  organizationId = ORG,
): EventMembership => ({
  eventId,
  eventName: `Sự kiện ${eventId.slice(-2)}`,
  status: 'published',
  ended: false,
  startsAt: '2026-12-20T12:00:00.000Z',
  organizationId,
  organizationName: organizationId === ORG ? 'CLB Cờ Vua' : 'Giải Chạy Bộ',
  accessEndsAt: null,
  graceEndsAt: null,
  permissions: [...permissions],
});

const list = (events: EventMembership[], owned: string[] = []): MembershipList => ({
  organizations: owned.map((organizationId) => ({ organizationId, name: 'BTC của tôi', role: 'owner' })),
  events,
});

describe('organizationAccessOf', () => {
  it('Owner của BTC → owner, không cần Sự kiện nào; id trên URL viết HOA vẫn khớp', () => {
    const access = organizationAccessOf(list([assigned(EVENT_A, MANAGER, OTHER_ORG)], [ORG]), ORG.toUpperCase());
    expect(access).toEqual({ id: ORG, name: 'BTC của tôi', viewer: 'owner', events: [] });
  });

  it('có Sự kiện được giao ở BTC → member, tên BTC từ memberships, chỉ Sự kiện của BTC đó', () => {
    const memberships = list([assigned(EVENT_A, ['orders.view']), assigned(EVENT_B, SCANNER, OTHER_ORG)]);
    const access = organizationAccessOf(memberships, ORG);
    expect(access).toMatchObject({ id: ORG, name: 'CLB Cờ Vua', viewer: 'member' });
    expect(access?.events.map((event) => event.eventId)).toEqual([EVENT_A]);
  });

  it('BTC lạ → null', () => {
    expect(organizationAccessOf(list([assigned(EVENT_A, MANAGER)]), OTHER_ORG)).toBeNull();
    expect(organizationAccessOf(list([]), ORG)).toBeNull();
  });
});

describe('quyền theo Sự kiện', () => {
  const access = organizationAccessOf(
    list([assigned(EVENT_A, ['orders.view']), assigned(EVENT_B, [...SCANNER, 'review_queue.handle'])]),
    ORG,
  )!;
  const owner = organizationAccessOf(list([], [ORG]), ORG)!;

  it('eventViewerOf: Owner là owner ở mọi Sự kiện; thành viên có tập quyền của đúng Sự kiện; Sự kiện không được giao → null', () => {
    expect(eventViewerOf(owner, EVENT_A)).toBe('owner');
    expect(eventViewerOf(access, EVENT_A.toUpperCase())).toEqual(['orders.view']);
    expect(eventViewerOf(access, '019a3b2c-5678-7abc-8def-0000000000ff')).toBeNull();
    expect(eventViewFor(access, '019a3b2c-5678-7abc-8def-0000000000ff')).toBeNull();
    expect(eventViewFor(access, EVENT_A)?.tabs).toEqual(['tong-quan', 'don', 'check-in']);
  });

  it('quyền ở ít nhất một Sự kiện của BTC (điều hướng cấp BTC); người chỉ Soát vé không gọi được route đọc chung', () => {
    expect(hasEventPermissionSomewhere(access, 'review_queue.handle')).toBe(true);
    expect(hasEventPermissionSomewhere(access, 'event.edit')).toBe(false);
    expect(hasEventPermissionSomewhere(owner, 'event.edit')).toBe(true);
    expect(hasDashboardAccess(access)).toBe(true);
    expect(hasDashboardAccess(owner)).toBe(true);
    expect(hasDashboardAccess(organizationAccessOf(list([assigned(EVENT_A, SCANNER)]), ORG)!)).toBe(false);
  });

  it('accessSignature đổi khi tập quyền đổi, không đổi theo thứ tự quyền', () => {
    const before = organizationAccessOf(list([assigned(EVENT_A, ['orders.view', 'event.edit'])]), ORG);
    const reordered = organizationAccessOf(list([assigned(EVENT_A, ['event.edit', 'orders.view'])]), ORG);
    const after = organizationAccessOf(list([assigned(EVENT_A, ['orders.view'])]), ORG);
    expect(accessSignature(before)).toBe(accessSignature(reordered));
    expect(accessSignature(before)).not.toBe(accessSignature(after));
    expect(accessSignature(null)).toBe('none');
    expect(accessSignature(owner)).not.toBe(accessSignature(before));
  });
});

describe('đường dẫn', () => {
  it('lối vào Sự kiện được giao: tab đầu tiên có quyền, Màn quét khi chỉ Soát vé, trang Cần xử lý khi chỉ có quyền xử lý', () => {
    expect(assignedEventPath(assigned(EVENT_A, MANAGER))).toBe(`/btc/${ORG}/su-kien/${EVENT_A}?tab=tong-quan`);
    expect(assignedEventPath(assigned(EVENT_A, ['event.lifecycle']))).toBe(`/btc/${ORG}/su-kien/${EVENT_A}?tab=cai-dat`);
    expect(assignedEventPath(assigned(EVENT_A, SCANNER))).toBe(`/events/${EVENT_A}`);
    expect(assignedEventPath(assigned(EVENT_A, ['review_queue.handle']))).toBe(`/btc/${ORG}/can-xu-ly?suKien=${EVENT_A}`);
  });

  it('trang đích: BTC đầu tiên, Sự kiện duy nhất, hoặc ở lại /btc (danh sách, trống)', () => {
    expect(landingPath({ kind: 'organization', organizationId: ORG })).toBe(`/btc/${ORG}`);
    expect(landingPath({ kind: 'scan', eventId: EVENT_A })).toBe(`/events/${EVENT_A}`);
    expect(landingPath({ kind: 'event', organizationId: ORG, eventId: EVENT_A, tab: 'don' })).toBe(
      `/btc/${ORG}/su-kien/${EVENT_A}?tab=don`,
    );
    expect(landingPath({ kind: 'list' })).toBeNull();
    expect(landingPath({ kind: 'empty' })).toBeNull();
  });

  it('sau đăng nhập không returnTo: chỉ người không là Owner mà có Sự kiện được giao tới /btc', () => {
    expect(landsOnAssignedEvents(list([assigned(EVENT_A, SCANNER)]))).toBe(true);
    expect(landsOnAssignedEvents(list([assigned(EVENT_A, SCANNER)], [OTHER_ORG]))).toBe(false);
    expect(landsOnAssignedEvents(list([]))).toBe(false);
  });

  it('eventIdOfPath: id Sự kiện của trang đang mở; trang tạo và trang cấp BTC → null', () => {
    expect(eventIdOfPath(ORG, `/btc/${ORG}/su-kien/${EVENT_A}`)).toBe(EVENT_A);
    expect(eventIdOfPath(ORG, `/btc/${ORG}/su-kien/${EVENT_A}/thiet-lap`)).toBe(EVENT_A);
    expect(eventIdOfPath(ORG.toUpperCase(), `/btc/${ORG}/su-kien/${EVENT_A}`)).toBe(EVENT_A);
    expect(eventIdOfPath(ORG, `/btc/${ORG}/su-kien/tao`)).toBeNull();
    expect(eventIdOfPath(ORG, `/btc/${ORG}/can-xu-ly`)).toBeNull();
    expect(eventIdOfPath(ORG, `/btc/${OTHER_ORG}/su-kien/${EVENT_A}`)).toBeNull();
  });

  it('nhãn người xem ở BTC switcher', () => {
    expect(viewerLabel('owner')).toBe('Owner');
    expect(viewerLabel('member')).toBe('Thành viên Sự kiện');
  });
});
