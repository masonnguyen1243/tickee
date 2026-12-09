import { execSync } from 'node:child_process';
import type { EventDetail, MembershipList } from '@tickee/contracts';

import { expect, test } from '../e2e/fixtures';
import { API_ORIGIN, MAILPIT_URL, ORGANIZER_EMAIL, ORGANIZER_PASSWORD } from './env';
import { Mailbox } from './mailpit';
import { signInThroughForm } from './sign-in';

/*
 * Story 10.5-c, mục kiểm thủ công "hộp thư hỏng rồi Gửi lại", chạy trên stack thật. Bài này DỪNG container Mailpit của
 * máy trong khoảng 2 phút nên không chạy cùng bộ full-stack thường (các bài khác cần Mailpit): chỉ chạy khi đặt
 * `MAILPIT_OUTAGE=1`, một project, một worker:
 *   MAILPIT_OUTAGE=1 pnpm --filter @tickee/web exec playwright test --config playwright.fullstack.config.ts \
 *     invitation-resend-outage --project=ios-webkit --workers=1
 * Đi đủ: mời khi hộp thư hỏng → "Đang gửi email…" → qua mốc 2 phút thành "Chưa gửi được email." kèm "Gửi lại" → bật lại
 * hộp thư → "Gửi lại" → email tới, link trong email mở được trang lời mời.
 */

const MAILPIT_CONTAINER = process.env.MAILPIT_CONTAINER ?? 'tickee-mailpit-1';

async function waitForMailpit(): Promise<void> {
  const deadline = Date.now() + 30_000;
  for (;;) {
    try {
      if ((await fetch(`${MAILPIT_URL}/api/v1/info`)).ok) return;
    } catch {
      // chưa nghe cổng
    }
    if (Date.now() > deadline) throw new Error('Mailpit chưa chạy lại sau 30 giây');
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

test('hộp thư hỏng: lời mời hiện "Chưa gửi được email." sau 2 phút; bật lại hộp thư, "Gửi lại" → email tới, link dùng được', async ({
  page,
  browser,
}, testInfo) => {
  test.skip(process.env.MAILPIT_OUTAGE !== '1', 'bài dừng Mailpit: chỉ chạy khi đặt MAILPIT_OUTAGE=1');
  test.setTimeout(6 * 60_000);

  const suffix = `${testInfo.project.name}-${Date.now()}`;
  const inviteeEmail = `e2e-gui-lai-${suffix}@tickee.local`;
  const eventName = `Sự kiện gửi lại ${suffix}`;

  await page.goto('/dang-nhap');
  await signInThroughForm(page, ORGANIZER_EMAIL, ORGANIZER_PASSWORD);
  await expect(page.getByRole('button', { name: `Tài khoản: ${ORGANIZER_EMAIL}` })).toBeVisible();
  const memberships = (await (await page.request.get(`${API_ORIGIN}/v1/me/memberships`)).json()) as MembershipList;
  const orgId = memberships.organizations[0]!.organizationId;
  const created = await page.request.post(`${API_ORIGIN}/v1/orgs/${orgId}/events`, {
    data: { name: eventName, startsAt: '2099-11-16T07:00:00+07:00', endsAt: '2099-11-16T17:00:00+07:00' },
  });
  expect(created.status()).toBe(201);
  const event = (await created.json()) as EventDetail;

  execSync(`docker stop ${MAILPIT_CONTAINER}`, { stdio: 'ignore' });
  try {
    await page.goto(`/btc/${orgId}/su-kien/${event.id}?tab=thanh-vien`);
    const inviteCard = page.locator('[data-slot="event-member-invite"]');
    await inviteCard.getByLabel('Email', { exact: true }).fill(inviteeEmail);
    await inviteCard.getByRole('button', { name: 'Gửi lời mời' }).click();
    const row = page.locator('[data-slot="event-invitation-row"]').filter({ hasText: inviteeEmail });
    const status = row.locator('[data-slot="event-invitation-email-status"]');
    await expect(status).toHaveText('Đang gửi email…');
    await expect(row.getByRole('button', { name: /Gửi lại/ })).toHaveCount(0);

    // Qua mốc 2 phút (thời gian thật: worker đang thử gửi và lỗi vì hộp thư không nghe).
    await expect(status).toHaveText('Chưa gửi được email.', { timeout: 150_000 });
    await expect(row.getByRole('button', { name: /Gửi lại/ })).toBeVisible();

    execSync(`docker start ${MAILPIT_CONTAINER}`, { stdio: 'ignore' });
    await waitForMailpit();
    const mailbox = await Mailbox.open(inviteeEmail);
    await row.getByRole('button', { name: /Gửi lại/ }).click();
    await expect(page.getByText('Đang gửi lại email mời.')).toBeVisible();

    const mail = await mailbox.next(`Lời mời vào Sự kiện ${eventName} trên Tickee`, 60_000);
    const link = mail.text.match(/https?:\/\/\S+\/loi-moi-su-kien#[A-Za-z0-9_-]{22}/)?.[0];
    expect(link, mail.text).toBeTruthy();

    const inviteeContext = await browser.newContext();
    try {
      const invitee = await inviteeContext.newPage();
      await invitee.goto(link!);
      await expect(invitee.getByRole('heading', { name: `Bạn được mời vào ${eventName}.` })).toBeVisible();
    } finally {
      await inviteeContext.close();
    }

    // Email đã gửi: hàng về trạng thái chờ nhận, không còn "Gửi lại".
    await expect(row.getByRole('button', { name: /Gửi lại/ })).toHaveCount(0, { timeout: 20_000 });
  } finally {
    // Dù bài đỏ ở đâu, hộp thư của máy phải chạy lại.
    execSync(`docker start ${MAILPIT_CONTAINER}`, { stdio: 'ignore' });
    await waitForMailpit();
  }
});
