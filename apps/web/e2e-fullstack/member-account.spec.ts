import { randomUUID } from 'node:crypto';

import { request, type Page } from '@playwright/test';
import { IDEMPOTENCY_KEY_HEADER, type BuyerOrderView, type EventDetail, type MembershipList, type TicketTypeDetail } from '@tickee/contracts';

import { fakeCamera } from '../e2e/checkin-camera';
import { expect, test } from '../e2e/fixtures';
import { API_ORIGIN, ORGANIZER_EMAIL, ORGANIZER_PASSWORD } from './env';
import { buyerEmail, signInThroughForm } from './sign-in';

/*
 * Story 11.5 với api thật (thay `checker-invite.spec.ts` và `event-invitation.spec.ts` đã gỡ): Owner demo tạo một Tài
 * khoản Thành viên ở trang Thành viên, gán tài khoản đó vào một Sự kiện bộ "Soát vé" ở tab Check-in; tài khoản đăng
 * nhập bằng tên đăng nhập, thấy Sự kiện (trang đích `/btc` đưa thẳng vào Màn quét vì chỉ Soát vé) và quét một Vé hợp lệ
 * bằng camera giả (`e2e/checkin-camera.ts`). Không `page.route` nào chặn `/v1/*`. Sự kiện 0đ và Vé tạo qua API thật.
 */

/** Mật khẩu Owner đặt cho tài khoản (đạt quy tắc mật khẩu). */
const MEMBER_PASSWORD = 'Soatve@2026E2e';

/** Sự kiện 0đ riêng của lượt này (hai project chạy song song không dùng chung), đã mở bán. */
async function openFreeEvent(page: Page, orgId: string, suffix: string): Promise<{ id: string; slug: string; name: string; tierId: string }> {
  const events = `${API_ORIGIN}/v1/orgs/${orgId}/events`;
  const name = `Sự kiện soát vé ${suffix}`;
  const draft = {
    name,
    startsAt: '2099-11-16T07:00:00+07:00',
    endsAt: '2099-11-16T17:00:00+07:00',
    venue: 'Nhà hát E2E, Quận 1',
    description: 'Sự kiện do bộ Playwright full-stack tạo.',
  };
  const created = await page.request.post(events, { data: draft });
  expect(created.status(), await created.text()).toBe(201);
  const event = (await created.json()) as EventDetail;
  const policy = await page.request.patch(`${events}/${event.id}`, {
    data: { ...draft, refundPolicy: 'Không hoàn vé.', imageKey: null },
  });
  expect(policy.ok(), await policy.text()).toBe(true);
  const tier = await page.request.post(`${events}/${event.id}/ticket-types`, {
    data: { name: 'Vé mời', description: null, price: 0, capacity: 10, saleStartsAt: null, saleEndsAt: null },
  });
  expect(tier.ok(), await tier.text()).toBe(true);
  const published = await page.request.post(`${events}/${event.id}/publish`);
  expect(published.ok(), await published.text()).toBe(true);
  const detail = (await published.json()) as EventDetail;
  return { id: event.id, slug: detail.slug, name, tierId: ((await tier.json()) as TicketTypeDetail).id };
}

