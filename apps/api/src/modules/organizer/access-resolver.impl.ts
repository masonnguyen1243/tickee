import { Inject, Injectable } from '@nestjs/common';
import type { AccessResolver } from '../../platform/access/index.js';
import { OrganizerService } from './organizer.service.js';

/** Cài đặt cổng `AccessResolver` của `platform/access` bằng bảng `members` (mỗi BTC đúng một dòng Owner). */
@Injectable()
export class MemberAccessResolver implements AccessResolver {
  constructor(@Inject(OrganizerService) private readonly organizer: OrganizerService) {}

  isOwner(userId: string, organizationId: string): Promise<boolean> {
    return this.organizer.isOwner(userId, organizationId);
  }
}
