import { EventMemberStatus, type EventMember, type EventMembersOfEvent } from '@tickee/contracts';

import type { StatusTone } from '@/components/tickee/tone';

import {
  DELETED_ACCOUNT,
  EVENT_MEMBER_LEFT_BADGE,
  EVENT_MEMBER_STATUS_BADGE,
  permissionSummary,
} from './event-members-view';
import { eventTabPath } from './viewer';

/*
 * Bảng chỉ đọc "ai đang ở Sự kiện nào" của trang Thành viên cấp BTC (Story 10.5-c, chỉ Owner): câu chữ và hàm thuần. Nhãn
 * quyền, bộ quyền và badge trạng thái dùng lại của tab Thành viên của Sự kiện (`event-members-view`). Không có thao tác
 * nào ở đây: mời, sửa quyền, thu hồi, khôi phục ở tab Thành viên của từng Sự kiện.
 */

type Badge = { label: string; tone: StatusTone };

export const NO_EVENT_MEMBERS_IN_ORGANIZATION = 'Chưa có thành viên ở Sự kiện nào.';
export const NO_EVENT_MEMBERS_HINT = 'Mời người vào từng Sự kiện ở tab Thành viên của Sự kiện.';
export const EVENT_MEMBERS_BOARD_TITLE = 'Thành viên theo Sự kiện';
export const EVENT_MEMBERS_BOARD_DESCRIPTION =
  'Chỉ để xem. Mời, sửa quyền, thu hồi và khôi phục ở tab Thành viên của từng Sự kiện.';
export const MANAGE_EVENT_MEMBERS_LABEL = 'Quản lý thành viên';

/** Một người trong bảng: tên (không có thì email, số điện thoại), liên hệ, bộ quyền và trạng thái. */
export type BoardMemberView = {
  id: string;
  label: string;
  /** Email (không có thì số điện thoại) khi dòng chính là tên; `null` khi dòng chính đã là liên hệ. */
  contact: string | null;
  /** "Quản lý Sự kiện" cho bộ đủ quyền, còn lại nhãn từng mục. */
  permissions: string[];
  /** "Đang hoạt động" / "Đã thu hồi" / "Đã rời". */
  badge: Badge;
};

export function boardMemberView(member: EventMember): BoardMemberView {
  const active = member.status === EventMemberStatus.ACTIVE;
  return {
    id: member.id,
    label: member.name ?? member.email ?? member.phone ?? DELETED_ACCOUNT,
    contact: member.name !== null ? (member.email ?? member.phone) : null,
    permissions: permissionSummary(member.permissions),
    badge: !active && member.left ? EVENT_MEMBER_LEFT_BADGE : EVENT_MEMBER_STATUS_BADGE[member.status],
  };
}

/** Một Sự kiện trong bảng: tên, số người đang hoạt động, link sang tab Thành viên của Sự kiện, và từng người. */
export type BoardEventView = {
  eventId: string;
  name: string;
  /** "2 đang hoạt động · 3 người". */
  summary: string;
  /** `/btc/{orgId}/su-kien/{eventId}?tab=thanh-vien`. */
  href: string;
  members: BoardMemberView[];
};

export function boardEventView(organizationId: string, event: EventMembersOfEvent): BoardEventView {
  const active = event.members.filter((member) => member.status === EventMemberStatus.ACTIVE).length;
  return {
    eventId: event.eventId,
    name: event.eventName,
    summary: `${active} đang hoạt động · ${event.members.length} người`,
    href: eventTabPath(organizationId, event.eventId, 'thanh-vien'),
    members: event.members.map(boardMemberView),
  };
}
