import {
  EVENT_PERMISSION_PRESETS,
  isEventPermission,
  Permission,
  Role,
  roleHasPermission,
  type EventMembership,
  type EventPermission,
} from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import {
  activeSection,
  ANY_ASSIGNED_EVENT,
  canAccess,
  isOwnerOnly,
  NAV_SECTIONS,
  navAccessibleName,
  navBadgeLabel,
  navSection,
  organizationInitial,
  visibleSections,
} from '@/lib/organizer/nav';
import type { OrganizationAccess } from '@/lib/organizer/viewer';

const ORG = '019a3b2c-5678-7abc-8def-0123456789ab';
const EVENT = '019a3b2c-5678-7abc-8def-0000000000a1';
const OWNER: OrganizationAccess = { id: ORG, name: 'CLB', viewer: 'owner', events: [] };

const assigned = (permissions: readonly EventPermission[], eventId = EVENT): EventMembership => ({
  eventId,
  eventName: 'Đêm nhạc',
  status: 'published',
  ended: false,
  startsAt: '2026-12-20T12:00:00.000Z',
  organizationId: ORG,
  organizationName: 'CLB',
  accessEndsAt: null,
  graceEndsAt: null,
  permissions: [...permissions],
});
/** Thành viên Sự kiện của BTC với tập quyền ở từng Sự kiện được giao. */
const member = (...sets: (readonly EventPermission[])[]): OrganizationAccess => ({
  id: ORG,
  name: 'CLB',
  viewer: 'member',
  events: sets.map((permissions, n) => assigned(permissions, `019a3b2c-5678-7abc-8def-0000000000a${n + 1}`)),
});

const labels = (access: OrganizationAccess | 'owner', placement: 'sidebar' | 'tab' | 'sheet') =>
  visibleSections(access === 'owner' ? OWNER : access, placement).map((s) => s.label);

