import type { Page, Request } from '@playwright/test';

import { PORT } from '../playwright.config';

/*
 * API `/v1/identity/*` giả bằng `page.route` (không cần api thật), dùng chung cho các spec đăng nhập.
 * Bản build phải có NEXT_PUBLIC_API_BASE_URL (nhúng lúc build); route khớp mọi host qua `**\/v1/identity/**`.
 */

export const WEB_ORIGIN = `http://localhost:${PORT}`;
export const EMAIL = 'an.nguyen@vidu.vn';
export const USER_ID = '019a3b2c-1234-7abc-8def-0123456789ab';

export type Reply = { status: number; body?: unknown };
export type Handler = (request: Request) => Reply | Promise<Reply>;
export type Call = { method: string; path: string; body: unknown };

export const apiError = (status: number, code: string, details: unknown = null): Reply => ({
  status,
  body: { error: { code, message: 'Lỗi giả lập', details } },
});

export const unauthenticated = (): Reply => apiError(401, 'UNAUTHENTICATED');
export const PHONE = '0901234567';
export const PASSWORD = 'Matkhau@123';

/** `GET /identity/me`; `account` ghi đè email/số/tên/loại (vd. tài khoản không email: `{ email: null }`). */
export const me = (
  consentedAt: string | null,
  account: Partial<{ email: string | null; phone: string | null; name: string; kind: 'owner_account' | 'buyer_record' }> = {},
): Reply => ({
  status: 200,
  body: { id: USER_ID, kind: 'owner_account', email: EMAIL, phone: PHONE, name: 'CLB Cờ Vua Quận 3', consentedAt, ...account },
});

/** Tên đăng nhập và tên hiển thị của Tài khoản Thành viên giả (Story 11.1). */
export const MEMBER_USERNAME = 'clbcovua.lan';
export const MEMBER_DISPLAY_NAME = 'Lan Soát vé';
export const MEMBER_ORG_ID = '019a3b2c-5678-7abc-8def-0123456789ab' // = `ORG_ID` của organizer-mock;

/** `GET /identity/me` của Tài khoản Thành viên (Story 11.1): không email, không SĐT, đã đồng ý (Owner xác nhận). */
export const memberMe = (
  account: Partial<{ username: string; displayName: string; organizationId: string }> = {},
): Reply => ({
  status: 200,
  body: {
    id: USER_ID,
    kind: 'member_account',
    email: null,
    phone: null,
    name: MEMBER_DISPLAY_NAME,
    consentedAt: '2026-12-09T01:02:03.000Z',
    username: MEMBER_USERNAME,
    displayName: MEMBER_DISPLAY_NAME,
    organizationId: MEMBER_ORG_ID,
    ...account,
  },
});

export type MockIdentityOptions = {
  /** Origin của server web đang chạy trang (CORS); mặc định server chính `WEB_ORIGIN`. */
  origin?: string;
};

/**
 * Header CORS của API giả cho request kèm cookie từ `origin`: cho phép header xác nhận lại (Story 2.13) và
 * `idempotency-key` của gửi Đơn (Story 3.2).
 */
export const corsHeaders = (origin: string): Record<string, string> => ({
  'access-control-allow-origin': origin,
  'access-control-allow-credentials': 'true',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'accept, content-type, x-reauth-token, idempotency-key',
});

/** Giả lập `/v1/identity/*`; mặc định `me` → 401 (chưa đăng nhập). Trả về danh sách lời gọi để kiểm. */
export async function mockIdentityApi(
  page: Page,
  handlers: Record<string, Handler> = {},
  { origin = WEB_ORIGIN }: MockIdentityOptions = {},
): Promise<Call[]> {
  const calls: Call[] = [];
  const cors = corsHeaders(origin);
  await page.route('**/v1/identity/**', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname.replace(/^.*\/v1/, '');
    const key = `${request.method()} ${path}`;
    calls.push({ method: request.method(), path, body: request.postDataJSON() as unknown });
    const handler = handlers[key] ?? (key === 'GET /identity/me' ? unauthenticated : undefined);
    const reply = handler ? await handler(request) : apiError(500, 'INTERNAL_ERROR');
    return route.fulfill({
      status: reply.status,
      headers: { ...cors, 'content-type': 'application/json' },
      body: reply.body === undefined ? '' : JSON.stringify(reply.body),
    });
  });
  return calls;
}

/** Điền ô và gửi form ở `/dang-nhap` (API giả cần có `'POST /identity/sign-in'`). */
export async function signInThroughForm(page: Page, identifier = PHONE, password = PASSWORD): Promise<void> {
  await page.getByLabel('SĐT, email hoặc tên đăng nhập').fill(identifier);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
}
