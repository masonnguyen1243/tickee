import { Inject, Injectable } from '@nestjs/common';
import type {
  EventAccessResolver,
  EventAccessState,
  OrganizationEventPermissions,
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
 * lại, không cache: thu hồi, sửa quyền, hủy và hết quyền Soát vé có hiệu lực ngay ở request kế tiếp.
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
    // Một hàm quyền duy nhất (Story 11.1): dòng của người không phải Tài khoản Thành viên như không có.
    const access = effectivePermissions(
      row ? { organizationId: event.organizationId, ...row } : null,
      window,
      account,
      new Date(),
    );
    return {
      organizationId: event.organizationId,
      status: access.status,
      permissions: access.permissions,
      cancelled: event.status === 'cancelled',
      ended: event.ended,
      accessEndsAt:
        event.cancelledAt && event.cancelledAt < event.effectiveEndAt ? event.cancelledAt : event.effectiveEndAt,
    };
  }

  resolveOrganization(userId: string, organizationId: string): Promise<OrganizationEventPermissions> {
    return activePermissionsInOrganization(this.db.orm, { organizationId }, userId);
  }
}
