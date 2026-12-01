import type { Page } from '@playwright/test';

import { expect, test, waitForHydration } from '../e2e/fixtures';
import { testEvent, WEB_ORIGIN } from './env';
import { Mailbox } from './mailpit';
import { buyerEmail } from './sign-in';

/*
 * Đơn có phí với mọi thứ chạy thật (AI-6, AC 4.7), mua không đăng nhập: web → api → Tingee fake → IPN ký thật →
 * `markPaid` → SSE → Trang Đơn, và email Vé do worker gửi tới email khai ở Checkout. Sự kiện do `global-setup.ts` mở bán.
 *
 * Hai tab cùng trình duyệt, không tab nào đăng nhập (Trang Đơn mở bằng mã truy cập `?k=…` trên link): tab B đi trọn đường chuyển trang qua Tingee fake (về lại Trang Đơn là lần tải mới, nên thấy
 * Thành công là đương nhiên). Tab A giữ Trang Đơn mở và luôn hiện (Playwright không đưa trang nào xuống nền, nên đường
 * `visibilitychange` không được kiểm ở đây). Với tab A, test chứng minh:
 * - stream `/live` cross-origin (cổng 3001) mở bằng mã truy cập của Đơn (`/v1/orders/:code/live?k=…`, không cookie
 *   phiên): 200 `text/event-stream`, CORS cho đúng origin web kèm credentials (`EventSource` luôn mở `withCredentials`);
 * - từ lúc stream mở tới ngay trước khi trả tiền, tab A không gửi GET Đơn nào trong hơn 2 giây (polling 2 giây khi SSE
 *   chưa kết nối hay đã rớt sẽ gửi), tức SSE còn kết nối khi tiền về;
 * - tab A sang Thành công trong ≤ 3 giây sau khi api ACK IPN, thấy Đơn chuyển `paid` ngay trên trang, không tải lại;
 * - Mã QR vé chỉ hiện ở đúng một trong hai tab (tab đọc Đơn `paid` trước), tab kia nhắc xem email.
 */

const SIGNAL_BUDGET_MS = 3_000;

const bar = (page: Page) => page.locator('[data-slot="purchase-bar"]');
const success = (page: Page) => page.locator('[data-slot="order-success"]');
const ORDER_PATH = /^\/orders\/([A-Z0-9]+)$/;
/** Đường không cần đăng nhập của Đơn (mã truy cập nằm ở query `k`). */
const LIVE_PATH = /^\/v1\/orders\/[A-Z0-9]+\/live$/;
/** REST của Đơn (không phải stream `/live`): mỗi lần Trang Đơn tải lại. */
const ORDER_API_PATH = /^\/v1\/orders\/[A-Z0-9]+$/;
/** Đường của phiên đăng nhập: luồng không đăng nhập không được gọi tới. */
const SESSION_ORDER_API_PATH = /^\/v1\/me\/orders\//;
const ACCESS_TOKEN = /^[A-Za-z0-9_-]{22}$/;
/** Lớn hơn chu kỳ polling 2 giây (`ORDER_WAITING_POLL_MS`) của Trang Đơn khi SSE chưa kết nối. */
const NO_POLLING_WINDOW_MS = 2_500;

