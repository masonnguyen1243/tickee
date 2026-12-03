import { Body, Controller, Get, Header, Headers, HttpCode, Inject, Param, Post, Query, Req, Res } from '@nestjs/common';
import {
  IDEMPOTENCY_KEY_HEADER,
  ORDER_ACCESS_PARAM,
  RealtimeTopic,
  type BuyerOrderView,
  type CheckoutForm,
} from '@tickee/contracts';
import type { Request, Response } from 'express';
import { clientIp, Public } from '../../platform/http/index.js';
import { RealtimeHub } from '../../platform/realtime/index.js';
import { OrdersService } from './orders.service.js';

/**
 * Checkout và Đơn của Người mua (Story 3.2). Người mua không có phiên đăng nhập (spec 6.8): checkout và tạo Đơn BỎ QUA
 * session hoàn toàn (`@Public()`, không đọc `req.user`), Đơn thuộc tài khoản của email nhập ở Checkout. Trang Đơn chỉ
 * đọc bằng mã truy cập của Đơn (`/v1/orders/:code?k=…`, `@Public()`). Mọi response có thông tin cá nhân (tên, SĐT, email, câu trả lời) nên `cache-control: no-store`.
 */
@Controller()
export class OrdersController {
  constructor(
    @Inject(OrdersService) private readonly orders: OrdersService,
    @Inject(RealtimeHub) private readonly realtime: RealtimeHub,
  ) {}

  /** `GET /v1/events/:slug/checkout`: câu hỏi form mua; phần người mua luôn trống (không tự điền từ phiên hay Đơn cũ). */
  @Get('events/:slug/checkout')
  @Public()
  @Header('cache-control', 'no-store')
  checkout(@Param('slug') slug: string): Promise<CheckoutForm> {
    return this.orders.checkoutForm(slug);
  }

  /**
   * `POST /v1/events/:slug/orders` (header `Idempotency-Key`): `201` Đơn mới — tổng > 0: `pending` kèm link thanh toán
   * (Story 3.4), `pending` chưa có link (`payment.linkError = 'provider_error'`, thử lại được) hoặc `expired`
   * (`sales_paused`/`timeout`); tổng 0đ: `paid` kèm Vé (Story 3.3). `200` Đơn đã tạo trước đó với cùng khóa (chưa có link
   * mà còn lượt thì thử tạo link). Lỗi: `400 VALIDATION_FAILED`, `404 EVENT_NOT_FOUND`, `409 TICKET_TYPE_SOLD_OUT` /
   * `NOT_ON_SALE` / `PENDING_ORDER_EXISTS` / `FREE_TICKET_LIMIT_REACHED`, `429 ORDER_RATE_LIMITED`.
   */
  @Post('events/:slug/orders')
  @Public()
  @Header('cache-control', 'no-store')
  async create(
    @Param('slug') slug: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: string | undefined,
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<BuyerOrderView> {
    const { order, created } = await this.orders.create(clientIp(req), slug, key, body);
    res.status(created ? 201 : 200);
    return order;
  }

  /**
   * `GET /v1/orders/:code?k=<mã truy cập>`: Đơn theo mã truy cập (link sau khi đặt, link trong email Vé), không cần đăng
   * nhập; Đơn `paid` kèm Vé và Mã QR vé. Thiếu hoặc sai mã → `404 ORDER_NOT_FOUND`.
   */
  @Get('orders/:code')
  @Public()
  @Header('cache-control', 'no-store')
  @Header('referrer-policy', 'no-referrer')
  byAccessToken(@Param('code') code: string, @Query(ORDER_ACCESS_PARAM) token: unknown): Promise<BuyerOrderView> {
    return this.orders.byAccessToken(code, token);
  }

  /** `GET /v1/orders/:code/live?k=`: stream SSE của Đơn theo mã truy cập (như `GET /v1/me/orders/:code/live`). */
  @Get('orders/:code/live')
  @Public()
  async accessLive(
    @Param('code') code: string,
    @Query(ORDER_ACCESS_PARAM) token: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const orderId = await this.orders.accessLiveOrderId(code, token);
    this.realtime.open(req, res, (signal) => signal.type === RealtimeTopic.ORDER_CHANGED && signal.id === orderId);
  }

  /** `POST /v1/orders/:code/payment-link?k=`: thử tạo lại link thanh toán theo mã truy cập. */
  @Post('orders/:code/payment-link')
  @Public()
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  retryPaymentLinkByAccessToken(
    @Param('code') code: string,
    @Query(ORDER_ACCESS_PARAM) token: unknown,
    @Req() req: Request,
  ): Promise<BuyerOrderView> {
    return this.orders.retryPaymentLinkByAccessToken(clientIp(req), code, token);
  }
}
