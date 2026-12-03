import { Body, Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { RegisterRequest, type RegisterResponse } from '@tickee/contracts';
import type { Request, Response } from 'express';
import { AllowAnonymous, forwardSetCookies, IdentityService, RegisterRateLimiter } from '../modules/identity/index.js';
import { MerchantProvisioner } from '../modules/organizer/index.js';
import { DATABASE, type Database } from '../platform/db/index.js';
import { clientIp, parseRequest } from '../platform/http/index.js';
import { registerOrganizer } from './registration.flow.js';

/**
 * Đăng ký (spec 6.2): tạo tài khoản, BTC và merchant con trong một bước, nên ghép `identity` và `organizer` và nằm ở
 * flows (AD-25). Đường dẫn vẫn là `/v1/identity/register`. Không cần phiên; thành công thì set cookie session.
 */
@Controller('identity')
export class RegistrationController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(RegisterRateLimiter) private readonly limiter: RegisterRateLimiter,
    @Inject(MerchantProvisioner) private readonly merchants: MerchantProvisioner,
  ) {}

  @Post('register')
  @HttpCode(201)
  @AllowAnonymous()
  async register(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RegisterResponse> {
    const input = parseRequest(RegisterRequest, body);
    const { organizationId, headers } = await registerOrganizer(
      { db: this.db, identity: this.identity, limiter: this.limiter, merchants: this.merchants },
      input,
      clientIp(req),
      req.headers,
    );
    forwardSetCookies(headers, res);
    return { organizationId };
  }
}
