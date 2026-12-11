import { Body, Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { RegisterRequest, type RegisterResponse } from '@tickee/contracts';
import type { Request, Response } from 'express';
import { AllowAnonymous, forwardSetCookies, IdentityRegistrationPort } from '../modules/identity/index.js';
import { OrganizerRegistrationPort } from '../modules/organizer/index.js';
import { DATABASE, type Database } from '../platform/db/index.js';
import { clientIp, parseRequest } from '../platform/http/index.js';
import { registerOrganizer, type RegistrationDeps } from './registration.flow.js';

/**
 * Đăng ký (spec 6.2): tạo tài khoản + BTC + merchant con trong một bước, nên ghép `identity` và `organizer` và nằm ở flows
 * (AD-25). Chỉ dùng hai cổng đăng ký (`IdentityRegistrationPort`, `OrganizerRegistrationPort`), không tiêm service của
 * mô-đun. Đường dẫn vẫn là `/v1/identity/*`. Không cần phiên; thành công thì set cookie session. Đăng ký theo lời mời
 * đã gỡ ở Story 11.5.
 */
@Controller('identity')
export class RegistrationController {
  private readonly deps: RegistrationDeps;

  constructor(
    @Inject(DATABASE) db: Database,
    @Inject(IdentityRegistrationPort) identity: IdentityRegistrationPort,
    @Inject(OrganizerRegistrationPort) organizer: OrganizerRegistrationPort,
  ) {
    this.deps = { db, identity, organizer };
  }

  @Post('register')
  @HttpCode(201)
  @AllowAnonymous()
  async register(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RegisterResponse> {
    const input = parseRequest(RegisterRequest, body);
    const { organizationId, headers } = await registerOrganizer(this.deps, input, clientIp(req), req.headers);
    forwardSetCookies(headers, res);
    return { organizationId };
  }
}
