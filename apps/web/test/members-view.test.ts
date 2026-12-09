import { EVENT_PERMISSION_PRESETS, type EventMember, type EventMembersOfEvent } from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import {
  boardEventView,
  boardMemberView,
  EVENT_MEMBERS_BOARD_DESCRIPTION,
  NO_EVENT_MEMBERS_IN_ORGANIZATION,
} from '@/lib/organizer/members-view';

/* Story 10.5-c: bảng chỉ đọc "ai đang ở Sự kiện nào" của trang Thành viên cấp BTC. */

const ORG = '019a3b2c-0000-7abc-8def-0000000000a1';
const EVENT = '019a3b2c-0000-7abc-8def-0000000000e1';

const member = (overrides: Partial<EventMember> = {}): EventMember => ({
  id: '019a3b2c-0000-7abc-8def-000000000001',
  name: 'Trần Thị Bình',
  email: 'binh@vidu.vn',
  phone: '0912345678',
  permissions: [...EVENT_PERMISSION_PRESETS.manager],
  invitedVia: 'email',
  joinedAt: '2026-12-01T10:00:00+07:00',
  status: 'active',
  left: false,
  ...overrides,
});

describe('boardMemberView', () => {
  it('tên, liên hệ (email, không có thì số điện thoại), bộ quyền, trạng thái', () => {
    expect(boardMemberView(member())).toEqual({
      id: '019a3b2c-0000-7abc-8def-000000000001',
      label: 'Trần Thị Bình',
      contact: 'binh@vidu.vn',
      permissions: ['Quản lý Sự kiện'],
      badge: { label: 'Đang hoạt động', tone: 'success' },
    });
    // Không có email: liên hệ là số điện thoại; bộ scanner là "Soát vé".
    expect(
      boardMemberView(member({ email: null, permissions: [...EVENT_PERMISSION_PRESETS.scanner], invitedVia: 'link' })),
    ).toMatchObject({ label: 'Trần Thị Bình', contact: '0912345678', permissions: ['Soát vé'] });
    // Không có tên: dòng chính là liên hệ, không lặp lại.
    expect(boardMemberView(member({ name: null }))).toMatchObject({ label: 'binh@vidu.vn', contact: null });
    expect(boardMemberView(member({ name: null, email: null }))).toMatchObject({ label: '0912345678', contact: null });
    expect(boardMemberView(member({ name: null, email: null, phone: null })).label).toBe('Tài khoản đã xóa');
    // Tập quyền tùy chọn: nhãn từng mục.
    expect(boardMemberView(member({ permissions: ['orders.view', 'review_queue.handle'] })).permissions).toEqual([
      'Xem Đơn',
      'Xử lý "Cần xử lý"',
    ]);
  });

  it('ba trạng thái: Đang hoạt động, Đã thu hồi, Đã rời', () => {
    expect(boardMemberView(member()).badge.label).toBe('Đang hoạt động');
    expect(boardMemberView(member({ status: 'revoked' })).badge).toEqual({ label: 'Đã thu hồi', tone: 'neutral' });
    expect(boardMemberView(member({ status: 'revoked', left: true })).badge).toEqual({ label: 'Đã rời', tone: 'neutral' });
  });
});

describe('boardEventView', () => {
  it('tên Sự kiện, số người, link sang tab Thành viên của Sự kiện, từng người theo thứ tự api trả', () => {
    const event: EventMembersOfEvent = {
      eventId: EVENT,
      eventName: 'Đêm nhạc Mùa Thu',
      status: 'published',
      ended: false,
      members: [
        member(),
        member({ id: '019a3b2c-0000-7abc-8def-000000000002', name: 'An', status: 'revoked' }),
        member({ id: '019a3b2c-0000-7abc-8def-000000000003', name: 'Chi', status: 'revoked', left: true }),
      ],
    };
    const view = boardEventView(ORG, event);
    expect(view).toMatchObject({
      eventId: EVENT,
      name: 'Đêm nhạc Mùa Thu',
      summary: '1 đang hoạt động · 3 người',
      href: `/btc/${ORG}/su-kien/${EVENT}?tab=thanh-vien`,
    });
    expect(view.members.map((row) => [row.label, row.badge.label])).toEqual([
      ['Trần Thị Bình', 'Đang hoạt động'],
      ['An', 'Đã thu hồi'],
      ['Chi', 'Đã rời'],
    ]);
  });

  it('câu trống và câu mô tả của bảng', () => {
    expect(NO_EVENT_MEMBERS_IN_ORGANIZATION).toBe('Chưa có thành viên ở Sự kiện nào.');
    expect(EVENT_MEMBERS_BOARD_DESCRIPTION).toContain('Chỉ để xem');
  });
});