test('Owner tạo Tài khoản Thành viên, gán Soát vé ở tab Check-in → tài khoản đăng nhập bằng tên đăng nhập, vào Màn quét, quét Vé hợp lệ', async ({
  page,
  browser,
}, testInfo) => {
  const short = testInfo.project.name === 'ios-webkit' ? 'ios' : 'and';
  const suffix = `${short}-x${testInfo.repeatEachIndex}-r${testInfo.retry}`;

  // Owner demo đăng nhập qua form thật.
  await page.goto('/dang-nhap');
  await signInThroughForm(page, ORGANIZER_EMAIL, ORGANIZER_PASSWORD);
  await expect(page.getByRole('button', { name: `Tài khoản: ${ORGANIZER_EMAIL}` })).toBeVisible();
  const memberships = (await (await page.request.get(`${API_ORIGIN}/v1/me/memberships`)).json()) as MembershipList;
  const orgId = memberships.organizations[0]!.organizationId;
  const event = await openFreeEvent(page, orgId, suffix);

  // Trang Thành viên: tạo tài khoản (lần đầu của BTC thì có ô tiền tố, giữ gợi ý), xác nhận lại bằng mật khẩu Owner.
  await page.goto(`/btc/${orgId}/thanh-vien`);
  await page.getByRole('button', { name: 'Tạo tài khoản' }).first().click();
  const form = page.getByRole('dialog');
  await expect(form.getByRole('heading', { name: 'Tạo tài khoản' })).toBeVisible();
  const name = `ctv-${suffix}`;
  await form.getByLabel('Phần tên').fill(name);
  await form.getByLabel('Tên hiển thị').fill(`CTV ${suffix}`);
  await form.getByLabel('Mật khẩu', { exact: true }).fill(MEMBER_PASSWORD);
  await form.getByRole('checkbox', { name: 'Tôi đã báo người dùng tài khoản rằng BTC lưu tên của họ.' }).check();
  await form.getByRole('button', { name: 'Tạo', exact: true }).click();
  const reauthHeading = form.getByRole('heading', { name: 'Nhập mật khẩu để tiếp tục' });
  const created = form.locator('[data-slot="result-username"]');
  await expect(reauthHeading.or(created)).toBeVisible();
  if (await reauthHeading.isVisible()) {
    await form.getByLabel('Mật khẩu của bạn').fill(ORGANIZER_PASSWORD);
    await form.getByRole('button', { name: 'Xác nhận' }).click();
  }
  await expect(created).toHaveText(new RegExp(`\\.${name}$`));
  const username = (await created.textContent())!.trim();
  await form.getByRole('button', { name: 'Xong' }).click();

  // Tab Check-in của Sự kiện: gán tài khoản làm người soát vé (bộ Soát vé, không hỏi mật khẩu).
  await page.goto(`/btc/${orgId}/su-kien/${event.id}?tab=check-in`);
  const assign = page.locator('[data-slot="checker-assign"]');
  await assign.getByRole('combobox', { name: 'Tài khoản soát vé', exact: true }).click();
  await page.getByRole('option').filter({ hasText: username }).click();
  await assign.getByRole('button', { name: 'Gán soát vé' }).click();
  await expect(page.locator('[data-slot="checker-row"]').filter({ hasText: username })).toBeVisible();

  // Một Vé 0đ hợp lệ của Sự kiện (Người mua khách, qua API thật).
  const api = await request.newContext({ baseURL: API_ORIGIN });
  let qr: string;
  try {
    const order = await api.post(`/v1/events/${event.slug}/orders`, {
      headers: { [IDEMPOTENCY_KEY_HEADER]: randomUUID() },
      data: {
        items: [{ ticketTypeId: event.tierId, quantity: 1 }],
        buyer: {
          name: 'Nguyễn Văn An',
          phone: '0912345678',
          email: buyerEmail(testInfo, 'member-account'),
          gender: 'male',
          age: 30,
        },
        answers: {},
      },
    });
    expect(order.status(), await order.text()).toBe(201);
    qr = ((await order.json()) as BuyerOrderView).tickets[0]!.qr;
  } finally {
    await api.dispose();
  }

  // Tài khoản Thành viên đăng nhập bằng tên đăng nhập ở một trình duyệt khác, có camera giả.
  const memberContext = await browser.newContext();
  const member = await memberContext.newPage();
  try {
    const camera = await fakeCamera(member);
    await member.goto('/dang-nhap');
    await signInThroughForm(member, username, MEMBER_PASSWORD);
    // Chỉ Soát vé ở đúng một Sự kiện: trang đích là Màn quét của Sự kiện đó.
    await expect(member).toHaveURL(new RegExp(`/events/${event.id}$`));
    await expect(member.getByRole('heading', { name: event.name })).toBeVisible();
    const assigned = (await (await member.request.get(`${API_ORIGIN}/v1/me/memberships`)).json()) as MembershipList;
    expect(assigned.organizations).toEqual([]);
    expect(assigned.events.map((e) => [e.eventId, [...e.permissions].sort()])).toEqual([
      [event.id, ['checkin.lookup', 'checkin.scan']],
    ]);

    await member.getByRole('button', { name: 'Bật camera' }).click();
    await expect(member.locator('[data-slot="scanner-viewport"]')).toBeVisible();
    await camera.show(qr);
    const overlay = member.locator('[data-slot="scan-result-overlay"]');
    await expect(overlay).toHaveAttribute('data-tone', 'success');
    await expect(overlay.locator('[data-slot="scan-result-title"]')).toHaveText('Thành công');
    await expect(overlay.locator('[data-slot="scan-result-detail"]')).toContainText('Nguyễn Văn An');
  } finally {
    await memberContext.close();
  }
});
