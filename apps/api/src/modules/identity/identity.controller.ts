import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { AllowAnonymous } from '@thallesp/nestjs-better-auth';
import {
  ChangePasswordRequest,
  PasswordResetConfirmRequest,
  PasswordResetRequest,
  SendOtpRequest,
  SignInRequest,
  type SignInResponse,
  VerifyOtpRequest,
  type Me,
  type PasswordResetResponse,
  type SendOtpResponse,
  type VerifyOtpResponse,
} from '@tickee/contracts';
import { fromNodeHeaders } from 'better-auth/node';
import type { Response } from 'express';
import { clientIp, parseRequest } from '../../platform/http/index.js';
import { ConsentExempt } from './consent.guard.js';
import { forwardSetCookies } from './cookies.js';
import { IdentityService } from './identity.service.js';
import { PasswordService } from './password-reset.js';
import type { RequestWithSession } from './session.guard.js';

/** Endpoint Tài khoản của web, dưới `/v1/identity`. */
@Controller('identity')
export class IdentityController {
  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(PasswordService) private readonly passwords: PasswordService,
  ) {}

  /** Gửi mã OTP 6 số qua email. */
  @Post('otp')
  @HttpCode(200)
  @AllowAnonymous()
  sendOtp(@Body() body: unknown, @Req() req: RequestWithSession): Promise<SendOtpResponse> {
    const { email } = parseRequest(SendOtpRequest, body);
    return this.identity.sendSignInCode(email, clientIp(req));
  }

  /** Xác minh mã; đúng thì set cookie session. */
  @Post('otp/verify')
  @HttpCode(200)
  @AllowAnonymous()
  async verifyOtp(
    @Body() body: unknown,
    @Req() req: RequestWithSession,
    @Res({ passthrough: true }) res: Response,
  ): Promise<VerifyOtpResponse> {
    const { email, otp } = parseRequest(VerifyOtpRequest, body);
    const { consentRequired, headers } = await this.identity.signInWithCode(email, otp, fromNodeHeaders(req.headers));
    forwardSetCookies(headers, res);
    return { consentRequired };
  }

  /** Đăng nhập bằng số điện thoại hoặc email và mật khẩu; đúng thì set cookie session. */
  @Post('sign-in')
  @HttpCode(200)
  @AllowAnonymous()
  async signIn(
    @Body() body: unknown,
    @Req() req: RequestWithSession,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SignInResponse> {
    const { identifier, password } = parseRequest(SignInRequest, body);
    const { consentRequired, headers } = await this.identity.signInWithPassword(
      identifier,
      password,
      clientIp(req),
      fromNodeHeaders(req.headers),
    );
    forwardSetCookies(headers, res);
    return { consentRequired };
  }

  /** Quên mật khẩu: gửi mã 6 số tới email (nếu có tài khoản); luôn trả cùng một phản hồi. */
  @Post('password-reset')
  @HttpCode(200)
  @AllowAnonymous()
  requestPasswordReset(@Body() body: unknown, @Req() req: RequestWithSession): Promise<PasswordResetResponse> {
    const { email } = parseRequest(PasswordResetRequest, body);
    return this.passwords.request(email, clientIp(req));
  }

  /** Nhập mã và mật khẩu mới: đặt mật khẩu, hủy mọi session, không tự đăng nhập. */
  @Post('password-reset/confirm')
  @HttpCode(204)
  @AllowAnonymous()
  async confirmPasswordReset(@Body() body: unknown): Promise<void> {
    const { email, code, newPassword } = parseRequest(PasswordResetConfirmRequest, body);
    await this.passwords.confirm(email, code, newPassword);
  }

  /** Đổi mật khẩu khi đã đăng nhập; hủy các session khác. */
  @Post('password')
  @HttpCode(204)
  async changePassword(@Body() body: unknown, @Req() req: RequestWithSession): Promise<void> {
    const { currentPassword, newPassword } = parseRequest(ChangePasswordRequest, body);
    await this.passwords.change(req.session!, currentPassword, newPassword);
  }

  @Get('me')
  @ConsentExempt()
  me(@Req() req: RequestWithSession): Me {
    return this.identity.toMe(req.session!);
  }

  /** Đồng ý xử lý dữ liệu cá nhân theo NĐ 13/2023. */
  @Post('consent')
  @HttpCode(200)
  @ConsentExempt()
  consent(@Req() req: RequestWithSession): Promise<Me> {
    return this.identity.recordConsent(req.session!);
  }

  /** Hủy session ở server và xóa cookie. */
  @Post('sign-out')
  @HttpCode(204)
  @ConsentExempt()
  async signOut(@Req() req: RequestWithSession, @Res({ passthrough: true }) res: Response): Promise<void> {
    forwardSetCookies(await this.identity.signOut(fromNodeHeaders(req.headers)), res);
  }
}
