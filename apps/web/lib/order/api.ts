import {
  BuyerOrderView,
  buyerOrderApiPath,
  buyerOrderLiveApiPath,
  CheckoutForm,
  ErrorCode,
  guestOrderApiPath,
  guestOrderLiveApiPath,
  guestPaymentLinkApiPath,
  IDEMPOTENCY_KEY_HEADER,
  paymentLinkApiPath,
  SharedTicketView,
  sharedTicketApiPath,
  type CreateOrderRequest,
} from '@tickee/contracts';

import { apiRequest } from '@/lib/api/client';

import { hasErrorCode } from '@/lib/auth/api';

import { forgetOrderAccess, orderAccessOf } from './access';

/*
 * Checkout và Đơn của Người mua (Story 3.2), thử lại link thanh toán (Story 3.4): gọi từ trình duyệt (phiên ở origin
 * API), không bao giờ render ở server. Đơn có mã truy cập đã nhớ trên máy này (`lib/order/access.ts`: mua vé không đăng
 * nhập) đi đường `/v1/orders/:code?k=…`; không có thì đi đường của phiên đăng nhập `/v1/me/orders/:code`.
 */

const eventPath = (slug: string) => `/events/${encodeURIComponent(slug)}`;

/** Khóa TanStack Query: câu hỏi form mua + phần tự điền của Checkout. */
export const checkoutFormQueryKey = (slug: string) => ['order', 'checkout-form', slug] as const;

/** Khóa TanStack Query: một Đơn của chính Người mua. */
export const buyerOrderQueryKey = (code: string) => ['order', 'mine', code] as const;

export function fetchCheckoutForm(slug: string, signal?: AbortSignal): Promise<CheckoutForm> {
  return apiRequest(`${eventPath(slug)}/checkout`, { schema: CheckoutForm, init: { signal } });
}

/**
 * `POST /v1/events/:slug/orders` với header `Idempotency-Key`: cùng khóa cho mọi lần gửi trong một lần mở Checkout (kể
 * cả "Thử lại" sau lỗi mạng), nên gửi lại không tạo Đơn thứ hai.
 */
export function createOrder(slug: string, idempotencyKey: string, body: CreateOrderRequest): Promise<BuyerOrderView> {
  return apiRequest(`${eventPath(slug)}/orders`, {
    schema: BuyerOrderView,
    init: { method: 'POST', body: JSON.stringify(body), headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey } },
  });
}

export function fetchBuyerOrder(code: string, signal?: AbortSignal): Promise<BuyerOrderView> {
  const token = orderAccessOf(code);
  if (!token) return apiRequest(buyerOrderApiPath(code), { schema: BuyerOrderView, init: { signal } });
  return apiRequest(guestOrderApiPath(code, token), {
    schema: BuyerOrderView,
    init: { signal, referrerPolicy: 'no-referrer' },
  }).catch((error: unknown) => {
    // Mã truy cập sai (link hỏng): không giữ lại, để lần mở sau của chủ Đơn đang đăng nhập đi đường phiên đăng nhập.
    if (hasErrorCode(error, ErrorCode.ORDER_NOT_FOUND)) forgetOrderAccess(code);
    throw error;
  });
}

/** Đường SSE của Đơn: theo mã truy cập đã nhớ, không có thì theo phiên đăng nhập. */
export function orderLivePath(code: string): string {
  const token = orderAccessOf(code);
  return token ? guestOrderLiveApiPath(code, token) : buyerOrderLiveApiPath(code);
}

/**
 * `POST /v1/orders/:code/payment-link?k=…` (có mã truy cập) hoặc `POST /v1/me/orders/:code/payment-link`: thử tạo lại link thanh toán cho cùng Đơn (sau khi Tingee từ chối). Luôn trả
 * Đơn hiện tại; Đơn không đủ điều kiện thì máy chủ không gọi Tingee.
 */
export function retryPaymentLink(code: string): Promise<BuyerOrderView> {
  const token = orderAccessOf(code);
  return apiRequest(token ? guestPaymentLinkApiPath(code, token) : paymentLinkApiPath(code), {
    schema: BuyerOrderView,
    init: { method: 'POST' },
  });
}

/** Khóa TanStack Query: Vé được chia sẻ theo token (chỉ trong bộ nhớ của tab). */
export const sharedTicketQueryKey = (token: string) => ['order', 'shared-ticket', token] as const;

/**
 * `GET /v1/shared-tickets/:token` (Story 3.8, công khai): không kèm cookie (`credentials: 'omit'`), nên người mở link
 * không bị gắn với Vé dù đang đăng nhập. Token sai, Vé hủy, quá hạn → `ApiError` `SHARED_TICKET_NOT_FOUND`.
 */
export function fetchSharedTicket(token: string, signal?: AbortSignal): Promise<SharedTicketView> {
  return apiRequest(sharedTicketApiPath(token), {
    schema: SharedTicketView,
    init: { signal, credentials: 'omit', referrerPolicy: 'no-referrer' },
  });
}
