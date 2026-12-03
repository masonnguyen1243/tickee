import { Body, Controller, Get, Inject, Put } from '@nestjs/common';
import {
  Permission,
  SetContactPhoneRequest,
  type Organization,
} from '@tickee/contracts';
import { Access, RequirePermission, type AccessContext } from '../../platform/access/index.js';
import { parseRequest } from '../../platform/http/index.js';
import { OrganizerService } from './organizer.service.js';

/**
 * Endpoint BTC dưới `/v1/orgs`. Route dưới `/v1/orgs/:orgId` bắt buộc mang `@RequirePermission`. Không có đường tạo BTC:
 * BTC chỉ được tạo cùng tài khoản qua `POST /v1/identity/register` (`createOrganizationFor`).
 */
@Controller('orgs')
export class OrganizationsController {
  constructor(@Inject(OrganizerService) private readonly organizer: OrganizerService) {}

  @Get(':orgId')
  @RequirePermission(Permission.ORG_READ)
  get(@Access() ctx: AccessContext): Promise<Organization> {
    return this.organizer.getOrganization(ctx);
  }

  /** Đổi SĐT liên hệ của BTC (Owner). */
  @Put(':orgId/contact-phone')
  @RequirePermission(Permission.PAYOUT_ACCOUNT_MANAGE)
  setContactPhone(@Access() ctx: AccessContext, @Body() body: unknown): Promise<Organization> {
    return this.organizer.setContactPhone(ctx, parseRequest(SetContactPhoneRequest, body));
  }
}
