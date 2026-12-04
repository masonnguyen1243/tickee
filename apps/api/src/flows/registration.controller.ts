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
 * `RegisterInvitedRequest` là `z.union` nên khi cả hai nhánh cùng lỗi (vd. thiếu `consent`) Zod chỉ trả `invalid_union`
 * không có path. Chọn nhánh theo khóa token có mặt (đúng một trong hai) rồi mới parse, để `details.issues` chỉ ra từng ô;
 * không có hoặc có cả hai khóa thì parse bằng cả union (lỗi chung). Hợp đồng không đổi.
 */
function registerInvitedSchemaFor(body: unknown): typeof RegisterInvitedRequest | (typeof RegisterInvitedRequest.options)[number] {
  if (typeof body !== 'object' || body === null) return RegisterInvitedRequest;
  const [admin, checker] = RegisterInvitedRequest.options;
  const hasAdmin = 'invitationToken' in body;
  const hasChecker = 'checkerInviteToken' in body;
  if (hasAdmin && !hasChecker) return admin;
  if (hasChecker && !hasAdmin) return checker;
  return RegisterInvitedRequest;
}

/**
 * Đăng ký (spec 6.2, 6.4): tạo tài khoản + BTC + merchant con trong một bước, hoặc tài khoản của người được mời, nên ghép
 * `identity` và `organizer` và nằm ở flows (AD-25). Chỉ dùng hai cổng đăng ký (`IdentityRegistrationPort`,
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
    const input = parseRequest(registerInvitedSchemaFor(body), body);
    res.setHeader('cache-control', 'no-store');
    const { response, headers } = await registerInvited(this.deps, input, clientIp(req), req.headers);
    forwardSetCookies(headers, res);
    return response;
  }
}
