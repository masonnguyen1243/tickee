import type { MembershipList } from '@tickee/contracts';
import { activeMembershipsOfUser } from '../modules/event-access/index.js';
import { ticketEventsByIds } from '../modules/event/index.js';
import { organizationNamesOf, ownedOrganizationsOf } from '../modules/organizer/index.js';
import type { Database } from '../platform/db/index.js';

/*
 * `GET /v1/me/memberships` (Story 10.1, AD-26). Ở flows vì ghép `organizer` (BTC mình là Owner, tên BTC), `event-access`
 * (Sự kiện mình là thành viên `active`, tập quyền) và `event` (tên, trạng thái, giờ bắt đầu của Sự kiện), mà `organizer` không được gọi hai mô-đun kia.
 * Chỉ đọc dữ liệu của chính người gọi.
 */

/**
 * BTC mà `userId` là Owner và từng Sự kiện `userId` là Thành viên Sự kiện `active`, kèm BTC sở hữu, tập quyền và trạng
 * thái Sự kiện (`status`, `ended` theo đồng hồ DB, `startsAt`; Story 10.4: trang đích của người được mời); cả hai theo
 * thời điểm tham gia tăng dần. Dòng `revoked` không có. Sự kiện hay BTC không còn → bỏ dòng đó.
 */
export async function listMemberships(db: Database, userId: string): Promise<MembershipList> {
  const organizations = await ownedOrganizationsOf(db.orm, userId);
  const rows = await activeMembershipsOfUser(db.orm, userId);
  const events = await ticketEventsByIds(
    db.orm,
    rows.map((row) => row.eventId),
  );
  const organizationNames = await organizationNamesOf(
    db.orm,
    rows.map((row) => row.organizationId),
  );
  return {
    organizations,
    events: rows.flatMap((row) => {
      const event = events.get(row.eventId);
      const organizationName = organizationNames.get(row.organizationId);
      if (!event || event.organizationId !== row.organizationId || organizationName === undefined) return [];
      return [
        {
          eventId: row.eventId,
          eventName: event.name,
          status: event.status,
          ended: event.ended,
          startsAt: event.startsAt.toISOString(),
          organizationId: row.organizationId,
          organizationName,
          permissions: row.permissions,
        },
      ];
    }),
  };
}
