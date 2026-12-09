import { Body, Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import {
  RegisterInvitedRequest,
  RegisterRequest,
  type RegisterInvitedResponse,
  type RegisterResponse,
} from '@tickee/contracts';
import type { Request, Response } from 'express';
import { AllowAnonymous, forwardSetCookies, IdentityRegistrationPort } from '../modules/identity/index.js';
import { OrganizerRegistrationPort } from '../modules/organizer/index.js';
import { DATABASE, type Database } from '../platform/db/index.js';
import { clientIp, parseRequest } from '../platform/http/index.js';
import { registerInvited, registerOrganizer, type RegistrationDeps } from './registration.flow.js';

/**
 * Đăng ký (spec 6.2, 6.4): tạo tài khoản + BTC + merchant con trong một bước, hoặc tài khoản của người mở link soát vé, nên
 * ghép `identity`, `organizer` và `event-access` và nằm ở flows (AD-25). Chỉ dùng hai cổng đăng ký (`IdentityRegistrationPort`,
 * `OrganizerRegistrationPort`), không tiêm service của mô-đun. Đường dẫn vẫn là `/v1/identity/*`. Không cần phiên; thành
 * công thì set cookie session. Hai endpoint dùng chung giới hạn IP của đăng ký.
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

  @Post('register-invited')
  @HttpCode(201)
  @AllowAnonymous()
  async registerInvited(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RegisterInvitedResponse> {
    const input = parseRequest(RegisterInvitedRequest, body);
    res.setHeader('cache-control', 'no-store');
    const { response, headers } = await registerInvited(this.deps, input, clientIp(req), req.headers);
    forwardSetCookies(headers, res);
    return response;
  }
}
