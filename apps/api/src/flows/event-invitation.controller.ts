import { Body, Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import {
  EventInvitationTokenRequest,
  type AcceptedEventInvitation,
  type EventInvitationPreview,
} from '@tickee/contracts';
import type { Response } from 'express';
import { OptionalAuth } from '../modules/identity/index.js';
import { DATABASE, type Database } from '../platform/db/index.js';
import { parseRequest } from '../platform/http/index.js';
import { acceptEventInvitation, previewEventInvitation } from './event-invitation.flow.js';

/** Request sau `SessionGuard`: `user` có khi đã đăng nhập (`null`/không có khi ẩn danh ở route `@OptionalAuth()`). */
type MaybeSignedIn = { user?: { id: string } | null };

/**
 * Lời mời vào Sự kiện qua email (`/loi-moi-su-kien#token` của web, Story 10.2), ngoài `/v1/orgs` vì người mở link chưa có
 * quyền gì. Token chỉ đi trong body. `cache-control: no-store` đặt ở đầu handler nên có ở mọi response mà handler hoặc
 * flow tạo ra, kể cả lỗi chúng ném; lỗi của guard toàn cục (`UNAUTHENTICATED`, `CONSENT_REQUIRED`) trả trước khi tới
 * handler nên không mang header này.
 */
@Controller('event-invitations')
export class EventInvitationController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Không bắt buộc đăng nhập: có session thì `emailMatches` cho biết tài khoản có đúng email được mời. */
  @Post('preview')
  @OptionalAuth()
  @HttpCode(200)
  preview(
    @Body() body: unknown,
    @Req() req: MaybeSignedIn,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EventInvitationPreview> {
    res.setHeader('cache-control', 'no-store');
    const { token } = parseRequest(EventInvitationTokenRequest, body);
    return previewEventInvitation(this.db, req.user?.id ?? null, token);
  }

  /** Cần đăng nhập và đã đồng ý NĐ 13 (guard toàn cục), bằng tài khoản có đúng email được mời. */
  @Post('accept')
  @HttpCode(200)
  accept(
    @Body() body: unknown,
    @Req() req: { user: { id: string } },
    @Res({ passthrough: true }) res: Response,
  ): Promise<AcceptedEventInvitation> {
    res.setHeader('cache-control', 'no-store');
    const { token } = parseRequest(EventInvitationTokenRequest, body);
    return acceptEventInvitation(this.db, req.user.id, token);
  }
}
