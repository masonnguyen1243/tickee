import { Body, Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { ReauthRequest, type ReauthEmailCodeResponse, type ReauthGrant } from '@tickee/contracts';
import type { Response } from 'express';
import { clientIp, parseRequest } from '../../platform/http/index.js';
import { ReauthService } from './reauth.service.js';
import type { RequestWithSession } from './session.guard.js';

/**
 * Xác nhận lại trước thao tác nhạy cảm (Story 2.13) dưới `/v1/identity/reauth`. Cần đăng nhập và đã đồng ý NĐ 13 như
 * mọi route khác (guard toàn cục).
 */
@Controller('identity/reauth')
export class ReauthController {
  constructor(@Inject(ReauthService) private readonly reauth: ReauthService) {}

  /** Gửi mã xác nhận 6 số qua email. */
  @Post('email-code')
  @HttpCode(200)
  sendEmailCode(@Req() req: RequestWithSession): Promise<ReauthEmailCodeResponse> {
    return this.reauth.sendEmailCode(req.session!, clientIp(req));
  }

  /** Nhập mã vừa gửi qua email → lần xác nhận cho session hiện tại. */
  @Post()
  @HttpCode(200)
  async confirm(
    @Body() body: unknown,
    @Req() req: RequestWithSession,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ReauthGrant> {
    const { code } = parseRequest(ReauthRequest, body);
    const grant = await this.reauth.confirm(req.session!, code);
    // Response chứa token xác nhận lại: không cho cache.
    res.setHeader('cache-control', 'no-store');
    return grant;
  }
}