describe('điều hướng cấp BTC (UX-DR34)', () => {
  it('sidebar: Owner đủ 6 mục theo thứ tự UX (Cài đặt BTC đang ẩn từ 14/12/2026)', () => {
    expect(labels('owner', 'sidebar')).toEqual([
      'Tổng quan',
      'Sự kiện',
      'Đơn hàng',
      'Cần xử lý',
      'Thành viên',
      'Tài khoản nhận tiền',
    ]);
  });

  it('tab bar: Sự kiện · Cần xử lý · Quét vé; Sheet "Thêm": các mục còn lại', () => {
    expect(labels('owner', 'tab')).toEqual(['Sự kiện', 'Cần xử lý', 'Quét vé']);
    expect(labels('owner', 'sheet')).toEqual([
      'Tổng quan',
      'Đơn hàng',
      'Thành viên',
      'Tài khoản nhận tiền',
    ]);
  });

  it('mục chỉ dành cho Owner suy ra từ nhóm quyền của contracts (quyền cấp BTC), không viết tay', () => {
    const ownerOnly = NAV_SECTIONS.filter(isOwnerOnly).map((s) => s.key);
    expect(ownerOnly).toEqual(['dashboard', 'orders', 'members', 'payout-account', 'settings']);
    for (const section of NAV_SECTIONS) {
      // Owner có mọi quyền: không mục nào bị ẩn với Owner.
      expect(canAccess(OWNER, section.permission), section.key).toBe(true);
      if (section.permission === ANY_ASSIGNED_EVENT) {
        expect(section.key).toBe('events');
        expect(isOwnerOnly(section)).toBe(false);
        continue;
      }
      expect(isOwnerOnly(section)).toBe(!isEventPermission(section.permission));
      expect(roleHasPermission(Role.OWNER, section.permission)).toBe(true);
    }
    expect(navSection('dashboard').permission).toBe(Permission.ORG_REPORTS_VIEW);
    expect(navSection('orders').permission).toBe(Permission.ORG_REPORTS_VIEW);
    expect(navSection('members').permission).toBe(Permission.MEMBERS_MANAGE);
    expect(navSection('payout-account').permission).toBe(Permission.PAYOUT_ACCOUNT_MANAGE);
  });

  it('Story 10.4: Thành viên Sự kiện chỉ thấy "Sự kiện"; thêm "Cần xử lý" khi có quyền xử lý ở ít nhất một Sự kiện, "Quét vé" khi có Soát vé; không mục cấp BTC nào', () => {
    const viewer = member(['orders.view']);
    expect(labels(viewer, 'sidebar')).toEqual(['Sự kiện']);
    expect(labels(viewer, 'tab')).toEqual(['Sự kiện']);
    expect(labels(viewer, 'sheet')).toEqual([]);

    const handler = member(['orders.view'], ['orders.view', 'review_queue.handle']);
    expect(labels(handler, 'sidebar')).toEqual(['Sự kiện', 'Cần xử lý']);
    expect(labels(handler, 'tab')).toEqual(['Sự kiện', 'Cần xử lý']);

    const scanner = member(EVENT_PERMISSION_PRESETS.scanner);
    expect(labels(scanner, 'sidebar')).toEqual(['Sự kiện']);
    expect(labels(scanner, 'tab')).toEqual(['Sự kiện', 'Quét vé']);

    const manager = member(EVENT_PERMISSION_PRESETS.manager);
    expect(labels(manager, 'sidebar')).toEqual(['Sự kiện', 'Cần xử lý']);
    expect(labels(manager, 'tab')).toEqual(['Sự kiện', 'Cần xử lý', 'Quét vé']);
    expect(labels(manager, 'sheet')).toEqual([]);
    for (const section of NAV_SECTIONS.filter(isOwnerOnly)) {
      expect(canAccess(manager, section.permission), section.key).toBe(false);
    }
    expect(canAccess(manager, Permission.EVENTS_CREATE)).toBe(false);
  });

  it.each([
    [`/btc/${ORG}`, 'events'],
    [`/btc/${ORG}/`, 'events'],
    [`/btc/${ORG}/su-kien/tao`, 'events'],
    [`/btc/${ORG}/can-xu-ly`, 'review-queue'],
    [`/btc/${ORG}/tong-quan`, 'dashboard'],
    [`/btc/${ORG}/don-hang`, 'orders'],
    [`/btc/${ORG}/thanh-vien`, 'members'],
    [`/btc/${ORG}/tai-khoan-nhan-tien`, 'payout-account'],
    [`/btc/${ORG}/cai-dat`, 'settings'],
    [`/btc/${ORG}/quet-ve`, 'scan'],
    [`/btc/${ORG}/don-hang/chi-tiet`, 'orders'],
    [`/btc/${ORG}/khong-co`, null],
    [`/btc/${ORG}/token`, null],
    [`/btc/${ORG}/don-hangs`, null],
    [`/btc/${ORG}x`, null],
    ['/btc', null],
  ])('mục đang chọn của %s là %s', (pathname, expected) => {
    expect(activeSection(ORG, pathname)).toBe(expected);
  });

  it('badge "Cần xử lý" (Story 4.3): ẩn khi 0 hoặc chưa tải, số khi 1–99, "99+" khi trên 99', () => {
    expect(navBadgeLabel(undefined)).toBeNull();
    expect(navBadgeLabel(0)).toBeNull();
    expect(navBadgeLabel(1)).toBe('1');
    expect(navBadgeLabel(99)).toBe('99');
    expect(navBadgeLabel(100)).toBe('99+');
    expect(navBadgeLabel(120)).toBe('99+');
  });

  it('tên truy cập của mục có badge kèm số mục thật ("Cần xử lý, 3 mục"); không badge → chỉ tên mục', () => {
    expect(navAccessibleName('Cần xử lý', 3)).toBe('Cần xử lý, 3 mục');
    expect(navAccessibleName('Cần xử lý', 120)).toBe('Cần xử lý, 120 mục');
    expect(navAccessibleName('Cần xử lý', 0)).toBe('Cần xử lý');
    expect(navAccessibleName('Cần xử lý', undefined)).toBe('Cần xử lý');
    expect(navSection('review-queue').permission).toBe(Permission.REVIEW_QUEUE_HANDLE);
  });

  it('avatar lấy chữ cái đầu, giữ dấu tiếng Việt', () => {
    expect(organizationInitial('  clb Cờ Vua')).toBe('C');
    expect(organizationInitial('đội bóng')).toBe('Đ');
    expect(organizationInitial('ấm áp')).toBe('Ấ');
    expect(organizationInitial('   ')).toBe('?');
  });
});
