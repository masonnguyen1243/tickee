import type { EventDetail, MembershipList } from '@tickee/contracts';
import type { Page } from '@playwright/test';

import { expect, test } from '../e2e/fixtures';
import { API_ORIGIN, ORGANIZER_EMAIL, ORGANIZER_PASSWORD } from './env';
import { Mailbox } from './mailpit';
import { registrationPhone, signInThroughForm, TEST_PASSWORD } from './sign-in';

/*
 * Story 10.2 với api, worker và Mailpit thật: Owner mời một email ở tab "Thành viên", worker gửi email có link
 * `/loi-moi-su-kien#<token>`, người nhận tạo tài khoản ngay trên trang lời mời và vào Sự kiện; Owner thấy thành viên mới,
 * sửa quyền, thu hồi (request kế tiếp của người đó nhận `403 EVENT_ACCESS_REVOKED`) rồi khôi phục. Không `page.route`.
 *
 * Story 10.4 (mục kiểm thủ công của spec, chạy trên stack thật): người được mời bấm "Vào Sự kiện" và thấy dashboard của Sự
 * kiện với đủ tab trừ "Thành viên"; Owner bỏ quyền "Xem Đơn" thì ở thao tác kế tiếp tab Tổng quan và Đơn biến mất; Owner
 * thu hồi thì hiện `Dialog` mất quyền, "Đồng ý" về trang đích.
 *
 * Story 10.5-b (mục kiểm thủ công của spec): người được mời tự "Rời Sự kiện" ở menu tài khoản, về trang đích; link lời
 * mời cũ không đưa họ vào lại; Owner "Khôi phục" ở tab Thành viên và người đó vào lại được.
 */

const eventTabs = (page: Page) => page.getByRole('tablist', { name: 'Mục của Sự kiện' }).getByRole('tab').allTextContents();

