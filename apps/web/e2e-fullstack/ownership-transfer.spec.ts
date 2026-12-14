import { request, type Page } from '@playwright/test';
import type { MembershipList } from '@tickee/contracts';

import { expect, test } from '../e2e/fixtures';
import { API_ORIGIN, ORGANIZER_PASSWORD, transferAccounts } from './env';
import { Mailbox } from './mailpit';
import { signInThroughForm } from './sign-in';

/*
 * Story 10.5-a với api, worker và Mailpit thật (bước kiểm thủ công của spec): Owner mời một email ở Cài đặt BTC (gõ tên
 * BTC, nhập mật khẩu), worker gửi email có link `/nhan-quyen-owner#<token>`, người nhận đăng nhập bằng tài khoản có đúng
 * email đó, bấm "Nhận quyền Owner" và vào dashboard BTC; trình duyệt của Owner cũ hiện `Dialog` "đã có Owner mới" ở thao
 * tác kế tiếp. Không `page.route`. Không đăng ký tài khoản mới: dùng hai tài khoản stack seed sẵn cho project này.
 */

/** BTC mà tài khoản `email` đang là Owner (hỏi api bằng một phiên riêng, không đụng trình duyệt của test). */
async function ownedBy(email: string): Promise<MembershipList['organizations']> {
  const api = await request.newContext({ baseURL: API_ORIGIN });
  try {
    const signedIn = await api.post('/v1/identity/sign-in', { data: { identifier: email, password: ORGANIZER_PASSWORD } });
    expect(signedIn.status(), await signedIn.text()).toBe(200);
    return ((await (await api.get('/v1/me/memberships')).json()) as MembershipList).organizations;
  } finally {
    await api.dispose();
  }
}

const memberships = async (page: Page) =>
  (await (await page.request.get(`${API_ORIGIN}/v1/me/memberships`)).json()) as MembershipList;

