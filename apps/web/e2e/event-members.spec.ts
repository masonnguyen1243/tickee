import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, me, mockIdentityApi, type Call, type Handler, type Reply } from './identity-mock';
import { memberships, mockOrganizerApi, organization, ORG_ID } from './organizer-mock';

/*
 * Tab "Thành viên" của Sự kiện (Story 10.2, chỉ Owner). API giả có trạng thái, luật như server: `GET …/members` trả thành
 * viên theo lúc vào và lời mời đang chờ (mới nhất trước); `POST …/invitations` thay lời mời đang chờ của cùng email (email
 * Owner → 409 EVENT_INVITATION_OWNER, người đang bị thu hồi → 409 EVENT_MEMBER_REVOKED, quá hạn mức → 429); `PATCH
 * …/members/:id` đổi tập quyền (dòng `revoked` → 409 EVENT_MEMBER_REVOKED); `POST …/members/:id/{revoke,restore}` và
 * `POST …/invitations/:id/revoke` trả 204 (lạ → 404 NOT_FOUND); `POST …/invitations/:id/resend` (Story 10.5-c) trả 204
 * khi email chưa gửi, 409 INVITATION_EMAIL_ALREADY_SENT khi đã gửi, 404 khi lời mời không còn. Ca nhìn từ api thật ở test tích hợp api.
 */

test.use({ timezoneId: 'America/New_York' });

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const EVENT_ID = '019a3b2c-0712-7abc-8def-0123456789ab';
const EVENT_NAME = 'Giải chạy Hà Nội 2026';
const base = `/btc/${ORG_ID}/su-kien/${EVENT_ID}`;
const membersTab = `${base}?tab=thanh-vien`;
const eventPath = `/orgs/${ORG_ID}/events/${EVENT_ID}`;
const membersPath = `${eventPath}/members`;
const invitationsPath = `${eventPath}/invitations`;
const OWNER_EMAIL = 'owner@vidu.vn';
const FAR_END = '2099-11-16T23:59:59+07:00';

const MANAGER = ['event.edit', 'event.lifecycle', 'orders.view', 'review_queue.handle', 'checkers.manage', 'checkin.scan', 'checkin.lookup'];
const SCANNER = ['checkin.scan', 'checkin.lookup'];

type Member = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  permissions: string[];
  invitedVia: 'email' | 'link';
  joinedAt: string;
  status: 'active' | 'revoked';
  left: boolean;
};
type Invitation = {
  id: string;
  email: string;
  permissions: string[];
  expiresAt: string;
  createdAt: string;
  emailSentAt: string | null;
};
type State = {
  status: 'published' | 'cancelled';
  endedManuallyAt: string | null;
  members: Member[];
  invitations: Invitation[];
  created: number;
  limitReached?: boolean;
  failInvite?: boolean;
  failAction?: boolean;
  failList?: boolean;
  holdInvite?: Promise<void>;
  /** Phản hồi của `POST …/invitations/:id/resend` thay cho `204` (Story 10.5-c). */
  resendReply?: Reply;
};

const memberId = (n: number) => `019a3b2c-0c00-7abc-8def-${String(n).padStart(12, '0')}`;
const invitationId = (n: number) => `019a3b2c-0f00-7abc-8def-${String(n).padStart(12, '0')}`;

const BINH: Member = {
  id: memberId(1),
  name: 'Trần Thị Bình',
  email: 'binh@vidu.vn',
  phone: '0901234567',
  permissions: MANAGER,
  invitedVia: 'email',
  joinedAt: '2026-12-01T10:04:00+07:00',
  status: 'active',
  left: false,
};
const CUONG: Member = {
  id: memberId(2),
  name: null,
  email: null,
  phone: '0912345678',
  permissions: SCANNER,
  invitedVia: 'link',
  joinedAt: '2026-12-02T11:30:00+07:00',
  status: 'revoked',
  left: false,
};
const PENDING: Invitation = {
  id: invitationId(90),
  email: 'cho@vidu.vn',
  permissions: ['orders.view'],
  expiresAt: '2026-12-13T10:04:00+07:00',
  // Email mời đã gửi: hàng hiện như trước Story 10.5-c (không dòng trạng thái, không "Gửi lại").
  createdAt: '2026-12-06T10:04:00+07:00',
  emailSentAt: '2026-12-06T10:04:03+07:00',
};
/** Lời mời tạo đã lâu mà email chưa gửi được (Story 10.5-c). */
const UNSENT: Invitation = { ...PENDING, id: invitationId(92), email: 'chua-gui@vidu.vn', emailSentAt: null };