test('Owner mời qua email → người nhận đăng ký trên trang lời mời → Owner sửa quyền, thu hồi, khôi phục', async ({
  page,
  browser,
}, testInfo) => {
  const suffix = `${testInfo.project.name}-x${testInfo.repeatEachIndex}-r${testInfo.retry}`;
  const inviteeEmail = `e2e-moi-${suffix}@tickee.local`;
  const eventName = `Sự kiện mời thành viên ${suffix}`;

  // Owner demo đăng nhập qua form thật, rồi tạo một Sự kiện nháp riêng cho test bằng phiên đó.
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

  // Mời bộ "Quản lý Sự kiện".
  const mailbox = await Mailbox.open(inviteeEmail);
  await page.goto(`/btc/${orgId}/su-kien/${event.id}?tab=thanh-vien`);
  const inviteCard = page.locator('[data-slot="event-member-invite"]');
  await inviteCard.getByLabel('Email', { exact: true }).fill(inviteeEmail);
  await inviteCard.getByRole('button', { name: 'Gửi lời mời' }).click();
  await expect(page.getByText(`Đã tạo lời mời cho ${inviteeEmail}. Email đang được gửi.`)).toBeVisible();
  const invitationRow = page.locator('[data-slot="event-invitation-row"]');
  await expect(invitationRow).toContainText(inviteeEmail);

  // Email thật từ worker: tiếng Việt, nêu Sự kiện, BTC, quyền và link.
  const mail = await mailbox.next(`Lời mời vào Sự kiện ${eventName} trên Tickee`);
  expect(mail.text).toContain(memberships.organizations[0]!.name);
  expect(mail.text).toContain('- Sửa Sự kiện');
  expect(mail.text).toContain('- Soát vé');
  expect(mail.text).toContain('(giờ Việt Nam)');
  const link = mail.text.match(/https?:\/\/\S+\/loi-moi-su-kien#[A-Za-z0-9_-]{22}/)?.[0];
  expect(link, mail.text).toBeTruthy();
  // Story 10.5-c: worker gửi xong thì hàng lời mời tự hết "Đang gửi email…", không có "Gửi lại".
  await expect(invitationRow.locator('[data-slot="event-invitation-email-status"]')).toHaveCount(0, { timeout: 20_000 });
  await expect(invitationRow.getByRole('button', { name: /^Gửi lại/ })).toHaveCount(0);

  // Người nhận (trình duyệt khác, chưa có tài khoản): xem trước rồi tạo tài khoản ngay trên trang.
  const inviteeContext = await browser.newContext();
  const invitee = await inviteeContext.newPage();
  try {
    await invitee.goto(link!);
    await expect(invitee.getByRole('heading', { name: `Bạn được mời vào ${eventName}.` })).toBeVisible();
    await invitee.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
    await invitee.getByLabel('Họ và tên', { exact: true }).fill('Người Được Mời');
    await invitee.getByLabel('Số điện thoại', { exact: true }).fill(registrationPhone(testInfo).replace(/^099/, '098'));
    await invitee.getByLabel('Mật khẩu', { exact: true }).fill(TEST_PASSWORD);
    await invitee.getByLabel('Nhập lại mật khẩu', { exact: true }).fill(TEST_PASSWORD);
    await invitee.getByRole('checkbox', { name: /đồng ý cho Tickee xử lý dữ liệu cá nhân/ }).check();
    await invitee.getByRole('form', { name: 'Tạo tài khoản' }).getByRole('button', { name: 'Tạo tài khoản' }).click();
    await expect(invitee.getByRole('heading', { name: `Bạn đã vào ${eventName}.` })).toBeVisible();
    await expect(invitee.getByRole('link', { name: 'Mở Màn quét' })).toBeVisible();

    // Story 10.4: "Vào Sự kiện" mở dashboard của Sự kiện ở chế độ thành viên, đủ tab trừ "Thành viên"; khung chỉ có
    // "Sự kiện", "Cần xử lý", "Quét vé" (bộ "Quản lý Sự kiện").
    const eventUrl = `/btc/${orgId}/su-kien/${event.id}`;
    await invitee.getByRole('link', { name: 'Vào Sự kiện' }).click();
    await invitee.waitForURL(`**${eventUrl}?tab=tong-quan`);
    await expect(invitee.getByRole('heading', { name: eventName, level: 1 })).toBeVisible();
    await expect.poll(() => eventTabs(invitee)).toEqual(['Tổng quan', 'Đơn', 'Hạng vé', 'Form mua', 'Check-in', 'Cài đặt']);
    await expect(invitee.locator('[data-slot="bottom-tab-bar"]').getByRole('link')).toHaveText([
      'Sự kiện',
      'Cần xử lý',
      'Quét vé',
    ]);

    const ordersAs = async () => (await invitee.request.get(`${API_ORIGIN}/v1/orgs/${orgId}/events/${event.id}/orders`)).status();
    const mine = (await (await invitee.request.get(`${API_ORIGIN}/v1/me/memberships`)).json()) as MembershipList;
    expect(mine.events.map((e) => e.eventId)).toEqual([event.id]);
    expect(await ordersAs()).toBe(200);
    // Link đã dùng: mở lại chỉ còn màn hết hạn.
    await invitee.goto('/');
    await invitee.goto(link!);
    await expect(invitee.getByRole('heading', { name: 'Lời mời đã hết hạn.' })).toBeVisible();

    // Owner: thành viên mới có trong danh sách sau khi tải lại, lời mời đang chờ biến mất.
    await page.reload();
    const row = page.locator('[data-slot="event-member-row"]').filter({ hasText: 'Người Được Mời' });
    await expect(row).toContainText(inviteeEmail);
    await expect(row.getByText('Đang hoạt động')).toBeVisible();
    await expect(page.locator('[data-slot="event-invitation-row"]')).toHaveCount(0);

    // Story 10.5-c: trang Thành viên của BTC liệt kê người đó dưới đúng Sự kiện, chỉ đọc, kèm link về tab Thành viên.
    await page.goto(`/btc/${orgId}/thanh-vien`);
    const boardEvent = page.locator('[data-slot="board-event"]').filter({ hasText: eventName });
    const boardRow = boardEvent.locator('[data-slot="board-member-row"]').filter({ hasText: 'Người Được Mời' });
    await expect(boardRow).toContainText(inviteeEmail);
    await expect(boardRow).toContainText('Quản lý Sự kiện');
    await expect(boardRow).toContainText('Đang hoạt động');
    await expect(boardEvent.getByRole('button')).toHaveCount(0);
    await boardEvent.getByRole('link', { name: `Quản lý thành viên của ${eventName}` }).click();
    await page.waitForURL(`**${eventUrl}?tab=thanh-vien`);
    await expect(row).toContainText(inviteeEmail);

    // Người được mời đang mở Sự kiện (quyền đọc lúc tải trang) trong lúc Owner sửa quyền.
    await invitee.goto(`${eventUrl}?tab=hang-ve`);
    await expect.poll(() => eventTabs(invitee)).toEqual(['Tổng quan', 'Đơn', 'Hạng vé', 'Form mua', 'Check-in', 'Cài đặt']);

    // Sửa quyền: bỏ "Xem Đơn" → request kế tiếp của người đó thiếu quyền.
    await row.getByRole('button', { name: 'Sửa quyền Người Được Mời' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('radio', { name: /^Tùy chọn/ }).check();
    await dialog.getByRole('checkbox', { name: 'Xem Đơn' }).uncheck();
    await dialog.getByRole('button', { name: 'Lưu quyền' }).click();
    await expect(page.getByText('Đã cập nhật quyền của Người Được Mời.')).toBeVisible();
    expect(await ordersAs()).toBe(403);
    // Story 10.4: thao tác kế tiếp của người đó (mở tab Đơn) nhận 403 → web tải lại quyền, tab Tổng quan và Đơn biến mất.
    await invitee.getByRole('tab', { name: 'Đơn', exact: true }).click();
    await expect(invitee.getByText('Quyền của bạn ở Sự kiện này vừa thay đổi.')).toBeVisible();
    await expect.poll(() => eventTabs(invitee)).toEqual(['Hạng vé', 'Form mua', 'Check-in', 'Cài đặt']);
    await expect(invitee.getByText('Bạn chưa được cấp quyền cho mục này.')).toBeVisible();

    // Thu hồi → `EVENT_ACCESS_REVOKED`; khôi phục → vào lại với tập quyền cũ (vẫn không có "Xem Đơn").
    await row.getByRole('button', { name: 'Thu hồi Người Được Mời' }).click();
    await dialog.getByRole('button', { name: 'Thu hồi', exact: true }).click();
    await expect(row.getByText('Đã thu hồi')).toBeVisible();
    const revoked = await invitee.request.get(`${API_ORIGIN}/v1/orgs/${orgId}/events/${event.id}`);
    expect(revoked.status()).toBe(403);
    expect(((await revoked.json()) as { error: { code: string } }).error.code).toBe('EVENT_ACCESS_REVOKED');
    // Story 10.4: request kế tiếp trên dashboard → `Dialog` mất quyền, không đóng được ngoài nút; "Đồng ý" về trang đích
    // (không còn Sự kiện nào: trạng thái rỗng).
    await invitee.getByRole('tab', { name: 'Form mua', exact: true }).click();
    const revokedDialog = invitee.getByRole('dialog');
    await expect(revokedDialog.getByRole('heading', { name: `Bạn không còn quyền ở Sự kiện ${eventName}.` })).toBeVisible();
    await invitee.keyboard.press('Escape');
    await expect(revokedDialog).toBeVisible();
    await revokedDialog.getByRole('button', { name: 'Đồng ý' }).click();
    await invitee.waitForURL((url) => url.pathname === '/btc');
    await expect(invitee.getByText('Tài khoản này chưa thuộc ban tổ chức nào')).toBeVisible();

    await row.getByRole('button', { name: 'Khôi phục Người Được Mời' }).click();
    await dialog.getByRole('button', { name: 'Khôi phục', exact: true }).click();
    await expect(row.getByText('Đang hoạt động')).toBeVisible();
    expect((await invitee.request.get(`${API_ORIGIN}/v1/orgs/${orgId}/events/${event.id}`)).status()).toBe(200);
    expect(await ordersAs()).toBe(403);

    // Story 10.5-b: người được mời tự "Rời Sự kiện" ở menu tài khoản → toast, về trang đích, không `Dialog` thu hồi.
    await invitee.goto('/btc');
    await invitee.waitForURL(`**${eventUrl}?tab=hang-ve`);
    await expect(invitee.getByRole('heading', { name: eventName, level: 1 })).toBeVisible();
    await invitee.getByRole('button', { name: `Tài khoản: ${inviteeEmail}` }).click();
    await invitee.getByRole('menuitem', { name: 'Rời Sự kiện' }).click();
    const leaveDialog = invitee.locator('[data-slot="leave-event-dialog"]');
    await expect(leaveDialog.getByRole('heading', { name: `Rời Sự kiện ${eventName}?` })).toBeVisible();
    await expect(leaveDialog).toContainText('Bạn sẽ không vào lại được trừ khi Owner khôi phục.');
    await leaveDialog.getByRole('button', { name: 'Rời Sự kiện' }).click();
    await expect(invitee.getByText(`Đã rời Sự kiện ${eventName}.`)).toBeVisible();
    await invitee.waitForURL((url) => url.pathname === '/btc');
    await expect(invitee.getByText('Tài khoản này chưa thuộc ban tổ chức nào')).toBeVisible();
    await expect(invitee.getByRole('heading', { name: /Bạn không còn quyền ở Sự kiện/ })).toHaveCount(0);
    const afterLeave = await invitee.request.get(`${API_ORIGIN}/v1/orgs/${orgId}/events/${event.id}`);
    expect(afterLeave.status()).toBe(403);
    expect(((await afterLeave.json()) as { error: { code: string } }).error.code).toBe('EVENT_ACCESS_REVOKED');
    // Không tự vào lại được: link lời mời cũ không dùng được, memberships không còn Sự kiện.
    await invitee.goto(link!);
    await expect(invitee.getByRole('heading', { name: 'Lời mời đã hết hạn.' })).toBeVisible();
    const left = (await (await invitee.request.get(`${API_ORIGIN}/v1/me/memberships`)).json()) as MembershipList;
    expect(left.events).toEqual([]);

    // Owner thấy dòng "Đã rời" (tự rời, không phải "Đã thu hồi") và "Khôi phục" được; người đó vào lại với tập quyền cũ.
    await page.reload();
    await expect(row.getByText('Đã rời', { exact: true })).toBeVisible();
    await row.getByRole('button', { name: 'Khôi phục Người Được Mời' }).click();
    await dialog.getByRole('button', { name: 'Khôi phục', exact: true }).click();
    await expect(row.getByText('Đang hoạt động')).toBeVisible();
    await invitee.goto('/btc');
    await invitee.waitForURL(`**${eventUrl}?tab=hang-ve`);
    await expect(invitee.getByRole('heading', { name: eventName, level: 1 })).toBeVisible();
    await expect.poll(() => eventTabs(invitee)).toEqual(['Hạng vé', 'Form mua', 'Check-in', 'Cài đặt']);
  } finally {
    await inviteeContext.close();
  }
});