// 14/12/2026: khối "Chuyển quyền Owner" đang ẩn khỏi Cài đặt (`SHOW_OWNERSHIP_TRANSFER` trong `cai-dat/page.tsx`).
// Bật lại khối thì bỏ `.skip`.
test.skip('Owner mời ở Cài đặt BTC → người nhận đăng nhập và nhận quyền Owner → Owner cũ thấy Dialog "đã có Owner mới"', async ({
  page,
  browser,
}, testInfo) => {
  // Lần thử lại (hoặc `--repeat-each`) có thể gặp BTC đã chuyển ở lần trước: người mời là tài khoản đang giữ BTC.
  const accounts = transferAccounts(testInfo.project.name);
  const ownedByA = await ownedBy(accounts.a);
  const [oldOwner, newOwner] = ownedByA.length > 0 ? [accounts.a, accounts.b] : [accounts.b, accounts.a];
  const organization = (ownedByA.length > 0 ? ownedByA : await ownedBy(accounts.b))[0]!;
  const orgId = organization.organizationId;
  const orgName = organization.name;

  // Owner đăng nhập qua form thật, mở Cài đặt BTC.
  await page.goto('/dang-nhap');
  await signInThroughForm(page, oldOwner, ORGANIZER_PASSWORD);
  await expect(page.getByRole('button', { name: `Tài khoản: ${oldOwner}` })).toBeVisible();
  const inviteMail = await Mailbox.open(newOwner);
  const oldOwnerMail = await Mailbox.open(oldOwner);
  await page.goto(`/btc/${orgId}/cai-dat`);
  const section = page.locator('[data-slot="ownership-transfer"]');
  await expect(section).toBeVisible();

  // Mời: email → Dialog gõ tên BTC → nhập mật khẩu → lời mời đang chờ.
  await section.getByLabel('Email người nhận quyền').fill(newOwner);
  await section.getByRole('button', { name: 'Chuyển quyền Owner' }).click();
  const confirm = page.getByRole('dialog', { name: 'Chuyển quyền Owner?' });
  await expect(confirm.getByText(`Sau khi ${newOwner} nhận, bạn không còn quyền gì ở ${orgName}.`)).toBeVisible();
  await expect(confirm.getByRole('button', { name: 'Chuyển quyền', exact: true })).toBeDisabled();
  await confirm.getByLabel('Gõ tên BTC để xác nhận').fill(orgName);
  await confirm.getByRole('button', { name: 'Chuyển quyền', exact: true }).click();
  const reauth = page.getByRole('dialog', { name: 'Xác nhận để tiếp tục' });
  await reauth.getByLabel('Mật khẩu', { exact: true }).fill(ORGANIZER_PASSWORD);
  await page.keyboard.press('Enter');
  await expect(page.getByText(`Đã tạo lời mời nhận quyền Owner cho ${newOwner}. Email đang được gửi.`)).toBeVisible();
  const pending = page.locator('[data-slot="ownership-transfer-pending"]');
  await expect(pending).toContainText(newOwner);
  await expect(pending).toContainText('(giờ Việt Nam)');
  // Lời mời đang chờ: Owner vẫn là Owner.
  expect((await page.request.get(`${API_ORIGIN}/v1/orgs/${orgId}/members`)).status()).toBe(200);

  // Email thật từ worker: tiếng Việt, nêu BTC, hạn và link.
  const mail = await inviteMail.next(`Lời mời nhận quyền Owner của ${orgName} trên Tickee`);
  expect(mail.text).toContain(`Khi nhận, bạn sẽ quản lý tài khoản nhận tiền, Token và mọi Sự kiện của ${orgName}.`);
  expect(mail.text).toContain('(giờ Việt Nam)');
  const link = mail.text.match(/https?:\/\/\S+\/nhan-quyen-owner#[A-Za-z0-9_-]{22}/)?.[0];
  expect(link, mail.text).toBeTruthy();
  // Story 10.5-c: worker gửi xong thì thẻ lời mời tự về "Đang chờ nhận", không có "Gửi lại".
  await expect(pending.locator('[data-slot="ownership-transfer-status"]')).toHaveText('Đang chờ nhận', { timeout: 20_000 });
  await expect(pending.getByRole('button', { name: /^Gửi lại/ })).toHaveCount(0);

  // Người nhận (trình duyệt khác): xem trước, đăng nhập bằng tài khoản có sẵn, nhận, vào dashboard BTC.
  const recipientContext = await browser.newContext();
  const recipient = await recipientContext.newPage();
  try {
    await recipient.goto(link!);
    await expect(recipient.getByRole('heading', { name: `Bạn được mời nhận quyền Owner của ${orgName}.` })).toBeVisible();
    await expect(recipient.getByText('Chưa có tài khoản? Đăng ký rồi mở lại link trong email.')).toBeVisible();
    await expect(recipient.getByRole('button', { name: 'Tạo tài khoản' })).toHaveCount(0);
    await recipient.getByRole('main').getByRole('link', { name: 'Đăng nhập', exact: true }).click();
    await recipient.waitForURL((url) => url.pathname === '/dang-nhap');
    await signInThroughForm(recipient, newOwner, ORGANIZER_PASSWORD);
    await recipient.waitForURL((url) => url.pathname === '/nhan-quyen-owner');
    await expect(recipient.getByText(`Bạn đang đăng nhập bằng ${newOwner}.`)).toBeVisible();
    await recipient.getByRole('button', { name: 'Nhận quyền Owner' }).click();
    await recipient.waitForURL(`**/btc/${orgId}`);
    await expect(recipient.getByRole('heading', { name: 'Sự kiện', level: 1 })).toBeVisible();
    await expect(recipient.getByRole('main').getByText(orgName, { exact: true })).toBeVisible();

    // Api: BTC có Owner mới; Owner cũ không còn gì ở BTC.
    expect((await memberships(recipient)).organizations.map((o) => o.organizationId)).toContain(orgId);
    expect((await recipient.request.get(`${API_ORIGIN}/v1/orgs/${orgId}/members`)).status()).toBe(200);
    const denied = await page.request.get(`${API_ORIGIN}/v1/orgs/${orgId}`);
    expect(denied.status()).toBe(403);
    expect(((await denied.json()) as { error: { code: string } }).error.code).toBe('NOT_A_MEMBER');
    expect((await memberships(page)).organizations.map((o) => o.organizationId)).not.toContain(orgId);

    // Link đã dùng: mở lại chỉ còn màn "đã được dùng".
    await recipient.goto('/');
    await recipient.goto(link!);
    await expect(recipient.getByRole('heading', { name: 'Lời mời nhận quyền Owner này đã được dùng.' })).toBeVisible();

    // Owner cũ: thao tác kế tiếp trên dashboard (bấm "Hủy" lời mời còn hiện trên màn) → `Dialog` không đóng được.
    await pending.getByRole('button', { name: 'Hủy', exact: true }).click();
    await page.getByRole('dialog', { name: 'Hủy lời mời chuyển quyền?' }).getByRole('button', { name: 'Hủy lời mời' }).click();
    const newOwnerDialog = page.getByRole('dialog', { name: `${orgName} đã có Owner mới.` });
    await expect(newOwnerDialog).toBeVisible();
    await expect(newOwnerDialog.getByText('Bạn không còn quyền ở BTC này.')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(newOwnerDialog).toBeVisible();
    await newOwnerDialog.getByRole('button', { name: 'Đồng ý' }).click();
    await page.waitForURL((url) => url.pathname.startsWith('/btc') && !url.pathname.includes(orgId));

    // Email báo cho cả hai: Owner cũ biết mình hết quyền, Owner mới được nhắc cập nhật số điện thoại liên hệ.
    const toOld = await oldOwnerMail.next(`${orgName} đã có Owner mới`);
    expect(toOld.text).toContain('Bạn không còn quyền gì ở BTC này.');
    const toNew = await inviteMail.next(`Bạn là Owner mới của ${orgName}`);
    expect(toNew.text).toContain('Số điện thoại liên hệ của BTC vẫn là số cũ.');
    expect(toNew.text).toContain(`/btc/${orgId}/tai-khoan-nhan-tien`);
  } finally {
    await recipientContext.close();
  }
});
