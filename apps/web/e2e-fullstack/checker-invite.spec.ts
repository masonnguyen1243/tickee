import type { CreatedCheckerInvite, EventDetail, EventMemberList, MembershipList } from '@tickee/contracts';

import { expect, test } from '../e2e/fixtures';
import { API_ORIGIN, ORGANIZER_EMAIL, ORGANIZER_PASSWORD, WEB_ORIGIN } from './env';
import { registrationPhone, signInThroughForm, TEST_PASSWORD } from './sign-in';

/*
 * Story 10.3 với api thật: người mới nhận link soát vé thì vào thẳng Màn quét; sau khi Owner đổi tập quyền của người đó
 * thành chỉ "Xem Đơn", mở lại link và bấm "Nhận soát vé" ra màn "Nhờ Owner cấp thêm quyền Soát vé." (tập quyền không đổi,
 * tải lại vẫn còn nút "Nhận soát vé"). Không `page.route`. Link tạo qua api (token chỉ rời server một lần).
 */

test('link soát vé: người mới vào Màn quét; thành viên thiếu quyền Soát vé được báo rõ, tập quyền không đổi', async ({
  page,
  browser,
}, testInfo) => {
  // Api giới hạn 5 lần đăng ký mỗi IP mỗi giờ (`REGISTER_LIMITS.perIp`) và bộ này đã dùng 4 (`login`, `event-invitation`
  // ở hai project), nên ca này chỉ chạy ở một project. Phần giao diện ở cả hai project đã có ở `e2e/checker-invite-accept`.
  test.skip(testInfo.project.name !== 'ios-webkit', 'hạn mức đăng ký theo IP của stack: chỉ chạy ở ios-webkit');

  // Owner demo đăng nhập qua form thật.
  await page.goto('/dang-nhap');
  await signInThroughForm(page, ORGANIZER_EMAIL, ORGANIZER_PASSWORD);
  await expect(page.getByRole('button', { name: `Tài khoản: ${ORGANIZER_EMAIL}` })).toBeVisible();
  const memberships = (await (await page.request.get(`${API_ORIGIN}/v1/me/memberships`)).json()) as MembershipList;
  const orgId = memberships.organizations[0]!.organizationId;
  const eventsBase = `${API_ORIGIN}/v1/orgs/${orgId}/events`;
  // Mỗi lượt tự tạo và mở bán một Sự kiện riêng: tạo link mới làm link cũ của Sự kiện chết ngay, nên hai project chạy
  // song song không được dùng chung Sự kiện.
  const suffix = `${testInfo.project.name}-x${testInfo.repeatEachIndex}-r${testInfo.retry}`;
  const draft = {
    name: `Sự kiện link soát vé ${suffix}`,
    startsAt: '2099-11-16T07:00:00+07:00',
    endsAt: '2099-11-16T17:00:00+07:00',
    venue: 'Nhà hát E2E, Quận 1',
    description: 'Sự kiện do bộ Playwright full-stack tạo.',
  };
  const createdEvent = await page.request.post(eventsBase, { data: draft });
  expect(createdEvent.status()).toBe(201);
  const eventId = ((await createdEvent.json()) as EventDetail).id;
  const policy = await page.request.patch(`${eventsBase}/${eventId}`, {
    data: { ...draft, refundPolicy: 'Hoàn 100% nếu hủy trước Sự kiện 7 ngày.', imageKey: null },
  });
  expect(policy.ok()).toBe(true);
  const tier = await page.request.post(`${eventsBase}/${eventId}/ticket-types`, {
    data: { name: 'Vé thường', description: null, price: 0, capacity: 10, saleStartsAt: null, saleEndsAt: null },
  });
  expect(tier.ok()).toBe(true);
  const published = await page.request.post(`${eventsBase}/${eventId}/publish`);
  expect(published.ok(), await published.text()).toBe(true);

  const invite = await page.request.post(`${eventsBase}/${eventId}/checker-invite`);
  expect(invite.status()).toBe(201);
  const { token } = (await invite.json()) as CreatedCheckerInvite;
  const link = `${WEB_ORIGIN}/loi-moi-ctv#${token}`;

  const scannerContext = await browser.newContext();
  const scanner = await scannerContext.newPage();
  try {
    // Người mới: tạo tài khoản ngay trên trang lời mời rồi vào thẳng Màn quét.
    await scanner.goto(link);
    await scanner.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
    const name = `CTV ${testInfo.project.name}`;
    await scanner.getByLabel('Họ và tên', { exact: true }).fill(name);
    await scanner.getByLabel('Số điện thoại', { exact: true }).fill(registrationPhone(testInfo).replace(/^099/, '097'));
    await scanner.getByLabel('Mật khẩu', { exact: true }).fill(TEST_PASSWORD);
    await scanner.getByLabel('Nhập lại mật khẩu', { exact: true }).fill(TEST_PASSWORD);
    await scanner.getByRole('checkbox', { name: /đồng ý cho Tickee xử lý dữ liệu cá nhân/ }).check();
    await scanner.getByRole('form', { name: 'Tạo tài khoản' }).getByRole('button', { name: 'Tạo tài khoản' }).click();
    await expect(scanner).toHaveURL(new RegExp(`/events/${eventId}$`));
    expect((await scanner.request.get(`${API_ORIGIN}/v1/checkin/events/${eventId}`)).status()).toBe(200);

    // Owner đổi tập quyền của người đó thành chỉ "Xem Đơn".
    const members = (await (await page.request.get(`${eventsBase}/${eventId}/members`)).json()) as EventMemberList;
    const member = members.members.find((m) => m.name === name);
    expect(member, 'thành viên vừa nhận link').toBeTruthy();
    const patched = await page.request.patch(`${eventsBase}/${eventId}/members/${member!.id}`, {
      data: { permissions: ['orders.view'] },
    });
    expect(patched.status()).toBe(204);

    // Mở lại link: xem trước không đưa vào Màn quét; bấm "Nhận soát vé" ra màn báo rõ.
    await scanner.goto('/');
    await scanner.goto(link);
    await scanner.getByRole('button', { name: 'Nhận soát vé' }).click();
    await expect(scanner.getByRole('heading', { name: 'Bạn đã là thành viên của Sự kiện này.' })).toBeVisible();
    await expect(scanner.getByText('Nhờ Owner cấp thêm quyền Soát vé.')).toBeVisible();
    await expect(scanner).toHaveURL(/\/loi-moi-ctv/);

    // Tập quyền không đổi; tải lại trang vẫn là lời mời (token còn), không phải "Link mời đã hết hạn."
    const after = (await (await page.request.get(`${eventsBase}/${eventId}/members`)).json()) as EventMemberList;
    expect(after.members.find((m) => m.id === member!.id)?.permissions).toEqual(['orders.view']);
    await scanner.reload();
    await expect(scanner.getByRole('button', { name: 'Nhận soát vé' })).toBeVisible();
    await expect(scanner.getByRole('heading', { name: 'Link mời đã hết hạn.' })).toHaveCount(0);
  } finally {
    await scannerContext.close();
  }
});
