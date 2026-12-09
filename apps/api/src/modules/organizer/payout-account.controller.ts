import { Body, Controller, Delete, Get, Headers, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import {
  ConnectTingeeRequest,
  Permission,
  REAUTH_HEADER,
  ReplaceTingeeKeyRequest,
  SelectPayoutAccountRequest,
  SyncPayoutAccountRequest,
  type BankLinkSession,
  type PayoutAccount,
  type PayoutAccountOptions,
  type PayoutAccountOverview,
  type TingeeKeyPreview,
} from '@tickee/contracts';
import { Access, RequirePermission, type AccessContext } from '../../platform/access/index.js';
import { parseRequest } from '../../platform/http/index.js';
import { reauthProof, type SessionRequest } from '../identity/index.js';
import { BankLinkService } from './bank-link.js';
import { PayoutAccountService } from './payout-account.service.js';

/**
 * Tài khoản nhận tiền của một BTC (Story 2.6): kết nối key Tingee, thêm, hủy liên kết và đặt mặc định tài khoản. Chỉ
 * Owner (`payout_account.manage`): Thành viên Sự kiện nhận `FORBIDDEN_ROLE`. Hủy liên kết, đặt mặc định (Story 2.13-a) và ba bước
 * đổi key Tingee (Story 2.13-b) còn cần lần xác nhận lại trong header `REAUTH_HEADER` (kiểm sau quyền, thiếu →
 * `REAUTH_REQUIRED`). Mọi route mang `@RequirePermission` nên tự rơi vào bộ test cách ly.
 */
@Controller('orgs/:orgId/payout-account')
export class PayoutAccountController {
  constructor(
    @Inject(PayoutAccountService) private readonly payout: PayoutAccountService,
    @Inject(BankLinkService) private readonly bankLink: BankLinkService,
  ) {}

  /** Tạo phiên liên kết ngân hàng (Bank Link); `url` mở bằng SDK ở `scriptUrl`. BTC chưa có merchant dùng được → 409. */
  @Post('link-session')
  @HttpCode(200)
  @RequirePermission(Permission.PAYOUT_ACCOUNT_MANAGE)
  linkSession(@Access() ctx: AccessContext): Promise<BankLinkSession> {
    return this.bankLink.linkSession(ctx);
  }

  /** Sau khi SDK báo thành công: kích hoạt VA đã liên kết (đọc lại từ nhà cung cấp) và trả tổng quan mới. */
  @Post('sync')
  @HttpCode(200)
  @RequirePermission(Permission.PAYOUT_ACCOUNT_MANAGE)
  sync(@Access() ctx: AccessContext, @Body() body: unknown): Promise<PayoutAccountOverview> {
    return this.bankLink.sync(ctx, parseRequest(SyncPayoutAccountRequest, body));
  }

  /** Credential, các tài khoản nhận tiền hiện hành, URL IPN; không gọi Tingee. */
  @Get()
  @RequirePermission(Permission.PAYOUT_ACCOUNT_MANAGE)
  get(@Access() ctx: AccessContext): Promise<PayoutAccountOverview> {
    return this.payout.overview(ctx);
  }

  /** Kết nối API key Tingee của BTC; key đúng thì lưu (Secret Token mã hóa) và trả danh sách tài khoản. */
  @Post('credential')
  @HttpCode(200)
  @RequirePermission(Permission.PAYOUT_ACCOUNT_MANAGE)
  connect(@Access() ctx: AccessContext, @Body() body: unknown): Promise<PayoutAccountOptions> {
    return this.payout.connect(ctx, parseRequest(ConnectTingeeRequest, body));
  }

  /** Đổi key Tingee, bước 1: kiểm BTC đã từng liên kết tài khoản và lần xác nhận lại còn hiệu lực (không tiêu); 204. */
  @Post('credential/replacement/begin')
  @HttpCode(204)
  @RequirePermission(Permission.PAYOUT_ACCOUNT_MANAGE)
  beginReplacement(
    @Access() ctx: AccessContext,
    @Headers(REAUTH_HEADER) reauthToken: string | undefined,
    @Req() req: SessionRequest,
  ): Promise<void> {
    return this.payout.beginReplacement(ctx, reauthProof(req, reauthToken));
  }

  /** Đổi key Tingee, bước 2: danh sách tài khoản của key mới; không lưu gì, không tiêu lần xác nhận. */
  @Post('credential/replacement/preview')
  @HttpCode(200)
  @RequirePermission(Permission.PAYOUT_ACCOUNT_MANAGE)
  previewReplacement(
    @Access() ctx: AccessContext,
    @Body() body: unknown,
    @Headers(REAUTH_HEADER) reauthToken: string | undefined,
    @Req() req: SessionRequest,
  ): Promise<TingeeKeyPreview> {
    return this.payout.previewReplacement(ctx, parseRequest(ConnectTingeeRequest, body), reauthProof(req, reauthToken));
  }

  /** Đổi key Tingee, bước 3: lưu key mới và tài khoản mặc định mới (tiêu lần xác nhận); trả tổng quan mới. */
  @Post('credential/replacement')
  @HttpCode(200)
  @RequirePermission(Permission.PAYOUT_ACCOUNT_MANAGE)
  replaceKey(
    @Access() ctx: AccessContext,
    @Body() body: unknown,
    @Headers(REAUTH_HEADER) reauthToken: string | undefined,
    @Req() req: SessionRequest,
  ): Promise<PayoutAccountOverview> {
    return this.payout.replaceKey(ctx, parseRequest(ReplaceTingeeKeyRequest, body), reauthProof(req, reauthToken));
  }

  /** Đọc lại danh sách tài khoản bằng credential hiện hành; chưa kết nối → 404. */
  @Get('options')
  @RequirePermission(Permission.PAYOUT_ACCOUNT_MANAGE)
  options(@Access() ctx: AccessContext): Promise<PayoutAccountOptions> {
    return this.payout.options(ctx);
  }

  /** Thêm một tài khoản trong danh sách làm tài khoản nhận tiền (tài khoản đầu tiên tự thành mặc định). */
  @Post()
  @HttpCode(200)
  @RequirePermission(Permission.PAYOUT_ACCOUNT_MANAGE)
  select(@Access() ctx: AccessContext, @Body() body: unknown): Promise<PayoutAccount> {
    return this.payout.select(ctx, parseRequest(SelectPayoutAccountRequest, body));
  }

  /** Hủy liên kết một tài khoản nhận tiền (gỡ mềm, không gọi Tingee); cần xác nhận lại; trả tổng quan mới. */
  @Delete(':accountId')
  @HttpCode(200)
  @RequirePermission(Permission.PAYOUT_ACCOUNT_MANAGE)
  unlink(
    @Access() ctx: AccessContext,
    @Param('accountId') accountId: string,
    @Headers(REAUTH_HEADER) reauthToken: string | undefined,
    @Req() req: SessionRequest,
  ): Promise<PayoutAccountOverview> {
    return this.payout.unlink(ctx, accountId, reauthProof(req, reauthToken));
  }

  /** Đặt một tài khoản nhận tiền làm mặc định; cần xác nhận lại; trả tổng quan mới. */
  @Post(':accountId/default')
  @HttpCode(200)
  @RequirePermission(Permission.PAYOUT_ACCOUNT_MANAGE)
  setDefault(
    @Access() ctx: AccessContext,
    @Param('accountId') accountId: string,
    @Headers(REAUTH_HEADER) reauthToken: string | undefined,
    @Req() req: SessionRequest,
  ): Promise<PayoutAccountOverview> {
    return this.payout.setDefault(ctx, accountId, reauthProof(req, reauthToken));
  }
}