const eventOf = (state: State) => ({
  id: EVENT_ID,
  organizationId: ORG_ID,
  slug: 'giai-chay-ha-noi-2026-c4d5',
  name: EVENT_NAME,
  status: state.status,
  startsAt: '2020-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  effectiveEndAt: state.endedManuallyAt ?? FAR_END,
  endedManuallyAt: state.endedManuallyAt,
  venue: 'Hồ Gươm',
  description: null,
  refundPolicy: 'Hoàn 100% trước 7 ngày.',
  imageKey: null,
  imageUrl: null,
  payoutAccountId: null,
  payoutAccount: null,
  maxTicketsPerOrder: 10,
  createdAt: '2026-11-03T03:00:00+07:00',
  updatedAt: '2026-11-03T03:00:00+07:00',
});

const scannerOnly = (permissions: string[]) => permissions.every((p) => SCANNER.includes(p));

async function openApi(page: Page, initial: Partial<State> = {}): Promise<{ calls: Call[]; state: State }> {
  const state: State = {
    status: 'published',
    endedManuallyAt: null,
    created: 0,
    ...initial,
    members: (initial.members ?? []).map((m) => ({ ...m })),
    invitations: (initial.invitations ?? []).map((i) => ({ ...i })),
  };
  const handlers: Record<string, Handler> = {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET ${eventPath}`]: () => ({ status: 200, body: eventOf(state) }),
    [`GET ${membersPath}`]: () =>
      state.failList
        ? apiError(500, 'INTERNAL_ERROR')
        : { status: 200, body: { members: state.members, invitations: state.invitations } },
    [`POST ${invitationsPath}`]: async (request) => {
      if (state.holdInvite) await state.holdInvite;
      if (state.failInvite) return apiError(500, 'INTERNAL_ERROR');
      const body = request.postDataJSON() as { email: string; permissions: string[] };
      if (body.email === OWNER_EMAIL) return apiError(409, 'EVENT_INVITATION_OWNER');
      if (state.members.some((m) => m.email === body.email && m.status === 'revoked')) {
        return apiError(409, 'EVENT_MEMBER_REVOKED');
      }
      if (state.limitReached) return apiError(429, 'EVENT_INVITATION_LIMIT_REACHED');
      state.created += 1;
      const invitation = {
        id: invitationId(state.created),
        email: body.email,
        permissions: body.permissions,
        expiresAt: '2026-12-13T10:04:00+07:00',
        // Như api thật: lời mời vừa tạo, job gửi email chưa chạy.
        createdAt: new Date().toISOString(),
        emailSentAt: null,
      };
      state.invitations = [invitation, ...state.invitations.filter((i) => i.email !== body.email)];
      return { status: 201, body: invitation };
    },
  };
  // Route theo từng thành viên / lời mời có lúc mở trang (kể cả sau đó bị gỡ khỏi `state`: → 404).
  for (const { id } of state.members) {
    handlers[`PATCH ${membersPath}/${id}`] = (request): Reply => {
      if (state.failAction) return apiError(500, 'INTERNAL_ERROR');
      const member = state.members.find((m) => m.id === id);
      if (!member) return apiError(404, 'NOT_FOUND');
      if (member.status === 'revoked') return apiError(409, 'EVENT_MEMBER_REVOKED');
      member.permissions = (request.postDataJSON() as { permissions: string[] }).permissions;
      return { status: 204 };
    };
    for (const action of ['revoke', 'restore'] as const) {
      handlers[`POST ${membersPath}/${id}/${action}`] = (): Reply => {
        if (state.failAction) return apiError(500, 'INTERNAL_ERROR');
        const member = state.members.find((m) => m.id === id);
        if (!member) return apiError(404, 'NOT_FOUND');
        if (action === 'restore' && scannerOnly(member.permissions)) {
          if (state.status === 'cancelled') return apiError(409, 'EVENT_CANCELLED');
          if (state.endedManuallyAt) return apiError(409, 'EVENT_ALREADY_ENDED');
        }
        member.status = action === 'revoke' ? 'revoked' : 'active';
        member.left = false;
        return { status: 204 };
      };
    }
  }
  for (const { id } of state.invitations) {
    handlers[`POST ${invitationsPath}/${id}/revoke`] = (): Reply => {
      if (state.failAction) return apiError(500, 'INTERNAL_ERROR');
      if (!state.invitations.some((i) => i.id === id)) return apiError(404, 'NOT_FOUND');
      state.invitations = state.invitations.filter((i) => i.id !== id);
      return { status: 204 };
    };
    handlers[`POST ${invitationsPath}/${id}/resend`] = (): Reply => {
      if (state.resendReply) return state.resendReply;
      const invitation = state.invitations.find((i) => i.id === id);
      if (!invitation) return apiError(404, 'NOT_FOUND');
      if (invitation.emailSentAt !== null) return apiError(409, 'INVITATION_EMAIL_ALREADY_SENT');
      return { status: 204 };
    };
  }
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED, { email: OWNER_EMAIL }) });
  const calls = await mockOrganizerApi(page, handlers);
  return { calls, state };
}

const inviteCard = (page: Page) => page.locator('[data-slot="event-member-invite"]');
const emailField = (page: Page) => inviteCard(page).getByLabel('Email', { exact: true });
const sendButton = (page: Page) => inviteCard(page).getByRole('button', { name: 'Gửi lời mời' });
const bundle = (scope: ReturnType<Page['locator']>, name: string) => scope.getByRole('radio', { name: new RegExp(`^${name}`) });
const memberRows = (page: Page) => page.locator('[data-slot="event-member-row"]');
const invitationRows = (page: Page) => page.locator('[data-slot="event-invitation-row"]');
const invitePosts = (calls: Call[]) => calls.filter((c) => c.method === 'POST' && c.path === invitationsPath);
const resendPosts = (calls: Call[]) => calls.filter((c) => c.method === 'POST' && c.path.endsWith('/resend'));
const emailStatus = (row: ReturnType<Page['locator']>) => row.locator('[data-slot="event-invitation-email-status"]');
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('tab "Thành viên" đứng ngay sau "Check-in"; chưa mời ai → empty-state; form mặc định bộ "Quản lý Sự kiện"', async ({
  page,
}) => {
  await openApi(page);
  await page.goto(membersTab);
  const tabs = page.getByRole('tablist', { name: 'Mục của Sự kiện' }).getByRole('tab');
  await expect(tabs).toHaveText(['Tổng quan', 'Đơn', 'Hạng vé', 'Form mua', 'Check-in', 'Thành viên', 'Cài đặt']);
  await expect(page.getByRole('tab', { name: 'Thành viên' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-slot="event-members-empty"]')).toContainText('Chưa mời ai vào Sự kiện này.');
  await expect(bundle(inviteCard(page), 'Quản lý Sự kiện')).toBeChecked();
  await expect(inviteCard(page).getByRole('group', { name: 'Quyền tùy chọn' })).toHaveCount(0);
});

test('mời bộ "Quản lý Sự kiện": gửi email đã chuẩn hóa và đủ bảy quyền, toast, lời mời hiện trong danh sách không cần tải lại; không gửi lặp', async ({
  page,
}) => {
  let release = () => {};
  const { calls } = await openApi(page, { holdInvite: new Promise<void>((resolve) => (release = resolve)) });
  await page.goto(membersTab);
  await emailField(page).fill('  Moi.Nguoi@Vidu.vn ');
  await sendButton(page).click();
  await expect(sendButton(page)).toHaveAttribute('aria-busy', 'true');
  // Bấm lại khi đang gửi: không có lời gọi thứ hai.
  await sendButton(page).click({ force: true });
  release();
  await expect(page.getByText('Đã tạo lời mời cho moi.nguoi@vidu.vn. Email đang được gửi.')).toBeVisible();
  await expect(page.getByText(/Đã gửi lời mời/)).toHaveCount(0);
  await expect(emailField(page)).toHaveValue('');
  expect(invitePosts(calls).map((c) => c.body)).toEqual([{ email: 'moi.nguoi@vidu.vn', permissions: MANAGER }]);
  const row = invitationRows(page);
  await expect(row).toHaveCount(1);
  await expect(row.locator('[data-slot="event-invitation-email"]')).toHaveText('moi.nguoi@vidu.vn');
  await expect(row).toContainText('Quản lý Sự kiện');
  await expect(row.locator('[data-slot="event-invitation-expires"]')).toHaveText(
    'Hết hạn lúc 10:04 13/12/2026 (giờ Việt Nam)',
  );
});

test('"Tùy chọn": sáu ô kèm mô tả, chưa tích gì thì báo tại nhóm quyền và không gọi api; ô "Soát vé" gửi cả hai quyền checkin', async ({
  page,
}) => {
  const { calls } = await openApi(page);
  await page.goto(membersTab);
  await emailField(page).fill('ctv@vidu.vn');
  await bundle(inviteCard(page), 'Tùy chọn').check();
  const options = inviteCard(page).getByRole('group', { name: 'Quyền tùy chọn' });
  await expect(options.getByRole('checkbox')).toHaveCount(6);
  await expect(options).toContainText('Quét Mã QR vé và tra tay trên Màn quét');
  await sendButton(page).click();
  await expect(inviteCard(page).getByText('Chọn ít nhất một quyền.')).toBeVisible();
  expect(invitePosts(calls)).toHaveLength(0);

  await options.getByRole('checkbox', { name: 'Soát vé' }).check();
  await options.getByRole('checkbox', { name: 'Xem Đơn' }).check();
  await expect(inviteCard(page).getByText('Chọn ít nhất một quyền.')).toHaveCount(0);
  await sendButton(page).click();
  await expect(page.getByText('Đã tạo lời mời cho ctv@vidu.vn. Email đang được gửi.')).toBeVisible();
  expect(invitePosts(calls).map((c) => c.body)).toEqual([
    { email: 'ctv@vidu.vn', permissions: ['orders.view', 'checkin.scan', 'checkin.lookup'] },
  ]);
  await expect(invitationRows(page).first()).toContainText('Xem Đơn');
  await expect(invitationRows(page).first()).toContainText('Soát vé');
});

test('lỗi email hiện tại ô: bỏ trống, sai dạng (không gọi api), email của Owner, người đang bị thu hồi', async ({ page }) => {
  const revoked: Member = { ...BINH, status: 'revoked' };
  const { calls } = await openApi(page, { members: [revoked] });
  await page.goto(membersTab);
  await sendButton(page).click();
  await expect(inviteCard(page).getByText('Nhập email người bạn muốn mời.')).toBeVisible();
  await emailField(page).fill('khong-phai-email');
  await sendButton(page).click();
  await expect(inviteCard(page).getByText('Email chưa đúng định dạng.')).toBeVisible();
  await expect(emailField(page)).toHaveAttribute('aria-invalid', 'true');
  expect(invitePosts(calls)).toHaveLength(0);

  await emailField(page).fill(OWNER_EMAIL);
  await sendButton(page).click();
  await expect(inviteCard(page).getByText('Đây là email của Owner. Owner đã có mọi quyền ở Sự kiện.')).toBeVisible();
  await expect(inviteCard(page).locator('[data-slot="status-banner"]')).toHaveCount(0);

  await emailField(page).fill(BINH.email!);
  await sendButton(page).click();
  await expect(inviteCard(page).getByText(/Người này đã bị thu hồi ở Sự kiện\. Dùng "Khôi phục"/)).toBeVisible();
  await expect(invitationRows(page)).toHaveCount(0);
});

test('quá hạn mức → banner cảnh báo với câu của api; lỗi 500 → banner lỗi kèm "Thử lại" gửi lại được', async ({ page }) => {
  const { calls, state } = await openApi(page, { limitReached: true });
  await page.goto(membersTab);
  await emailField(page).fill('a@vidu.vn');
  await sendButton(page).click();
  const banner = inviteCard(page).locator('[data-slot="status-banner"]');
  await expect(banner).toHaveAttribute('data-tone', 'warning');
  await expect(banner).toContainText('Đã đạt giới hạn lời mời');

  state.limitReached = false;
  state.failInvite = true;
  await sendButton(page).click();
  await expect(banner).toHaveAttribute('data-tone', 'danger');
  await expect(banner).toContainText('Chưa gửi được lời mời');
  state.failInvite = false;
  await banner.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByText('Đã tạo lời mời cho a@vidu.vn. Email đang được gửi.')).toBeVisible();
  await expect(banner).toHaveCount(0);
  expect(invitePosts(calls)).toHaveLength(3);
});

test('danh sách: tên, email, quyền, cách vào, lúc nhận theo giờ Việt Nam, trạng thái; dòng thu hồi không có "Sửa quyền"', async ({
  page,
}) => {
  await openApi(page, { members: [BINH, CUONG], invitations: [PENDING] });
  await page.goto(membersTab);
  await expect(memberRows(page)).toHaveCount(2);
  const first = memberRows(page).nth(0);
  await expect(first.locator('[data-slot="event-member-name"]')).toHaveText('Trần Thị Bình');
  await expect(first.locator('[data-slot="event-member-contact"]')).toHaveText('binh@vidu.vn');
  await expect(first.locator('[data-slot="member-permissions-list"]')).toHaveText('Quản lý Sự kiện');
  await expect(first.locator('[data-slot="event-member-joined"]')).toHaveText('Lời mời email · Nhận lúc 10:04 01/12/2026');
  await expect(first.getByText('Đang hoạt động')).toBeVisible();
  await expect(first.getByRole('button', { name: 'Sửa quyền Trần Thị Bình' })).toBeVisible();
  await expect(first.getByRole('button', { name: 'Thu hồi Trần Thị Bình' })).toBeVisible();

  const second = memberRows(page).nth(1);
  await expect(second.locator('[data-slot="event-member-name"]')).toHaveText('0912345678');
  await expect(second.locator('[data-slot="event-member-joined"]')).toContainText('Link soát vé');
  await expect(second.getByText('Đã thu hồi')).toBeVisible();
  await expect(second.getByRole('button', { name: /Sửa quyền/ })).toHaveCount(0);
  await expect(second.getByRole('button', { name: 'Khôi phục 0912345678' })).toBeEnabled();
  await expect(invitationRows(page)).toHaveCount(1);

  // Story 10.5-b: dòng do chính thành viên tự rời hiện "Đã rời" (không phải "Đã thu hồi"), vẫn "Khôi phục" được.
  await openApi(page, { members: [BINH, { ...CUONG, left: true }] });
  await page.reload();
  const leftRow = memberRows(page).nth(1);
  await expect(leftRow.getByText('Đã rời', { exact: true })).toBeVisible();
  await expect(leftRow.getByText('Đã thu hồi')).toHaveCount(0);
  await expect(leftRow.getByRole('button', { name: 'Khôi phục 0912345678' })).toBeEnabled();
  await expect(page.locator('[data-slot="event-members-empty"]')).toHaveCount(0);
});

test('"Sửa quyền": hộp mở với tập quyền đang có; bỏ "Sửa Sự kiện" thì cảnh báo Google Sheets; lưu → PATCH, toast, hàng cập nhật', async ({
  page,
}) => {
  const { calls } = await openApi(page, { members: [BINH] });
  await page.goto(membersTab);
  await memberRows(page).first().getByRole('button', { name: 'Sửa quyền Trần Thị Bình' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Sửa quyền của Trần Thị Bình' })).toBeVisible();
  await expect(bundle(dialog, 'Quản lý Sự kiện')).toBeChecked();
  await bundle(dialog, 'Tùy chọn').check();
  const options = dialog.getByRole('group', { name: 'Quyền tùy chọn' });
  for (const box of await options.getByRole('checkbox').all()) await expect(box).toBeChecked();
  await expect(dialog.locator('[data-slot="member-loses-edit"]')).toHaveCount(0);
  await options.getByRole('checkbox', { name: 'Sửa Sự kiện' }).uncheck();
  await options.getByRole('checkbox', { name: 'Vòng đời Sự kiện' }).uncheck();
  await expect(dialog.locator('[data-slot="member-loses-edit"]')).toContainText('Google Sheets');
  await dialog.getByRole('button', { name: 'Lưu quyền' }).click();
  await expect(page.getByText('Đã cập nhật quyền của Trần Thị Bình.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const patches = calls.filter((c) => c.method === 'PATCH');
  expect(patches.map((c) => c.body)).toEqual([
    { permissions: ['orders.view', 'review_queue.handle', 'checkers.manage', 'checkin.scan', 'checkin.lookup'] },
  ]);
  const badges = memberRows(page).first().locator('[data-slot="member-permissions-list"]');
  await expect(badges).toContainText('Xem Đơn');
  await expect(badges).not.toContainText('Sửa Sự kiện');
});

test('"Sửa quyền": bỏ hết quyền → báo trong hộp, không gọi api; không đổi gì → chỉ đóng; thành viên vừa bị thu hồi (409) → toast và tải lại', async ({
  page,
}) => {
  const { calls, state } = await openApi(page, { members: [BINH] });
  await page.goto(membersTab);
  const edit = memberRows(page).first().getByRole('button', { name: 'Sửa quyền Trần Thị Bình' });
  await edit.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Lưu quyền' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);

  await edit.click();
  await bundle(dialog, 'Tùy chọn').check();
  for (const box of await dialog.getByRole('checkbox').all()) await box.uncheck();
  await dialog.getByRole('button', { name: 'Lưu quyền' }).click();
  await expect(dialog.getByText('Chọn ít nhất một quyền.')).toBeVisible();
  expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);

  // Người khác vừa thu hồi thành viên này.
  state.members[0]!.status = 'revoked';
  await bundle(dialog, 'Soát vé').check();
  await dialog.getByRole('button', { name: 'Lưu quyền' }).click();
  await expect(page.getByText(/Thành viên này đã bị thu hồi\. Khôi phục trước khi sửa quyền/)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(memberRows(page).first().getByText('Đã thu hồi')).toBeVisible();
});

test('"Thu hồi" hỏi trước, nêu hậu quả kể cả Google Sheets → hàng thành "Đã thu hồi" có "Khôi phục"; "Khôi phục" đưa về "Đang hoạt động" với quyền cũ', async ({
  page,
}) => {
  const { calls } = await openApi(page, { members: [BINH] });
  await page.goto(membersTab);
  const row = memberRows(page).first();
  await row.getByRole('button', { name: 'Thu hồi Trần Thị Bình' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Thu hồi quyền của Trần Thị Bình?' })).toBeVisible();
  await expect(dialog).toContainText('Kết nối Google Sheets người này đã tạo cho Sự kiện sẽ dừng đồng bộ');
  await dialog.getByRole('button', { name: 'Thu hồi', exact: true }).click();
  await expect(page.getByText('Đã thu hồi quyền của Trần Thị Bình.')).toBeVisible();
  await expect(row.getByText('Đã thu hồi')).toBeVisible();
  await expect(row.getByRole('button', { name: /Sửa quyền/ })).toHaveCount(0);

  await row.getByRole('button', { name: 'Khôi phục Trần Thị Bình' }).click();
  await expect(dialog.getByRole('heading', { name: 'Khôi phục quyền cho Trần Thị Bình?' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Khôi phục', exact: true }).click();
  await expect(page.getByText('Đã khôi phục quyền cho Trần Thị Bình.')).toBeVisible();
  await expect(row.getByText('Đang hoạt động')).toBeVisible();
  await expect(row.locator('[data-slot="member-permissions-list"]')).toHaveText('Quản lý Sự kiện');
  expect(calls.filter((c) => c.method === 'POST').map((c) => c.path)).toEqual([
    `${membersPath}/${BINH.id}/revoke`,
    `${membersPath}/${BINH.id}/restore`,
  ]);
});

test('thu hồi lỗi 500 → báo trong hộp, bấm lại được; thành viên không còn (404) → đóng hộp, toast, tải lại danh sách', async ({
  page,
}) => {
  const { state } = await openApi(page, { members: [BINH], failAction: true });
  await page.goto(membersTab);
  await memberRows(page).first().getByRole('button', { name: 'Thu hồi Trần Thị Bình' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Thu hồi', exact: true }).click();
  await expect(dialog.getByText('Chưa thu hồi được')).toBeVisible();

  state.failAction = false;
  state.members = [];
  await dialog.getByRole('button', { name: 'Thu hồi', exact: true }).click();
  await expect(page.getByText('Thành viên này không còn trong Sự kiện. Đã tải lại danh sách.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[data-slot="event-members-empty"]')).toBeVisible();
});

test('Sự kiện đã hủy: "Khôi phục" dòng chỉ có quyền Soát vé tắt kèm lý do; dòng có quyền khác vẫn khôi phục được', async ({
  page,
}) => {
  const revokedManager: Member = { ...BINH, status: 'revoked' };
  await openApi(page, { status: 'cancelled', members: [revokedManager, CUONG] });
  await page.goto(membersTab);
  await expect(memberRows(page).nth(1).getByRole('button', { name: 'Khôi phục 0912345678' })).toBeDisabled();
  await expect(memberRows(page).nth(1)).toContainText('Sự kiện đã hủy');
  await memberRows(page).nth(0).getByRole('button', { name: 'Khôi phục Trần Thị Bình' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Khôi phục', exact: true }).click();
  await expect(page.getByText('Đã khôi phục quyền cho Trần Thị Bình.')).toBeVisible();
});

test('"Thu hồi lời mời": hỏi trước → lời mời biến khỏi danh sách; lời mời vừa được nhận (404) → toast và tải lại', async ({
  page,
}) => {
  const other: Invitation = { ...PENDING, id: invitationId(91), email: 'khac@vidu.vn' };
  const { state } = await openApi(page, { invitations: [PENDING, other] });
  await page.goto(membersTab);
  await expect(invitationRows(page)).toHaveCount(2);
  await invitationRows(page).nth(0).getByRole('button', { name: 'Thu hồi lời mời cho@vidu.vn' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Link trong email đã gửi tới cho@vidu.vn sẽ không dùng được nữa.');
  await dialog.getByRole('button', { name: 'Thu hồi lời mời', exact: true }).click();
  await expect(page.getByText('Đã thu hồi lời mời gửi tới cho@vidu.vn.')).toBeVisible();
  await expect(invitationRows(page)).toHaveCount(1);

  // Lời mời còn lại vừa được nhận ở nơi khác: thành thành viên.
  state.invitations = [];
  state.members = [{ ...BINH, email: 'khac@vidu.vn', name: null }];
  await invitationRows(page).first().getByRole('button', { name: 'Thu hồi lời mời khac@vidu.vn' }).click();
  await dialog.getByRole('button', { name: 'Thu hồi lời mời', exact: true }).click();
  await expect(page.getByText('Lời mời này đã được nhận hoặc không còn. Đã tải lại danh sách.')).toBeVisible();
  await expect(invitationRows(page)).toHaveCount(0);
  await expect(memberRows(page)).toHaveCount(1);
});

// Story 10.5-c: trạng thái gửi email của lời mời đang chờ và "Gửi lại".
test('lời mời vừa tạo: "Đang gửi email…", không có "Gửi lại"; email gửi xong thì hàng tự về như cũ (không cần tải lại trang)', async ({
  page,
}) => {
  const { state } = await openApi(page);
  await page.goto(membersTab);
  await emailField(page).fill('moi@vidu.vn');
  await sendButton(page).click();
  const row = invitationRows(page).filter({ hasText: 'moi@vidu.vn' });
  await expect(emailStatus(row)).toHaveText('Đang gửi email…');
  await expect(emailStatus(row)).toHaveAttribute('data-state', 'sending');
  await expect(row.getByRole('button', { name: /^Gửi lại/ })).toHaveCount(0);
  await expect(row.getByRole('button', { name: /^Thu hồi lời mời/ })).toBeVisible();

  // Worker gửi xong: lần tự tải lại kế tiếp thấy `emailSentAt`, dòng trạng thái biến mất.
  state.invitations = state.invitations.map((i) => ({ ...i, emailSentAt: new Date().toISOString() }));
  await expect(emailStatus(row)).toHaveCount(0, { timeout: 15_000 });
  await expect(row.getByRole('button', { name: /^Gửi lại/ })).toHaveCount(0);
});

test('lời mời vừa tạo mà email mãi chưa gửi được: sau 2 phút hàng tự chuyển từ "Đang gửi email…" sang "Chưa gửi được email." kèm "Gửi lại" (không cần tải lại trang)', async ({
  page,
}) => {
  // Đồng hồ của trang do test điều khiển, bắt đầu ở giờ thật (API giả đặt `createdAt` theo giờ thật).
  await page.clock.install({ time: new Date() });
  await openApi(page);
  await page.goto(membersTab);
  await emailField(page).fill('cho-lau@vidu.vn');
  await sendButton(page).click();
  const row = invitationRows(page).filter({ hasText: 'cho-lau@vidu.vn' });
  await expect(emailStatus(row)).toHaveText('Đang gửi email…');

  // Còn trong 2 phút: vẫn đang gửi.
  await page.clock.fastForward(90_000);
  await expect(emailStatus(row)).toHaveText('Đang gửi email…');
  await expect(row.getByRole('button', { name: /^Gửi lại/ })).toHaveCount(0);

  // Quá 2 phút kể từ lúc tạo.
  await page.clock.fastForward(40_000);
  await expect(emailStatus(row)).toHaveText('Chưa gửi được email.');
  await expect(row.getByRole('button', { name: 'Gửi lại email mời cho-lau@vidu.vn' })).toBeVisible();
});

test('lời mời chưa gửi được email: "Chưa gửi được email." kèm "Gửi lại" → POST resend, toast, hàng thành "Đang gửi email…"; lời mời đã gửi không có "Gửi lại"', async ({
  page,
}) => {
  const { calls } = await openApi(page, { invitations: [UNSENT, PENDING] });
  await page.goto(membersTab);
  const unsent = invitationRows(page).filter({ hasText: UNSENT.email });
  const sent = invitationRows(page).filter({ hasText: PENDING.email });
  await expect(emailStatus(unsent)).toHaveText('Chưa gửi được email.');
  await expect(emailStatus(unsent)).toHaveAttribute('data-state', 'failed');
  // Lời mời đã gửi: như trước, không dòng trạng thái, không "Gửi lại".
  await expect(emailStatus(sent)).toHaveCount(0);
  await expect(sent.getByRole('button', { name: /^Gửi lại/ })).toHaveCount(0);

  await expect(emailStatus(unsent)).toHaveAttribute('aria-live', 'polite');
  await unsent.getByRole('button', { name: `Gửi lại email mời ${UNSENT.email}` }).click();
  await expect(page.getByText('Đang gửi lại email mời.')).toBeVisible();
  await expect(emailStatus(unsent)).toHaveText('Đang gửi email…');
  await expect(unsent.getByRole('button', { name: /^Gửi lại/ })).toHaveCount(0);
  expect(resendPosts(calls).map((c) => c.path)).toEqual([`${invitationsPath}/${UNSENT.id}/resend`]);
  // Không tạo lời mời mới: vẫn hai hàng, không có POST mời nào.
  await expect(invitationRows(page)).toHaveCount(2);
  expect(invitePosts(calls)).toHaveLength(0);
});

test('"Gửi lại": email vừa được gửi ở nơi khác (409) → toast, tải lại, hết "Gửi lại"; lời mời không còn (404) → toast và tải lại; lỗi 500 → báo lỗi, bấm lại được', async ({
  page,
}) => {
  const other: Invitation = { ...UNSENT, id: invitationId(93), email: 'khac@vidu.vn' };
  const third: Invitation = { ...UNSENT, id: invitationId(94), email: 'ba@vidu.vn' };
  const { calls, state } = await openApi(page, { invitations: [UNSENT, other, third] });
  await page.goto(membersTab);
  const row = (email: string) => invitationRows(page).filter({ hasText: email });
  // Trang đã tải danh sách (ba lời mời chưa gửi được email) trước khi dữ liệu ở server đổi.
  await expect(invitationRows(page).getByRole('button', { name: /^Gửi lại/ })).toHaveCount(3);

  // Job cũ vừa gửi xong: api từ chối, trang tải lại và thấy email đã gửi.
  state.invitations = state.invitations.map((i) => (i.id === UNSENT.id ? { ...i, emailSentAt: '2026-12-06T11:00:00+07:00' } : i));
  await row(UNSENT.email).getByRole('button', { name: /^Gửi lại/ }).click();
  await expect(page.getByText('Email mời đã được gửi. Đã tải lại.')).toBeVisible();
  await expect(emailStatus(row(UNSENT.email))).toHaveCount(0);
  await expect(row(UNSENT.email).getByRole('button', { name: /^Gửi lại/ })).toHaveCount(0);

  // Lời mời vừa được thu hồi ở nơi khác.
  state.invitations = state.invitations.filter((i) => i.id !== other.id);
  await row(other.email).getByRole('button', { name: /^Gửi lại/ }).click();
  await expect(page.getByText('Lời mời này đã được nhận hoặc không còn. Đã tải lại.')).toBeVisible();
  await expect(row(other.email)).toHaveCount(0);

  // Lỗi máy chủ: báo lỗi, hàng giữ nguyên, bấm lại được.
  state.resendReply = apiError(500, 'INTERNAL_ERROR');
  await row(third.email).getByRole('button', { name: /^Gửi lại/ }).click();
  await expect(page.getByText('Chưa gửi lại được email mời')).toBeVisible();
  await expect(emailStatus(row(third.email))).toHaveText('Chưa gửi được email.');
  state.resendReply = undefined;
  await row(third.email).getByRole('button', { name: /^Gửi lại/ }).click();
  await expect(page.getByText('Đang gửi lại email mời.')).toBeVisible();
  expect(resendPosts(calls)).toHaveLength(4);
});

test('đang gửi lại một lời mời: nút "Gửi lại" của hàng khác tắt cho tới khi lệnh xong', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const other: Invitation = { ...UNSENT, id: invitationId(95), email: 'hang-khac@vidu.vn' };
  const { calls } = await openApi(page, { invitations: [UNSENT, other] });
  // Giữ lệnh gửi lại của hàng đầu chưa trả lời.
  await page.route(`**/v1${invitationsPath}/${UNSENT.id}/resend`, async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto(membersTab);
  const row = (email: string) => invitationRows(page).filter({ hasText: email });
  await row(UNSENT.email).getByRole('button', { name: /^Gửi lại/ }).click();
  await expect(row(UNSENT.email).getByRole('button', { name: /^Gửi lại/ })).toHaveAttribute('aria-busy', 'true');
  await expect(row(other.email).getByRole('button', { name: /^Gửi lại/ })).toBeDisabled();
  release();
  await expect(page.getByText('Đang gửi lại email mời.')).toBeVisible();
  await expect(row(other.email).getByRole('button', { name: /^Gửi lại/ })).toBeEnabled();
  expect(resendPosts(calls)).toHaveLength(1);
});

test('danh sách tải lỗi → banner kèm "Thử lại"; form mời vẫn dùng được', async ({ page }) => {
  const { state } = await openApi(page, { members: [BINH], failList: true });
  await page.goto(membersTab);
  const banner = page.locator('[data-slot="status-banner"]').filter({ hasText: 'Chưa tải được danh sách thành viên' });
  await expect(banner).toBeVisible();
  await expect(sendButton(page)).toBeEnabled();
  state.failList = false;
  await banner.getByRole('button', { name: 'Thử lại' }).click();
  await expect(memberRows(page)).toHaveCount(1);
});

test('320px: form mời với "Tùy chọn", hàng thành viên và lời mời email dài không làm cuộn ngang; nút nằm trọn trong màn', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 667 });
  const long: Member = {
    ...BINH,
    name: 'Nguyễn Thị Phương Thảo Hoàng Lê Minh Châu',
    email: 'nguyen.thi.phuong.thao.hoang.le.minh.chau.2026@congty-to-chuc-su-kien-rat-dai.vn',
    permissions: ['event.edit', 'orders.view', 'review_queue.handle', 'checkers.manage', 'checkin.scan', 'checkin.lookup'],
  };
  // Lời mời chưa gửi được email (Story 10.5-c): hàng có thêm dòng trạng thái và nút "Gửi lại".
  await openApi(page, { members: [long, CUONG], invitations: [{ ...UNSENT, email: long.email!, permissions: long.permissions }] });
  await page.goto(membersTab);
  await bundle(inviteCard(page), 'Tùy chọn').check();
  await expect(memberRows(page)).toHaveCount(2);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  for (const button of [
    memberRows(page).first().getByRole('button', { name: /^Thu hồi/ }),
    memberRows(page).first().getByRole('button', { name: /^Sửa quyền/ }),
    invitationRows(page).first().getByRole('button', { name: /^Thu hồi lời mời/ }),
    invitationRows(page).first().getByRole('button', { name: /^Gửi lại/ }),
  ]) {
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.height).toBeGreaterThanOrEqual(24);
  }
  // Hộp "Sửa quyền" cũng không tràn.
  await memberRows(page).first().getByRole('button', { name: /^Sửa quyền/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
