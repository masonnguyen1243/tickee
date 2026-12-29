import type { Page, TestInfo } from '@playwright/test';

/**
 * Email Người mua riêng cho mỗi test, mỗi project, mỗi lần lặp (`--repeat-each`) và mỗi lần thử, để thư Vé của các lượt
 * không lẫn nhau. DB tạo lại mỗi lượt nên lượt sau dùng lại được.
 */
export function buyerEmail(testInfo: TestInfo, flow: string): string {
  const { project, repeatEachIndex, retry } = testInfo;
  return `e2e-${flow}-${project.name}-x${repeatEachIndex}-r${retry}@tickee.local`;
}

/**
 * Số điện thoại đăng ký riêng cho mỗi test, project, lần lặp và lần thử (số đăng nhập là duy nhất): `099` + chỉ số
 * project + lần lặp (2 số) + lần thử + `000`. DB tạo lại mỗi lượt nên lượt sau dùng lại được.
 */
export function registrationPhone(testInfo: TestInfo): string {
  const { project, repeatEachIndex, retry } = testInfo;
  const index = project.name === 'ios-webkit' ? 1 : 2;
  return `099${index}${String(repeatEachIndex % 100).padStart(2, '0')}${retry % 10}000`;
}

/** Mật khẩu của tài khoản test (đạt quy tắc: 8 ký tự trở lên, có chữ in hoa và một ký tự đặc biệt). */
export const TEST_PASSWORD = 'Matkhau@2026';

/**
 * Ở trang `/dang-ky`: điền form đăng ký BTC (số điện thoại, email bắt buộc, mật khẩu) rồi gửi. Thành công thì api cấp
 * phiên và web chuyển tới `/btc/{organizationId}`.
 */
export async function registerThroughForm(
  page: Page,
  {
    organizationName,
    phone,
    email,
    password = TEST_PASSWORD,
  }: { organizationName: string; phone: string; email: string; password?: string },
): Promise<void> {
  await page.getByLabel('Tên ban tổ chức', { exact: true }).fill(organizationName);
  await page.getByLabel('Số điện thoại', { exact: true }).fill(phone);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByLabel('Nhập lại mật khẩu', { exact: true }).fill(password);
  await page.getByRole('checkbox', { name: /đồng ý cho Tickee xử lý dữ liệu cá nhân/ }).check();
  await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
}

/** Ở màn `/dang-nhap`: nhập số điện thoại (hoặc email) và mật khẩu rồi bấm "Đăng nhập". */
export async function signInThroughForm(page: Page, identifier: string, password = TEST_PASSWORD): Promise<void> {
  await page.getByLabel('Số điện thoại hoặc email').fill(identifier);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
}

/** `returnTo` của URL hiện tại (màn đăng nhập hoặc đồng ý). */
export function returnToOf(page: Page): string | null {
  return new URL(page.url()).searchParams.get('returnTo');
}
