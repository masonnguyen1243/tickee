import { Inject, Injectable } from '@nestjs/common';
import { CHECKIN_EVENT_PERMISSIONS, eventAccessWindow } from '@tickee/contracts';
import type {
  EventAccessResolver,
  EventAccessState,
  OrganizationEventAccess,
} from '../../platform/access/index.js';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { checkinEventById } from '../event/index.js';
import { memberAccountStatesOf } from '../identity/index.js';
import { effectivePermissions } from './effective-permissions.js';
import { activePermissionsInOrganization, memberRowOf } from './event-members.js';

/**
 * Cài đặt cổng `EventAccessResolver` của `platform/access` (AD-26) bằng bảng `event_members` qua `effectivePermissions`
 * (Story 11.1, AD-30): BTC sở hữu Sự kiện,
 * `cancelled` (Story 7.1) và `ended` (luật "đã kết thúc" của cổng check-in, Story 5.6) đọc qua `event`. Mỗi request đọc
 * lại, không cache: thu hồi, sửa quyền, hủy, sửa giờ kết thúc và hết quyền theo thời gian (Story 11.4: Soát vé ở
 * `accessEndsAt`, quyền khác sau ân hạn) có hiệu lực ngay ở request kế tiếp.
 */
@Injectable()
export class EventMemberAccessResolver implements EventAccessResolver {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async resolveEvent(userId: string, eventId: string): Promise<EventAccessState | null> {
    const event = await checkinEventById(this.db.orm, eventId);
    if (!event) return null;
    const row = await memberRowOf(this.db.orm, event, event.id, userId);
    const account = row ? (await memberAccountStatesOf(this.db.orm, [userId])).get(userId) : undefined;
    const window = { effectiveEndAt: event.effectiveEndAt, cancelledAt: event.cancelledAt };
    // Một hàm quyền duy nhất (Story 11.1): dòng của người không phải Tài khoản Thành viên như không có. Cửa sổ thật và
    // đồng hồ DB của cùng lần đọc Sự kiện (Story 11.4).
    const access = effectivePermissions(
      row ? { organizationId: event.organizationId, ...row } : null,
      window,
      account,
      event.now,
    );
    // Soát vé hết theo luật `ended` của cổng check-in (kể cả "Kết thúc" sớm ghi bằng đồng hồ ứng dụng) hay khi đã hủy:
    // context và nhánh `checkin.*` của guard thấy cùng một trạng thái.
    const checkinClosed = event.ended || event.status === 'cancelled';
    const closed = checkinClosed ? access.permissions.filter((p) => CHECKIN_EVENT_PERMISSIONS.includes(p)) : [];
    return {
      organizationId: event.organizationId,
      status: access.status,
      permissions: access.permissions.filter((p) => !closed.includes(p)),
      expired: [...access.expired, ...closed],
      cancelled: event.status === 'cancelled',
      ended: event.ended,
      accessEndsAt: eventAccessWindow(window).accessEndsAt,
    };
  }

  resolveOrganization(userId: string, organizationId: string): Promise<OrganizationEventAccess> {
    return activePermissionsInOrganization(this.db.orm, { organizationId }, userId);
  }
}
