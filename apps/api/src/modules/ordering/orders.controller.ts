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
import { OptionalAuth } from '../identity/index.js';
import { RealtimeHub } from '../../platform/realtime/index.js';
import { OrdersService } from './orders.service.js';
import type { Buyer } from './place-order.js';

/** Request đã qua guard session: `req.user` là user của session (`null` ở route `@OptionalAuth()` khi ẩn danh). */
type BuyerRequest = Request & { user: { id: string; email: string; name?: string | null } };
type MaybeBuyerRequest = Request & { user?: BuyerRequest['user'] | null };

const buyerOf = (req: BuyerRequest): Buyer => ({
  id: req.user.id,
  email: req.user.email,
  name: req.user.name?.trim() ? req.user.name.trim() : null,
});

/** Người mua của session, hoặc `null` khi không đăng nhập. */
const maybeBuyerOf = (req: MaybeBuyerRequest): Buyer | null => (req.user ? buyerOf(req as BuyerRequest) : null);

/**
 * Checkout và Đơn của Người mua (Story 3.2). Checkout và tạo Đơn không cần đăng nhập (`@OptionalAuth()`: có session thì
 * Đơn thuộc tài khoản đó, không thì thuộc tài khoản của email nhập ở Checkout). Trang Đơn đọc bằng mã truy cập của Đơn
 * (`/v1/orders/:code?k=…`, `@Public()`) hoặc bằng session của chủ Đơn (`/v1/me/orders/:code`). Mọi response có thông tin cá nhân (tên, SĐT, email, câu trả lời) nên `cache-control: no-store`.
 */
@Controller()
export class OrdersController {
  constructor(
    @Inject(OrdersService) private readonly orders: OrdersService,
    @Inject(RealtimeHub) private readonly realtime: RealtimeHub,
  ) {}

  /** `GET /v1/events/:slug/checkout`: câu hỏi form mua + tự điền tên, SĐT, email. */
  @Get('events/:slug/checkout')
  @OptionalAuth()
  @Header('cache-control', 'no-store')
  checkout(@Param('slug') slug: string, @Req() req: MaybeBuyerRequest): Promise<CheckoutForm> {
    return this.orders.checkoutForm(maybeBuyerOf(req), slug);
  }

  /**
   * `POST /v1/events/:slug/orders` (header `Idempotency-Key`): `201` Đơn mới — tổng > 0: `pending` kèm link thanh toán
   * (Story 3.4), `pending` chưa có link (`payment.linkError = 'provider_error'`, thử lại được) hoặc `expired`
   * (`sales_paused`/`timeout`); tổng 0đ: `paid` kèm Vé (Story 3.3). `200` Đơn đã tạo trước đó với cùng khóa (chưa có link
   * mà còn lượt thì thử tạo link). Lỗi: `400 VALIDATION_FAILED`, `404 EVENT_NOT_FOUND`, `409 TICKET_TYPE_SOLD_OUT` /
   * `NOT_ON_SALE` / `PENDING_ORDER_EXISTS` / `FREE_TICKET_LIMIT_REACHED`, `429 ORDER_RATE_LIMITED`.
   */
  @Post('events/:slug/orders')
  @OptionalAuth()
  @Header('cache-control', 'no-store')
  async create(
    @Param('slug') slug: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: string | undefined,
    @Body() body: unknown,
    @Req() req: MaybeBuyerRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<BuyerOrderView> {
    const { order, created } = await this.orders.create(maybeBuyerOf(req), clientIp(req), slug, key, body);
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

  /**
   * `GET /v1/me/orders/:code`: Đơn của chính Người mua (Đơn `paid` kèm Vé và Mã QR vé); không có hoặc của người khác →
   * `404 ORDER_NOT_FOUND`.
   */
  @Get('me/orders/:code')
  @Header('cache-control', 'no-store')
  mine(@Param('code') code: string, @Req() req: BuyerRequest): Promise<BuyerOrderView> {
    return this.orders.mine(buyerOf(req), code);
  }

  /**
   * `GET /v1/me/orders/:code/live` (Story 3.7, AD-17): stream SSE của Đơn, cùng phiên và phép sở hữu với `GET
   * /v1/me/orders/:code` (không đăng nhập → `401`; Đơn không có hoặc của người khác → `404 ORDER_NOT_FOUND`, không mở
   * stream). Chỉ đẩy tín hiệu `order_changed` của đúng Đơn này (và `resync` khi hub vừa nối lại `LISTEN`), dữ liệu chỉ
   * `{ type }`: web tự tải lại REST. Máy chủ đang tắt → `503`.
   */
  @Get('me/orders/:code/live')
  async live(@Param('code') code: string, @Req() req: BuyerRequest, @Res() res: Response): Promise<void> {
    const orderId = await this.orders.liveOrderId(buyerOf(req), code);
    this.realtime.open(req, res, (signal) => signal.type === RealtimeTopic.ORDER_CHANGED && signal.id === orderId);
  }

  /**
   * `POST /v1/me/orders/:code/payment-link` (Story 3.4): thử tạo lại link thanh toán cho cùng Đơn sau khi Tingee từ
   * chối. `200` với `BuyerOrderView` hiện tại (Đơn không đủ điều kiện thì không gọi Tingee); không có hoặc của người khác →
   * `404 ORDER_NOT_FOUND`; lần thử tính vào giới hạn tốc độ tạo Đơn → quá giới hạn `429 ORDER_RATE_LIMITED`.
   */
  @Post('me/orders/:code/payment-link')
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  retryPaymentLink(@Param('code') code: string, @Req() req: BuyerRequest): Promise<BuyerOrderView> {
    return this.orders.retryPaymentLink(buyerOf(req), clientIp(req), code);
  }
}
