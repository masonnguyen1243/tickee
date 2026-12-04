import {
  BuyerOrderView,
  CheckoutForm,
  ErrorCode,
  guestOrderApiPath,
  guestOrderLiveApiPath,
  guestPaymentLinkApiPath,
  IDEMPOTENCY_KEY_HEADER,
  SharedTicketView,
  sharedTicketApiPath,
  type CreateOrderRequest,
} from '@tickee/contracts';

import { apiRequest } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';

import { hasErrorCode } from '@/lib/auth/api';

import { forgetOrderAccess, orderAccessOf } from './access';

/*
 * Checkout và Đơn của Người mua (Story 3.2), thử lại link thanh toán (Story 3.4): gọi từ trình duyệt, không bao giờ
 * render ở server. Người mua không đăng nhập (spec 6.8): Đơn chỉ đọc bằng mã truy cập đã nhớ trên máy này
 * (`lib/order/access.ts`), qua `/v1/orders/:code?k=…`. Chưa có mã thì không gọi api: coi như không tìm thấy Đơn.
 */

const orderNotFound = (): ApiError => new ApiError(ErrorCode.ORDER_NOT_FOUND, 'Không tìm thấy Đơn.', null, 404);

/** Mã truy cập đã nhớ của Đơn; chưa có → lỗi `ORDER_NOT_FOUND` (Trang Đơn chỉ mở Đơn khi đã có mã). */
function accessTokenOf(code: string): string {
  const token = orderAccessOf(code);
  if (!token) throw orderNotFound();
  return token;
}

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

export async function fetchBuyerOrder(code: string, signal?: AbortSignal): Promise<BuyerOrderView> {
  const token = accessTokenOf(code);
  try {
    return await apiRequest(guestOrderApiPath(code, token), {
      schema: BuyerOrderView,
      init: { signal, referrerPolicy: 'no-referrer' },
    });
  } catch (error) {
    // Mã truy cập sai (link hỏng): không giữ lại, lần mở sau không có mã nên hiện "mở bằng link trong email".
    if (hasErrorCode(error, ErrorCode.ORDER_NOT_FOUND)) forgetOrderAccess(code);
    throw error;
  }
}

/** Đường SSE của Đơn theo mã truy cập đã nhớ; chưa có mã thì `null` (không mở stream, không dựng `?k=` rỗng). */
export function orderLivePath(code: string): string | null {
  const token = orderAccessOf(code);
  return token === null ? null : guestOrderLiveApiPath(code, token);
}

/**
 * `POST /v1/orders/:code/payment-link?k=…`: thử tạo lại link thanh toán cho cùng Đơn (sau khi nhà cung cấp thanh toán từ
 * chối). Luôn trả Đơn hiện tại; Đơn không đủ điều kiện thì máy chủ không gọi nhà cung cấp.
 */
export async function retryPaymentLink(code: string): Promise<BuyerOrderView> {
  return apiRequest(guestPaymentLinkApiPath(code, accessTokenOf(code)), {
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