test('Mua (không đăng nhập) → Gửi Đơn; tab B trả qua Tingee fake; tab A tự sang Thành công qua SSE; email Vé', async ({
  page: tabA,
  context,
}, testInfo) => {
  const event = testEvent();
  const email = buyerEmail(testInfo, 'paid');
  const mailbox = await Mailbox.open(email);
  const checkoutPath = `/e/${event.slug}/checkout`;

  await tabA.goto(`/e/${event.slug}`);
  await tabA.getByRole('button', { name: `Tăng số vé ${event.tierName}` }).click();
  await expect(bar(tabA)).toContainText('Tổng · 1 vé');
  await bar(tabA).getByRole('button', { name: 'Mua' }).click();
  // Không cần đăng nhập: "Mua" đi thẳng Checkout.
  await tabA.waitForURL((url) => url.pathname === checkoutPath);

  await tabA.getByLabel('Họ tên').fill('Nguyễn Văn E2E');
  await tabA.getByLabel('Số điện thoại').fill('0912345678');
  await tabA.getByLabel('Email').fill(email);
  await tabA
    .getByRole('group', { name: /^Giới tính/ })
    .getByRole('radio', { name: 'Nam', exact: true })
    .check();
  await tabA.getByLabel('Tuổi').fill('30');
  const orderGets: number[] = [];
  const sessionCalls: string[] = [];
  tabA.on('request', (req) => {
    const { pathname } = new URL(req.url());
    if (req.method() === 'GET' && ORDER_API_PATH.test(pathname)) orderGets.push(Date.now());
    if (SESSION_ORDER_API_PATH.test(pathname)) sessionCalls.push(pathname);
  });
  const live = tabA.waitForResponse((res) => LIVE_PATH.test(new URL(res.url()).pathname));
  await bar(tabA).getByRole('button', { name: 'Gửi Đơn' }).click();
  await tabA.waitForURL((url) => ORDER_PATH.test(url.pathname));
  // Link sau khi đặt mang mã truy cập của Đơn.
  const orderUrl = tabA.url();
  expect(new URL(orderUrl).searchParams.get('k')).toMatch(ACCESS_TOKEN);
  const code = ORDER_PATH.exec(new URL(orderUrl).pathname)![1]!;
  await expect(tabA.locator('[data-slot="order-payment"]')).toHaveAttribute('data-link', 'ready');

  // SSE cross-origin (cổng 3001) mở được bằng mã truy cập của Đơn (không có phiên đăng nhập) và CORS nhận origin web.
  const stream = await live;
  expect(new URL(stream.url()).searchParams.get('k')).toBe(new URL(orderUrl).searchParams.get('k'));
  const headers = stream.headers();
  expect(stream.status()).toBe(200);
  expect(headers['content-type']).toContain('text/event-stream');
  expect(headers['access-control-allow-origin']).toBe(WEB_ORIGIN);
  expect(headers['access-control-allow-credentials']).toBe('true');
  // Stream mở thì tải lại REST một lần (gom trong 1 giây): qua cửa sổ đó rồi mới đếm.
  await expect.poll(() => orderGets.length).toBeGreaterThan(0);
  await tabA.waitForTimeout(1_500);
  const connected = orderGets.length;
  // Đã kết nối SSE thì không polling: polling sẽ thêm ít nhất một GET trong cửa sổ này.
  await tabA.waitForTimeout(NO_POLLING_WINDOW_MS);
  expect(orderGets.length).toBe(connected);
  await tabA.evaluate(() => {
    (window as Window & { e2eNoReload?: boolean }).e2eNoReload = true;
  });

  const tabB = await context.newPage();
  await tabB.goto(orderUrl);
  await waitForHydration(tabB);
  await tabB.getByRole('button', { name: /^Thanh toán/ }).click();
  await tabB.waitForURL((url) => url.pathname === `/checkout/${code}`);
  // Tab A vẫn chưa gửi GET nào: SSE còn kết nối ngay trước khi tiền về.
  expect(orderGets.length).toBe(connected);
  // Fake ký IPN, chờ api ACK (Đơn đã `paid`) rồi mới 303 về Trang Đơn: từ lúc đó tab A có ≤ 3 giây.
  await Promise.all([
    tabB.waitForURL(orderUrl, { waitUntil: 'commit' }),
    tabB.getByRole('button', { name: 'Đã thanh toán (giả lập)' }).click(),
  ]);

  await expect(success(tabA)).toBeVisible({ timeout: SIGNAL_BUDGET_MS });
  // Trang đang mở thấy Đơn chuyển `paid` (không phải lần tải mới), và chưa hề tải lại.
  expect(await tabA.evaluate(() => (window as Window & { e2eNoReload?: boolean }).e2eNoReload)).toBe(true);
  expect(tabA.url()).toBe(orderUrl);
  expect(sessionCalls).toEqual([]);

  await waitForHydration(tabB);
  await expect(success(tabB)).toBeVisible();
  // Mã QR vé chỉ hiện một lần cho mỗi Đơn: tab nào đọc Đơn `paid` trước thì nhận Vé, tab kia chỉ thấy lời nhắc xem email.
  await expect(success(tabA)).not.toHaveAttribute('data-tickets', 'pending');
  await expect(success(tabB)).not.toHaveAttribute('data-tickets', 'pending');
  const states = [await success(tabA).getAttribute('data-tickets'), await success(tabB).getAttribute('data-tickets')];
  expect([...states].sort()).toEqual(['email', 'shown']);
  const [shown, emailOnly] = states[0] === 'shown' ? [tabA, tabB] : [tabB, tabA];
  await expect(success(shown).getByRole('heading', { name: 'Vé của bạn đã sẵn sàng!' })).toBeVisible();
  await expect(success(shown)).toContainText(`Đã gửi Vé tới ${email}`);
  await expect(success(emailOnly).getByRole('heading', { name: 'Mã QR vé đã gửi tới email của bạn' })).toBeVisible();
  await expect(success(emailOnly)).toContainText(email);
  // Tab A nhận Vé thì ăn mừng (Đơn chuyển `paid` ngay trên trang); chỉ thấy lời nhắc thì không.
  await expect(success(tabA)).toHaveAttribute('data-celebrate', shown === tabA ? 'true' : 'false');

  const ticketMail = await mailbox.next(`Vé của bạn · ${event.name}`, 30_000);
  expect(ticketMail.text).toContain(`Mã Đơn: ${code}`);
  expect(ticketMail.text).toContain(`Vé 1/1 · ${event.tierName}`);
});
