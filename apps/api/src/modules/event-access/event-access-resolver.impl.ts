import { Inject, Injectable } from '@nestjs/common';
import type {
  EventAccessResolver,
  EventAccessState,
  OrganizationEventPermissions,
} from '../../platform/access/index.js';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { checkinEventById } from '../event/index.js';
import { activePermissionsInOrganization, memberStatusOf } from './event-members.js';

/**
 * Cài đặt cổng `EventAccessResolver` của `platform/access` (AD-26) bằng bảng `event_members`: BTC sở hữu Sự kiện,
 * `cancelled` (Story 7.1) và `ended` (luật "đã kết thúc" của cổng check-in, Story 5.6) đọc qua `event`. Mỗi request đọc
 * lại, không cache: thu hồi, sửa quyền, hủy và hết quyền Soát vé có hiệu lực ngay ở request kế tiếp.
 */
@Injectable()
export class EventMemberAccessResolver implements EventAccessResolver {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async resolveEvent(userId: string, eventId: string): Promise<EventAccessState | null> {
    const event = await checkinEventById(this.db.orm, eventId);
    if (!event) return null;
    const member = await memberStatusOf(this.db.orm, event, event.id, userId);
    return {
      organizationId: event.organizationId,
      status: member?.status ?? null,
      permissions: member?.permissions ?? [],
      cancelled: event.status === 'cancelled',
      ended: event.ended,
    };
  }

  resolveOrganization(userId: string, organizationId: string): Promise<OrganizationEventPermissions> {
    return activePermissionsInOrganization(this.db.orm, { organizationId }, userId);
  }
}
