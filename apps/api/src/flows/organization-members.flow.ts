import type { EventMembersOfEvent, OrganizationEventMembers } from '@tickee/contracts';
import { eventMembersOfOrganization } from '../modules/event-access/index.js';
import { eventAccessWindowsOf, ticketEventsByIds } from '../modules/event/index.js';
import type { AccessContext } from '../platform/access/index.js';
import type { Database } from '../platform/db/index.js';
import { toEventMembers } from './event-members.flow.js';

/*
 * Bảng chỉ đọc "ai đang ở Sự kiện nào" của trang Thành viên cấp BTC (Story 10.5-c, FR-4, AD-26). Ở flows vì ghép
 * `event-access` (dòng thành viên), `event` (tên, trạng thái Sự kiện) và `identity` (tên, email, số điện thoại, hồ sơ Tài khoản Thành viên), mà
 * `organizer` (chủ của trang Thành viên cấp BTC) không được gọi `event-access`. Chỉ đọc: mời, sửa quyền, thu hồi, khôi
 * phục vẫn ở tab Thành viên của từng Sự kiện.
 */

/**
 * `GET /v1/orgs/:orgId/event-members` (`members.manage`, chỉ Owner): mọi Sự kiện của BTC `ctx` có ít nhất một thành viên,
 * Sự kiện tạo sau đứng trước; trong mỗi Sự kiện, mọi thành viên (kể cả đã bị thu hồi và đã tự rời) theo lúc vào tăng
 * dần, cùng hình dạng với tab Thành viên của Sự kiện (`toEventMember`). Mọi dòng lọc theo BTC của `ctx`: Sự kiện và
 * thành viên của BTC khác không bao giờ có; dòng trỏ tới Sự kiện không còn hoặc không thuộc BTC bị bỏ.
 */
export async function listOrganizationEventMembers(db: Database, ctx: AccessContext): Promise<OrganizationEventMembers> {
  const rows = await eventMembersOfOrganization(db.orm, ctx);
  const eventIds = rows.map((row) => row.eventId);
  const [events, { windows }] = await Promise.all([
    ticketEventsByIds(db.orm, eventIds),
    // Story 11.4: cửa sổ quyền (cùng đồng hồ DB) cho `accessEndsAt`, `expired` của từng dòng.
    eventAccessWindowsOf(db.orm, eventIds),
  ]);
  // Story 11.3: kèm hồ sơ Tài khoản Thành viên; dòng của tài khoản đã xóa bị bỏ.
  const members = await toEventMembers(db.orm, ctx, rows, (row) => windows.get(row.eventId));
  const memberOf = new Map(members.map((member) => [member.id, member]));
  // `rows` đã theo Sự kiện (mới nhất trước) rồi lúc vào: gom giữ nguyên thứ tự.
  const byEvent = new Map<string, EventMembersOfEvent>();
  for (const row of rows) {
    const member = memberOf.get(row.id);
    if (!member) continue;
    const event = events.get(row.eventId);
    if (!event || event.organizationId !== ctx.organizationId) continue;
    let group = byEvent.get(event.id);
    if (!group) {
      group = { eventId: event.id, eventName: event.name, status: event.status, ended: event.ended, members: [] };
      byEvent.set(event.id, group);
    }
    group.members.push(member);
  }
  return { events: [...byEvent.values()] };
}
