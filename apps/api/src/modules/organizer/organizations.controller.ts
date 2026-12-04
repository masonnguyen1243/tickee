import { Body, Controller, Get, Headers, Inject, Put, Req } from '@nestjs/common';
import {
  Permission,
  REAUTH_HEADER,
  SetContactPhoneRequest,
  type Organization,
} from '@tickee/contracts';
import { Access, RequirePermission, type AccessContext } from '../../platform/access/index.js';
import { parseRequest } from '../../platform/http/index.js';
import { reauthProof, type SessionRequest } from '../identity/index.js';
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

  /**
   * Đổi SĐT liên hệ của BTC (Owner). Khi việc này đổi cả số ĐĂNG NHẬP của Owner (Owner chỉ có một BTC, số đổi thật) thì cần
   * lần xác nhận lại trong header `REAUTH_HEADER` (thiếu → `REAUTH_REQUIRED`, như các route tài khoản nhận tiền).
   */
  @Put(':orgId/contact-phone')
  @RequirePermission(Permission.PAYOUT_ACCOUNT_MANAGE)
  setContactPhone(
    @Access() ctx: AccessContext,
    @Body() body: unknown,
    @Headers(REAUTH_HEADER) reauthToken: string | undefined,
    @Req() req: SessionRequest,
  ): Promise<Organization> {
    return this.organizer.setContactPhone(
      ctx,
      parseRequest(SetContactPhoneRequest, body),
      reauthProof(req, reauthToken),
    );
  }
}
