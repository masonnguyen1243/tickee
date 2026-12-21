import type { Locator, Page, Request } from '@playwright/test';

import { computed, PAINT_PROPS, systemColor } from './contrast';
import { expect, test } from './fixtures';
import { apiError, me, mockIdentityApi, PASSWORD, WEB_ORIGIN, type Call, type Handler } from './identity-mock';
import { fakeEventSource } from './live-mock';
import {
  memberships, mockOrganizerApi,
  organization,
  ORG_ID,
  ORG_LIVE_URL,
  PAYMENT_SERVICE_NOTICE,
  statusNotice,
} from './organizer-mock';

/*
 * Trang Tài khoản nhận tiền: BTC liên kết tài khoản ngân hàng nhận tiền trong một cửa sổ của nhà cung cấp thanh toán
 * (SDK Bank Link), đặt mặc định và hủy liên kết. API giả có trạng thái như api thật; SDK giả (`/fake-bank-link/sdk.js`,
 * phục vụ bằng `page.route`) gọi các callback theo `window.__bankLink.outcome`: `success` (kèm số VA) · `failed` ·
 * `closed` · `hold` (giữ cửa sổ mở tới khi test gọi `window.__bankLink.release`). `state.banks` là các tài khoản mà
 * nhà cung cấp biết: `POST …/sync` chỉ nhận VA có ở đó (như api: VA lạ → `PAYOUT_ACCOUNT_UNAVAILABLE`).
 *
 * Story 2.13-a: với `reauth`, hủy liên kết và đặt mặc định đòi header `x-reauth-token` (thiếu hay đã dùng →
 * `REAUTH_REQUIRED`), cấp bởi `/identity/reauth` giả: mã đúng là `123456`.
 *
 * Story 4.2-b: `paymentService` của tổng quan đọc từ `state.paymentService`; `notices` thêm banner của lý do ngắt;
 * "Kiểm tra lại" (`POST …/payment-service/check`) trả lần lượt `checkReplies` (mặc định: vẫn ngắt / không ngắt). Giờ
 * hiển thị theo giờ Việt Nam: các ca này chạy trình duyệt múi giờ New York.
 *
 * Story 4.2-d: như api, lý do `payout_account_not_allowed` tắt khi đặt tài khoản khác làm mặc định hoặc hủy tài khoản
 * mặc định; lý do khác không bị đổi mặc định tắt.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const PAGE_PATH = `/btc/${ORG_ID}/tai-khoan-nhan-tien`;
const SDK_PATH = '/fake-bank-link/sdk.js';
const SESSION_URL = 'https://bank-link.example/session/abc';
const NOT_LINKED_TITLE = 'Chưa liên kết tài khoản nhận tiền';

type Option = {
  vaAccountNumber: string;
  bankBin: string;
  bankName: string;
  accountType: string;
  accountLast4: string;
  accountName: string;
};
type PaymentService = { status: string; reason: string | null; since: string | null; checkedAt: string | null };
/** Một lần "Kiểm tra lại" của API giả: kết quả (và số giây chờ), hoặc lỗi HTTP. */
type CheckReply = { outcome: string; retryAfterSeconds?: number } | { error: number };
type Account = Option & { id: string; isDefault: boolean; blocked: boolean; linkedAt: string };
type Merchant = 'phone_required' | 'pending' | 'ready' | 'conflict';
/** Kết quả của cửa sổ liên kết giả. */
type Outcome = { kind: 'success'; va: string; bankName: string } | { kind: 'failed' | 'closed' | 'hold' };

const MB: Option = {
  vaAccountNumber: '9600004321',
  bankBin: '970422',
  bankName: 'MB Bank',
  accountType: 'personal-account',
  accountLast4: '4321',
  accountName: 'CLB CO VUA QUAN 3',
};
const VIETIN: Option = {
  vaAccountNumber: '9600008765',
  bankBin: '970415',
  bankName: 'VietinBank',
  accountType: 'personal-account',
  accountLast4: '8765',
  accountName: 'NGUYEN VAN AN',
};
const ACB: Option = { ...MB, vaAccountNumber: '9600002222', bankBin: '970416', bankName: 'ACB', accountLast4: '2222' };
const BANKS = [MB, VIETIN, ACB];

/** Id của tài khoản liên kết thứ `n` (mock đăng ký sẵn route hủy liên kết / đặt mặc định cho các id này). */
const accountId = (n: number) => `019a3b2c-03${String(n).padStart(2, '0')}-7abc-8def-0123456789ab`;
const ACCOUNT_IDS = Array.from({ length: 8 }, (_, n) => accountId(n));

const linkedAccount = (option: Option, n = 0, isDefault = n === 0): Account => ({
  ...option,
  id: accountId(n),
  isDefault,
  blocked: option.bankBin === '970415',
  linkedAt: `2026-11-03T03:${String(5 + n).padStart(2, '0')}:00.000Z`,
});

type State = {
  merchant: Merchant;
  /** Tài khoản nhận tiền hiện hành, theo thứ tự liên kết. */
  accounts: Account[];
  /** Tài khoản của BTC mà nhà cung cấp biết (kết quả của `sync` đọc từ đây). */
  banks: Option[];
  /** Script của SDK giả phục vụ được (mặc định có); `false` → 404. */
  scriptOk: boolean;
  /** Số lần `sync` kế tiếp trả `PAYMENT_PROVIDER_UNAVAILABLE`. */
  syncProviderFailures: number;
  /** VA nhà cung cấp vừa ghi nhận cho BTC: `sync` không kèm số VA kích hoạt các VA này (như api tự tìm tài khoản vừa liên kết). */
  recentVas: string[];
  /** Số điện thoại đã có BTC khác dùng (dạng `0xxxxxxxxx`). */
  takenPhones: string[];
  /** Số đã là số đăng nhập của tài khoản khác (`PHONE_IN_USE`). */
  loginPhones: string[];
  /** Đổi số liên hệ đòi xác nhận lại (như api khi số đổi cũng đổi số đăng nhập của Owner); mặc định có. */
  phoneNeedsReauth: boolean;
  /** Trạng thái merchant sau khi lưu số điện thoại thành công. */
  merchantAfterPhone: Merchant;
  /** Hủy liên kết (đã qua xác nhận lại) lỗi hệ thống 503. */
  unlinkFailure: boolean;
  /** Dịch vụ thanh toán của BTC (Story 4.2). */
  paymentService: PaymentService;
  /** Các lần "Kiểm tra lại" kế tiếp. */
  checkReplies: CheckReply[];
  /** "Kiểm tra lại" chờ chừng này ms trước khi trả lời (kiểm spinner, chặn bấm lặp). */
  checkDelayMs: number;
  /** Danh sách Sự kiện của BTC (`GET …/events`): chỉ các trường hộp xác nhận hủy liên kết dùng. */
  events: { id: string; name: string; status: string; payoutAccountId: string | null }[];
};

const ACTIVE_SERVICE: PaymentService = { status: 'active', reason: null, since: null, checkedAt: null };
/** 13/11/2026 10:04 giờ Việt Nam. */
const SUSPENDED_SINCE = '2026-11-13T03:04:00.000Z';
/** 13/11/2026 10:20 giờ Việt Nam: lần "Kiểm tra lại" của API giả. */
const CHECKED_AT = '2026-11-13T03:20:00.000Z';
const suspended = (reason: string, checkedAt: string | null = null): PaymentService => ({
  status: 'suspended',
  reason,
  since: SUSPENDED_SINCE,
  checkedAt,
});

/** Mã xác nhận lại (gửi qua email) đúng ở API giả. */

/** Script của SDK giả: `Setup` giữ callback, `Url.Open` ghi URL rồi gọi callback theo `window.__bankLink.outcome`. */
const SDK_SCRIPT = `
(function () {
  var options = null;
  var finish = function (kind) {
    var outcome = window.__bankLink.outcome;
    if (kind === 'success') {
      options.onSuccess({ status: 'success', bankName: outcome.bankName, merchantAccountNumberId: 'm-1', vaAccountNumber: outcome.va, shopId: 's-1' });
    } else if (kind === 'failed') {
      options.onFailed({ status: 'failed', errorCode: 'BANK_REJECTED', errorMessage: 'Ngân hàng từ chối: LỜI-CỦA-SDK' });
    } else {
      options.onCancelled({ status: 'cancelled', errorCode: 'USER_CLOSED' });
    }
    options.onClose();
  };
  window.TingeeBankLink = {
    Setup: function (o) { options = o; window.__bankLink.setups.push(o.theme && o.theme.primaryColor); },
    Url: {
      Open: function (url) {
        window.__bankLink.opened.push(url);
        var kind = window.__bankLink.outcome.kind;
        if (kind === 'hold') window.__bankLink.release = function (next) { finish(next || 'closed'); };
        else setTimeout(function () { finish(kind); }, 30);
      },
    },
  };
})();
`;

async function openPage(
  page: Page,
  {
    initial = {},
    reauth = false,
    outcome = { kind: 'closed' },
    reauthLockedFor = 0,
  }: {
    initial?: Partial<State>;
    /** Thao tác nhạy cảm đòi xác nhận lại (mật khẩu); mặc định không đòi. */
    reauth?: boolean;
    /** Kết quả ban đầu của cửa sổ liên kết giả (đổi giữa chừng bằng `setOutcome`). */
    outcome?: Outcome;
    /** Api giả khóa xác nhận lại (`REAUTH_LOCKED`) trong chừng này giây; 0 = không khóa. */
    reauthLockedFor?: number;
  } = {},
) {
  const state: State = {
    merchant: 'ready',
    accounts: [],
    banks: BANKS,
    scriptOk: true,
    syncProviderFailures: 0,
    recentVas: [],
    takenPhones: [],
    loginPhones: [],
    phoneNeedsReauth: true,
    merchantAfterPhone: 'ready',
    unlinkFailure: false,
    paymentService: ACTIVE_SERVICE,
    checkReplies: [],
    checkDelayMs: 0,
    events: [],
    ...initial,
  };
  let linkedCount = state.accounts.length;
  const overviewOf = () => ({
    merchant: state.merchant,
    accounts: state.accounts,
    paymentService: state.paymentService,
    platformPaused: false,
  });
  /** Banner như `reporting.notices`: lý do ngắt (Token kèm portal), rồi chưa liên kết tài khoản nhận tiền. */
  const noticesOf = () => {
    const notices: ReturnType<typeof statusNotice>[] = [];
    const { status, reason, since } = state.paymentService;
    if (status === 'suspended' && reason) notices.push(statusNotice(PAYMENT_SERVICE_NOTICE[reason]!, { version: `${since}:${reason}` }));
    if (state.accounts.length === 0) notices.push(statusNotice('PAYOUT_ACCOUNT_NOT_LINKED'));
    return notices;
  };
  // Xác nhận lại như api (Story 2.13-a): mỗi token dùng một lần; `reauthHeaders` ghi header của mọi lần gọi thao tác.
  const issued = new Set<string>();
  const reauthHeaders: (string | null)[] = [];
  const reauthGranted = (request: Request, required = reauth) => {
    const token = request.headers()['x-reauth-token'] ?? null;
    reauthHeaders.push(token);
    if (!required) return true;
    if (!token || !issued.has(token)) return false;
    issued.delete(token);
    return true;
  };
  const reauthRequired = () => apiError(403, 'REAUTH_REQUIRED', { method: 'password' });
  /** Như api (`resumeAfterDefaultChanged`): đổi hay hủy tài khoản mặc định tắt cờ khi VA mặc định bị nhà cung cấp từ chối. */
  const defaultChanged = () => {
    if (state.paymentService.reason === 'payout_account_not_allowed') state.paymentService = ACTIVE_SERVICE;
  };
  // Hủy liên kết và đặt mặc định như api: id lạ hoặc đã hủy → 404; hủy tài khoản mặc định thì tài khoản liên kết sớm
  // nhất còn lại thành mặc định.
  const accountRoutes: Record<string, Handler> = {};
  for (const id of ACCOUNT_IDS) {
    accountRoutes[`DELETE /orgs/${ORG_ID}/payout-account/${id}`] = (request) => {
      if (!reauthGranted(request)) return reauthRequired();
      if (state.unlinkFailure) return apiError(503, 'SERVICE_UNAVAILABLE');
      const target = state.accounts.find((a) => a.id === id);
      if (!target) return apiError(404, 'NOT_FOUND');
      state.accounts = state.accounts.filter((a) => a.id !== id);
      if (target.isDefault && state.accounts[0]) state.accounts[0] = { ...state.accounts[0], isDefault: true };
      if (target.isDefault) defaultChanged();
      return { status: 200, body: overviewOf() };
    };
    accountRoutes[`POST /orgs/${ORG_ID}/payout-account/${id}/default`] = (request) => {
      if (!reauthGranted(request)) return reauthRequired();
      const target = state.accounts.find((a) => a.id === id);
      if (!target) return apiError(404, 'NOT_FOUND');
      state.accounts = state.accounts.map((a) => ({ ...a, isDefault: a.id === id }));
      if (!target.isDefault) defaultChanged();
      return { status: 200, body: overviewOf() };
    };
  }

  let grants = 0;
  const identityCalls = await mockIdentityApi(page, {
    'GET /identity/me': () => me(CONSENTED),
    'POST /identity/reauth': (request) => {
      if (reauthLockedFor > 0) return apiError(429, 'REAUTH_LOCKED', { retryAfterSeconds: reauthLockedFor });
      if ((request.postDataJSON() as { password: string }).password !== PASSWORD) {
        return apiError(401, 'INVALID_CREDENTIALS');
      }
      grants += 1;
      const reauthToken = `tok-${grants}`;
      issued.add(reauthToken);
      return { status: 200, body: { reauthToken, expiresAt: '2026-11-08T03:09:00.000Z' } };
    },
  });
  const calls = await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET /orgs/${ORG_ID}/notices`]: () => ({ status: 200, body: noticesOf() }),
    // "Kiểm tra lại" (Story 4.2-b): `resumed` tắt cờ; các kết quả có gọi nhà cung cấp ghi lần kiểm tra.
    [`POST /orgs/${ORG_ID}/payment-service/check`]: async () => {
      if (state.checkDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, state.checkDelayMs));
      const isSuspended = state.paymentService.status === 'suspended';
      const reply = state.checkReplies.shift() ?? { outcome: isSuspended ? 'still_suspended' : 'not_suspended' };
      if ('error' in reply) return apiError(reply.error, 'SERVICE_UNAVAILABLE');
      if (reply.outcome === 'resumed') state.paymentService = { ...ACTIVE_SERVICE, checkedAt: CHECKED_AT };
      else if (reply.outcome === 'not_suspended') state.paymentService = ACTIVE_SERVICE;
      else if (isSuspended && reply.outcome !== 'cooldown') {
        state.paymentService = { ...state.paymentService, checkedAt: CHECKED_AT };
      }
      return {
        status: 200,
        body: {
          state: state.paymentService,
          outcome: reply.outcome,
          retryAfterSeconds: reply.outcome === 'cooldown' ? (reply.retryAfterSeconds ?? 30) : null,
        },
      };
    },
    [`GET /orgs/${ORG_ID}/events`]: () => ({
      status: 200,
      body: state.events.map((e) => ({
        ...e,
        slug: `su-kien-${e.id.slice(-4)}`,
        startsAt: '2026-12-20T19:00:00+07:00',
        endsAt: '2026-12-20T22:00:00+07:00',
        effectiveEndAt: '2026-12-20T22:00:00+07:00',
        imageUrl: null,
      })),
    }),
    [`GET /orgs/${ORG_ID}/payout-account`]: () => ({ status: 200, body: overviewOf() }),
    [`POST /orgs/${ORG_ID}/payout-account/link-session`]: () =>
      state.merchant === 'ready'
        ? { status: 200, body: { url: SESSION_URL, scriptUrl: `${WEB_ORIGIN}${SDK_PATH}` } }
        : apiError(409, 'MERCHANT_NOT_READY'),
    // Như api: chỉ nhận VA có trong danh sách của BTC trên nhà cung cấp; VietinBank bị chặn; liên kết lặp thì giữ nguyên.
    [`POST /orgs/${ORG_ID}/payout-account/sync`]: (request) => {
      const { vaAccountNumber } = request.postDataJSON() as { vaAccountNumber?: string };
      if (state.syncProviderFailures > 0) {
        state.syncProviderFailures -= 1;
        return apiError(503, 'PAYMENT_PROVIDER_UNAVAILABLE');
      }
      // Không kèm số VA: api tự tìm tài khoản vừa liên kết ở nhà cung cấp mà BTC chưa có.
      const wanted =
        vaAccountNumber === undefined
          ? state.recentVas.filter((va) => !state.accounts.some((a) => a.vaAccountNumber === va))
          : [vaAccountNumber];
      const options = wanted.map((va) => state.banks.find((b) => b.vaAccountNumber === va)).filter((b) => b !== undefined);
      if (options.length === 0) return apiError(404, 'PAYOUT_ACCOUNT_UNAVAILABLE');
      const usable = options.filter((b) => b.bankBin !== '970415');
      if (usable.length === 0) return apiError(400, 'BANK_NOT_SUPPORTED');
      for (const option of usable) {
        if (!state.accounts.some((a) => a.vaAccountNumber === option.vaAccountNumber)) {
          state.accounts = [...state.accounts, linkedAccount(option, linkedCount, state.accounts.length === 0)];
          linkedCount += 1;
        }
      }
      return { status: 200, body: overviewOf() };
    },
    [`PUT /orgs/${ORG_ID}/contact-phone`]: (request) => {
      const { contactPhone } = request.postDataJSON() as { contactPhone: string };
      // Như api: số liên hệ cũng là số đăng nhập của Owner, đổi thật thì đòi lần xác nhận lại (dùng một lần).
      if (!reauthGranted(request, state.phoneNeedsReauth)) return reauthRequired();
      if (state.loginPhones.includes(contactPhone)) return apiError(409, 'PHONE_IN_USE');
      if (state.takenPhones.includes(contactPhone)) return apiError(409, 'CONTACT_PHONE_IN_USE');
      state.merchant = state.merchantAfterPhone;
      return organization({ contactPhone });
    },
    ...accountRoutes,
  });

  // SDK giả: script phục vụ bằng `page.route` (đếm số lần tải), cửa sổ giả đọc `window.__bankLink`.
  const scriptLoads: string[] = [];
  await page.route(`**${SDK_PATH}`, (route) => {
    scriptLoads.push(route.request().url());
    return state.scriptOk
      ? route.fulfill({ status: 200, contentType: 'text/javascript', body: SDK_SCRIPT })
      : route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
  });
  await page.addInitScript((initial: Outcome) => {
    (window as unknown as Record<string, unknown>).__bankLink = { outcome: initial, opened: [], setups: [], release: null };
  }, outcome);

  await page.goto(PAGE_PATH);
  await expect(page.getByRole('heading', { name: 'Tài khoản nhận tiền', level: 1 })).toBeVisible();
  return { calls, state, identityCalls, reauthHeaders, issued, scriptLoads };
}

/** Đổi kết quả của cửa sổ liên kết giả cho lần mở kế tiếp. */
const setOutcome = (page: Page, outcome: Outcome) =>
  page.evaluate((next) => {
    (window as unknown as { __bankLink: { outcome: unknown } }).__bankLink.outcome = next;
  }, outcome);
const bankLinkInfo = (page: Page) =>
  page.evaluate(() => {
    const { opened, setups } = (window as unknown as { __bankLink: { opened: string[]; setups: string[] } }).__bankLink;
    return { opened, setups };
  });
/** Đóng cửa sổ giả đang giữ mở (`outcome: hold`) bằng kết quả `kind`. */
const releaseWindow = (page: Page, kind: 'success' | 'failed' | 'closed') =>
  page.evaluate((next) => (window as unknown as { __bankLink: { release: (k: string) => void } }).__bankLink.release(next), kind);

const posts = (calls: Call[], suffix = '') =>
  calls.filter((c) => c.method === 'POST' && c.path === `/orgs/${ORG_ID}/payout-account${suffix}`);
const overviewLoads = (calls: Call[]) =>
  calls.filter((c) => c.method === 'GET' && c.path === `/orgs/${ORG_ID}/payout-account`);
const banners = (page: Page) => page.locator('[data-slot="status-banner-stack"] [data-slot="status-banner"]');
const accountRows = (page: Page) => page.locator('[data-slot="payout-account-row"]');
const accountRow = (page: Page, bankName: string) => accountRows(page).filter({ hasText: bankName });
const unlinkDialog = (page: Page) => page.getByRole('dialog', { name: 'Hủy liên kết tài khoản này?' });
const reauthDialog = (page: Page) => page.getByRole('dialog', { name: 'Xác nhận để tiếp tục' });
/** Qua dialog xác nhận lại: nhập mật khẩu đúng rồi bấm Xác nhận. */
async function passReauth(page: Page) {
  await reauthDialog(page).getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD);
  await reauthDialog(page).getByRole('button', { name: 'Xác nhận', exact: true }).click();
}
const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const linkButton = (page: Page) => page.getByRole('button', { name: 'Liên kết tài khoản ngân hàng' });
const addButton = (page: Page) => page.getByRole('button', { name: 'Thêm tài khoản' });
const INCOMPLETE = 'Liên kết chưa xong.';
const WINDOW_UNAVAILABLE = 'Chưa mở được cửa sổ liên kết. Kiểm tra kết nối rồi thử lại.';
const PROVIDER_DOWN = 'Chưa kết nối được dịch vụ thanh toán. Thử lại sau ít phút.';
/** Chữ không được có trên trang (toàn bộ `main`) khi dịch vụ thanh toán đang hoạt động. */
const FORBIDDEN_TEXT = /Tingee|Client ID|Secret Token|URL IPN|portal/i;
const mainContent = (page: Page) => page.locator('main');

test('trạng thái trống: mô tả, nút liên kết; SDK báo thành công → sync đúng VA, tài khoản và toast, banner mất, nút thành "Thêm tài khoản"', async ({
  page,
}) => {
  const { calls, scriptLoads } = await openPage(page, { outcome: { kind: 'success', va: MB.vaAccountNumber, bankName: 'MB Bank' } });
  await expect(
    page.getByText('Tài khoản ngân hàng nhận tiền bán Vé có phí. Chưa liên kết thì chưa bán được Vé có phí.'),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Đơn mới nhận tiền vào tài khoản mặc định (trừ Sự kiện đã chọn tài khoản riêng). Tickee không giữ tiền của BTC.',
    ),
  ).toBeVisible();
  await expect(page.getByText('BTC chưa liên kết tài khoản ngân hàng nào.')).toBeVisible();
  await expect(banners(page).first()).toContainText(NOT_LINKED_TITLE);
  await expect(addButton(page)).toHaveCount(0);
  expect(scriptLoads).toHaveLength(0);

  await linkButton(page).click();
  await expect(page.getByText('Đã liên kết MB Bank •••• 4321.')).toBeVisible();
  expect(posts(calls, '/link-session')).toHaveLength(1);
  expect(posts(calls, '/sync').map((c) => c.body)).toEqual([{ vaAccountNumber: MB.vaAccountNumber }]);
  // Mỗi dòng hiện mã VA: phân biệt được các dòng cùng ngân hàng, cùng 4 số cuối.
  const va = accountRows(page).first().locator('[data-slot="payout-account-va"]');
  await expect(va).toContainText('Mã VA');
  await expect(va.locator('code')).toHaveText(MB.vaAccountNumber);
  await expect(va.getByRole('button', { name: `Sao chép mã VA ${MB.vaAccountNumber}` })).toBeVisible();
  await expect(accountRows(page)).toHaveCount(1);
  await expect(accountRow(page, 'MB Bank').locator('[data-slot="status-badge"]')).toHaveText('Mặc định');
  await expect(banners(page)).toHaveCount(0);
  await expect(linkButton(page)).toHaveCount(0);
  await expect(addButton(page)).toBeVisible();
  // SDK nhận URL phiên nguyên văn và màu chính hex của Tickee.
  const info = await bankLinkInfo(page);
  expect(info.opened).toEqual([SESSION_URL]);
  expect(info.setups[0]).toMatch(/^#[0-9a-f]{6}$/i);
  // Focus về nút đã mở cửa sổ.
  await expect(addButton(page)).toBeFocused();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  // Thêm tài khoản thứ hai: script chỉ nạp một lần; tài khoản đầu vẫn là mặc định.
  await setOutcome(page, { kind: 'success', va: ACB.vaAccountNumber, bankName: 'ACB' });
  await addButton(page).click();
  await expect(page.getByText('Đã liên kết ACB •••• 2222.')).toBeVisible();
  await expect(accountRows(page)).toHaveCount(2);
  await expect(accountRow(page, 'ACB').locator('[data-slot="status-badge"]')).toHaveCount(0);
  expect(scriptLoads).toHaveLength(1);
  expect(posts(calls, '/sync')).toHaveLength(2);
});

test('đang mở cửa sổ: nút bận (aria-busy), bấm lặp không mở thêm phiên; đóng cửa sổ → "Liên kết chưa xong." + "Thử lại", focus về nút', async ({
  page,
}) => {
  const { calls } = await openPage(page, { outcome: { kind: 'hold' } });
  await linkButton(page).click();
  await expect(linkButton(page)).toHaveAttribute('aria-busy', 'true');
  await expect.poll(async () => (await bankLinkInfo(page)).opened.length).toBe(1);
  await linkButton(page).click({ force: true });

  await releaseWindow(page, 'closed');
  const banner = page.locator('[data-slot="status-banner"]').filter({ hasText: INCOMPLETE });
  await expect(banner).toBeVisible();
  await expect(banner.getByRole('button', { name: 'Thử lại' })).toBeVisible();
  await expect(linkButton(page)).not.toHaveAttribute('aria-busy', 'true');
  await expect(linkButton(page)).toBeFocused();
  // Cửa sổ đóng mà không có số VA: hỏi api một lần xem ngân hàng có vừa ghi nhận tài khoản nào không.
  expect(posts(calls, '/sync').map((c) => c.body)).toEqual([{}]);
  // Chỉ kiểm sau khi cửa sổ đã đóng và kết quả đã hiện: một lần bấm lặp (nếu lọt qua) đã tới api giả.
  expect(posts(calls, '/link-session')).toHaveLength(1);
  expect((await bankLinkInfo(page)).opened).toHaveLength(1);
  // Kết quả báo bằng StatusBanner (role=status): trình đọc màn hình đọc một lần.
  await expect(banner).toHaveAttribute('role', 'status');
});

test('đóng cửa sổ → "Liên kết chưa xong." + "Thử lại"; Thử lại mở lại và liên kết được, thông báo mất', async ({ page }) => {
  const { calls } = await openPage(page, { outcome: { kind: 'closed' } });
  await linkButton(page).click();
  await expect(page.getByText(INCOMPLETE)).toBeVisible();
  await setOutcome(page, { kind: 'success', va: MB.vaAccountNumber, bankName: 'MB Bank' });
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByText('Đã liên kết MB Bank •••• 4321.')).toBeVisible();
  await expect(page.getByText(INCOMPLETE)).toHaveCount(0);
  expect(posts(calls, '/link-session')).toHaveLength(2);
});

test('ngân hàng từ chối: "Liên kết chưa xong." + "Thử lại", không hiện lời của SDK', async ({ page }) => {
  const { calls } = await openPage(page, { outcome: { kind: 'failed' } });
  await linkButton(page).click();
  await expect(page.getByText(INCOMPLETE)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible();
  await expect(page.getByText('LỜI-CỦA-SDK')).toHaveCount(0);
  expect(posts(calls, '/sync').map((c) => c.body)).toEqual([{}]);
});

test('đóng cửa sổ ở màn hình "thành công" (SDK chỉ báo đóng) nhưng ngân hàng đã ghi nhận tài khoản → tài khoản hiện, toast, không báo lỗi', async ({
  page,
}) => {
  const { calls } = await openPage(page, { initial: { recentVas: [MB.vaAccountNumber] }, outcome: { kind: 'closed' } });
  await linkButton(page).click();
  await expect(page.getByText('Đã liên kết tài khoản.')).toBeVisible();
  await expect(accountRows(page)).toHaveCount(1);
  await expect(page.getByText(INCOMPLETE)).toHaveCount(0);
  expect(posts(calls, '/sync').map((c) => c.body)).toEqual([{}]);
  expect(posts(calls, '/link-session')).toHaveLength(1);
});

test('số VA của SDK không khớp danh sách ở ngân hàng: hỏi lại api không kèm số, tài khoản vừa liên kết hiện ra', async ({ page }) => {
  const { calls } = await openPage(page, {
    initial: { recentVas: [ACB.vaAccountNumber] },
    outcome: { kind: 'success', va: '9600009999', bankName: 'Ngân hàng lạ' },
  });
  await linkButton(page).click();
  await expect(page.getByText('Đã liên kết tài khoản.')).toBeVisible();
  await expect(accountRows(page)).toHaveCount(1);
  expect(posts(calls, '/sync').map((c) => c.body)).toEqual([{ vaAccountNumber: '9600009999' }, {}]);
});

test('cửa sổ đóng không có số VA và nhà cung cấp tạm lỗi: "Thử lại" chỉ hỏi lại api, không mở cửa sổ lần nữa', async ({ page }) => {
  const { calls } = await openPage(page, {
    initial: { syncProviderFailures: 1, recentVas: [MB.vaAccountNumber] },
    outcome: { kind: 'closed' },
  });
  await linkButton(page).click();
  await expect(page.getByText(PROVIDER_DOWN)).toBeVisible();
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByText('Đã liên kết tài khoản.')).toBeVisible();
  expect(posts(calls, '/sync').map((c) => c.body)).toEqual([{}, {}]);
  expect(posts(calls, '/link-session')).toHaveLength(1);
  expect((await bankLinkInfo(page)).opened).toHaveLength(1);
});

test('script SDK không tải được (404): báo lỗi tải; "Thử lại" nạp lại script rồi liên kết được', async ({ page }) => {
  const { state, scriptLoads } = await openPage(page, {
    initial: { scriptOk: false },
    outcome: { kind: 'success', va: MB.vaAccountNumber, bankName: 'MB Bank' },
  });
  await linkButton(page).click();
  await expect(page.getByText(WINDOW_UNAVAILABLE)).toBeVisible();
  expect(scriptLoads).toHaveLength(1);
  await expect(linkButton(page)).toBeFocused();

  state.scriptOk = true;
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByText('Đã liên kết MB Bank •••• 4321.')).toBeVisible();
  expect(scriptLoads).toHaveLength(2);
});

test('sync lỗi: VA không xác nhận được → "Liên kết chưa xong."; VietinBank → "Chưa hỗ trợ VietinBank."', async ({ page }) => {
  await openPage(page, { outcome: { kind: 'success', va: '9600009999', bankName: 'Ngân hàng lạ' } });
  await linkButton(page).click();
  await expect(page.getByText(INCOMPLETE)).toBeVisible();
  await expect(accountRows(page)).toHaveCount(0);

  await setOutcome(page, { kind: 'success', va: VIETIN.vaAccountNumber, bankName: 'VietinBank' });
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByText('Chưa hỗ trợ VietinBank.')).toBeVisible();
  await expect(page.getByText(INCOMPLETE)).toHaveCount(0);
  await expect(accountRows(page)).toHaveCount(0);
});

test('sync gặp nhà cung cấp tạm lỗi: báo lỗi; "Thử lại" chỉ đồng bộ lại VA đó, không mở cửa sổ lần nữa', async ({ page }) => {
  const { calls } = await openPage(page, {
    initial: { syncProviderFailures: 1 },
    outcome: { kind: 'success', va: ACB.vaAccountNumber, bankName: 'ACB' },
  });
  await linkButton(page).click();
  await expect(page.getByText(PROVIDER_DOWN)).toBeVisible();
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByText('Đã liên kết ACB •••• 2222.')).toBeVisible();
  expect(posts(calls, '/link-session')).toHaveLength(1);
  expect(posts(calls, '/sync').map((c) => c.body)).toEqual([
    { vaAccountNumber: ACB.vaAccountNumber },
    { vaAccountNumber: ACB.vaAccountNumber },
  ]);
  expect((await bankLinkInfo(page)).opened).toHaveLength(1);
});

test('tạo phiên trả MERCHANT_NOT_READY: đọc lại tổng quan, trang chuyển sang "pending", không báo lỗi khác', async ({ page }) => {
  const { state, calls } = await openPage(page);
  state.merchant = 'pending';
  const before = overviewLoads(calls).length;
  await linkButton(page).click();
  await expect(page.getByText('Chưa mở được tài khoản nhận tiền. Thử lại sau ít phút.')).toBeVisible();
  expect(overviewLoads(calls).length).toBeGreaterThan(before);
  await expect(page.getByText(INCOMPLETE)).toHaveCount(0);
  await expect(linkButton(page)).toHaveCount(0);
  expect(posts(calls, '/sync')).toHaveLength(0);
});

test('phone_required: form một ô; sai dạng báo tại ô không gọi api; số đã có BTC khác dùng báo tại ô; lưu → nút liên kết', async ({
  page,
}) => {
  const { calls, state } = await openPage(page, { initial: { merchant: 'phone_required', takenPhones: ['0912345678'] } });
  await expect(page.getByText('Nhập số điện thoại của BTC để mở tài khoản nhận tiền.')).toBeVisible();
  await expect(linkButton(page)).toHaveCount(0);
  const input = page.getByLabel('Số điện thoại', { exact: true });
  const puts = () => calls.filter((c) => c.method === 'PUT' && c.path === `/orgs/${ORG_ID}/contact-phone`);

  await input.fill('12345');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Số điện thoại gồm 10 số' })).toBeVisible();
  expect(puts()).toHaveLength(0);

  await input.fill('0912 345 678');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await passReauth(page);
  await expect(page.getByText('Số điện thoại này đã được một BTC khác dùng.')).toBeVisible();
  expect(puts().map((c) => c.body)).toEqual([{ contactPhone: '0912345678' }, { contactPhone: '0912345678' }]);

  await input.fill('+84 901 234 567');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await passReauth(page);
  await expect(linkButton(page)).toBeVisible();
  expect(puts().at(-1)!.body).toEqual({ contactPhone: '0901234567' });
  expect(state.merchant).toBe('ready');
  await expect(page.getByText('Nhập số điện thoại của BTC để mở tài khoản nhận tiền.')).toHaveCount(0);
});

test('form số liên hệ: dòng "Số này cũng là số đăng nhập của bạn" dưới ô, gắn vào ô bằng aria-describedby', async ({ page }) => {
  await openPage(page, { initial: { merchant: 'phone_required' } });
  const input = page.getByLabel('Số điện thoại', { exact: true });
  const note = page.locator('[data-slot="contact-phone-login-note"]');
  await expect(note).toHaveText('Số này cũng là số đăng nhập của bạn');
  expect(await input.getAttribute('aria-describedby')).toContain((await note.getAttribute('id'))!);
});

test('đổi số liên hệ cần xác nhận lại: gọi lần đầu không kèm grant, hỏi mật khẩu, rồi gọi lại đúng một lần kèm grant', async ({
  page,
}) => {
  const { calls, state, reauthHeaders, issued } = await openPage(page, { initial: { merchant: 'phone_required' } });
  const puts = () => calls.filter((c) => c.method === 'PUT' && c.path === `/orgs/${ORG_ID}/contact-phone`);
  await page.getByLabel('Số điện thoại', { exact: true }).fill('0901234567');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(reauthDialog(page)).toBeVisible();
  // Chưa lưu gì khi chưa xác nhận.
  expect(state.merchant).toBe('phone_required');
  expect(reauthHeaders).toEqual([null]);
  await passReauth(page);
  await expect(linkButton(page)).toBeVisible();
  expect(puts().map((c) => c.body)).toEqual([{ contactPhone: '0901234567' }, { contactPhone: '0901234567' }]);
  expect(reauthHeaders).toHaveLength(2);
  expect(reauthHeaders[1]).toMatch(/^tok-/);
  // Grant dùng một lần: đã tiêu.
  expect(issued.size).toBe(0);
});

test('đổi số liên hệ: đóng hộp xác nhận thì không lưu, không báo lỗi; mật khẩu sai báo tại hộp, giữ form', async ({ page }) => {
  const { calls, state } = await openPage(page, { initial: { merchant: 'phone_required' } });
  const input = page.getByLabel('Số điện thoại', { exact: true });
  await input.fill('0901234567');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await reauthDialog(page).getByLabel('Mật khẩu', { exact: true }).fill('SaiMatkhau@1');
  await reauthDialog(page).getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(reauthDialog(page).getByText('Mật khẩu chưa đúng.')).toBeVisible();
  await reauthDialog(page).getByRole('button', { name: /Hủy|Đóng/ }).first().click();
  await expect(reauthDialog(page)).toHaveCount(0);
  expect(state.merchant).toBe('phone_required');
  await expect(input).toHaveValue('0901234567');
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
  expect(calls.filter((c) => c.method === 'PUT' && c.path === `/orgs/${ORG_ID}/contact-phone`)).toHaveLength(1);
});

test('đổi số liên hệ khi api trả 200 ngay (không cần xác nhận lại, vd. Owner nhiều BTC): không hiện hộp mật khẩu, không gọi /identity/reauth', async ({
  page,
}) => {
  const { calls, state, identityCalls, reauthHeaders } = await openPage(page, {
    initial: { merchant: 'phone_required', phoneNeedsReauth: false },
  });
  await page.getByLabel('Số điện thoại', { exact: true }).fill('0901234567');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(linkButton(page)).toBeVisible();
  await expect(reauthDialog(page)).toHaveCount(0);
  expect(state.merchant).toBe('ready');
  expect(calls.filter((c) => c.method === 'PUT' && c.path === `/orgs/${ORG_ID}/contact-phone`)).toHaveLength(1);
  expect(reauthHeaders).toEqual([null]);
  expect(identityCalls.filter((c) => c.path === '/identity/reauth')).toHaveLength(0);
});

test('hộp xác nhận lại: mật khẩu không đạt quy tắc đặt mới (abc12345) vẫn được gửi; sai thì xóa ô, bị khóa thì giữ ô', async ({
  page,
}) => {
  const { identityCalls } = await openPage(page, { initial: { merchant: 'phone_required' } });
  await page.getByLabel('Số điện thoại', { exact: true }).fill('0901234567');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  const field = reauthDialog(page).getByLabel('Mật khẩu', { exact: true });
  await field.fill('abc12345');
  await reauthDialog(page).getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(reauthDialog(page).getByText('Mật khẩu chưa đúng.')).toBeVisible();
  expect(identityCalls.filter((c) => c.path === '/identity/reauth').map((c) => c.body)).toEqual([{ password: 'abc12345' }]);
  await expect(field).toHaveValue('');
});

test('hộp xác nhận lại bị khóa (REAUTH_LOCKED): ô mật khẩu được giữ nguyên, không xóa', async ({ page }) => {
  await openPage(page, { initial: { merchant: 'phone_required' }, reauthLockedFor: 900 });
  await page.getByLabel('Số điện thoại', { exact: true }).fill('0901234567');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await passReauth(page);
  await expect(reauthDialog(page).getByText('Bạn đã nhập sai mật khẩu quá nhiều lần. Thử lại sau 15 phút.')).toBeVisible();
  await expect(reauthDialog(page).getByLabel('Mật khẩu', { exact: true })).toHaveValue(PASSWORD);
});

test('số đã là số đăng nhập của tài khoản khác (PHONE_IN_USE): báo tại ô', async ({ page }) => {
  await openPage(page, { initial: { merchant: 'phone_required', loginPhones: ['0933333333'] } });
  await page.getByLabel('Số điện thoại', { exact: true }).fill('0933333333');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await passReauth(page);
  await expect(page.getByText('Số điện thoại này đã có tài khoản khác. Hãy dùng số khác.')).toBeVisible();
});

test('conflict: câu giải thích, form "Đổi số điện thoại", không có nút liên kết; đổi số xong → hết conflict', async ({ page }) => {
  const { calls } = await openPage(page, { initial: { merchant: 'conflict' } });
  await expect(
    page.getByText(
      'Số điện thoại này cần được Tickee kiểm tra. Bạn có thể đổi số điện thoại khác của BTC, hoặc chờ Tickee xác nhận.',
    ),
  ).toBeVisible();
  await expect(linkButton(page)).toHaveCount(0);
  await expect(addButton(page)).toHaveCount(0);
  await page.getByLabel('Đổi số điện thoại', { exact: true }).fill('0987654321');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await passReauth(page);
  await expect(linkButton(page)).toBeVisible();
  expect(calls.filter((c) => c.path === `/orgs/${ORG_ID}/payout-account/link-session`)).toHaveLength(0);
});

test('pending: "Chưa mở được tài khoản nhận tiền…" + "Thử lại" tải lại tổng quan; không có nút liên kết', async ({ page }) => {
  const { state, calls } = await openPage(page, { initial: { merchant: 'pending' } });
  await expect(page.getByText('Chưa mở được tài khoản nhận tiền. Thử lại sau ít phút.')).toBeVisible();
  await expect(linkButton(page)).toHaveCount(0);
  const before = overviewLoads(calls).length;
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect.poll(() => overviewLoads(calls).length).toBe(before + 1);
  await expect(page.getByText('Chưa mở được tài khoản nhận tiền.')).toBeVisible();

  state.merchant = 'ready';
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(linkButton(page)).toBeVisible();
  await expect(page.getByText('Chưa mở được tài khoản nhận tiền.')).toHaveCount(0);
});

test('tài khoản bị chặn: dòng có nhãn "Không nhận được tiền"', async ({ page }) => {
  await openPage(page, { initial: { accounts: [linkedAccount(MB), linkedAccount(VIETIN, 1)] } });
  await expect(accountRow(page, 'VietinBank')).toContainText('Không nhận được tiền');
  await expect(accountRow(page, 'MB Bank')).not.toContainText('Không nhận được tiền');
});

test('trang không còn chữ "Tingee", "Client ID", "Secret Token", "URL IPN", "portal" ở mọi trạng thái (dịch vụ thanh toán hoạt động)', async ({
  page,
}) => {
  const { state } = await openPage(page);
  const check = async (label: string) => {
    await expect(mainContent(page), label).not.toContainText(FORBIDDEN_TEXT);
    await expect(page.locator('[data-slot="payment-service-block"]')).toHaveCount(0);
  };
  await expect(page.getByText('BTC chưa liên kết tài khoản ngân hàng nào.')).toBeVisible();
  await check('trống');

  // Sau lỗi liên kết.
  await linkButton(page).click();
  await expect(page.getByText(INCOMPLETE)).toBeVisible();
  await check('liên kết chưa xong');

  state.accounts = [linkedAccount(MB), linkedAccount(VIETIN, 1, false)];
  for (const merchant of ['phone_required', 'conflict', 'pending', 'ready'] as const) {
    state.merchant = merchant;
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Tài khoản nhận tiền', level: 1 })).toBeVisible();
    await expect(accountRows(page)).toHaveCount(2);
    await check(merchant);
  }
  // Hộp xác nhận hủy liên kết cũng không nhắc nhà cung cấp.
  await accountRow(page, 'MB Bank').getByRole('button', { name: 'Hủy liên kết' }).click();
  await expect(unlinkDialog(page)).toBeVisible();
  await expect(unlinkDialog(page)).not.toContainText(FORBIDDEN_TEXT);
});

test('đã liên kết nhưng merchant không sẵn sàng (conflict): vẫn thấy và hủy được tài khoản cũ, không thêm được', async ({ page }) => {
  await openPage(page, { initial: { merchant: 'conflict', accounts: [linkedAccount(MB)] } });
  await expect(accountRows(page)).toHaveCount(1);
  await expect(addButton(page)).toHaveCount(0);
  await expect(accountRow(page, 'MB Bank').getByRole('button', { name: 'Hủy liên kết' })).toBeVisible();
});

test('nhiều tài khoản: đặt mặc định, hủy liên kết (kể cả tài khoản cuối) → trạng thái trống, banner hiện lại', async ({ page }) => {
  const { calls, state } = await openPage(page, { initial: { accounts: [linkedAccount(MB), linkedAccount(ACB, 1)] } });
  await expect(accountRows(page)).toHaveCount(2);
  await expect(banners(page)).toHaveCount(0);

  // Đặt ACB làm mặc định: MB không còn là mặc định.
  await accountRow(page, 'ACB').getByRole('button', { name: 'Đặt làm mặc định' }).click();
  await expect(accountRow(page, 'ACB').locator('[data-slot="status-badge"]')).toHaveText('Mặc định');
  await expect(accountRow(page, 'MB Bank').locator('[data-slot="status-badge"]')).toHaveCount(0);
  await expect(accountRow(page, 'MB Bank').getByRole('button', { name: 'Đặt làm mặc định' })).toBeVisible();
  expect(posts(calls, `/${state.accounts[1]!.id}/default`)).toHaveLength(1);

  // Hủy ACB (mặc định): Dialog nêu hậu quả; "Giữ tài khoản" không gọi api.
  await accountRow(page, 'ACB').getByRole('button', { name: 'Hủy liên kết' }).click();
  const dialog = unlinkDialog(page);
  await expect(dialog).toContainText('Đơn mới sẽ không nhận tiền vào ACB •••• 2222 nữa.');
  await expect(dialog).toContainText('MB Bank •••• 4321 sẽ thành tài khoản mặc định.');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await dialog.getByRole('button', { name: 'Giữ tài khoản' }).click();
  await expect(dialog).toHaveCount(0);
  const deletes = () => calls.filter((c) => c.method === 'DELETE');
  expect(deletes()).toHaveLength(0);

  await accountRow(page, 'ACB').getByRole('button', { name: 'Hủy liên kết' }).click();
  await unlinkDialog(page).getByRole('button', { name: 'Hủy liên kết' }).click();
  await expect(unlinkDialog(page)).toHaveCount(0);
  await expect(page.getByText('Đã hủy liên kết ACB •••• 2222.')).toBeVisible();
  await expect(accountRows(page)).toHaveCount(1);
  await expect(accountRow(page, 'MB Bank').locator('[data-slot="status-badge"]')).toHaveText('Mặc định');
  await expect(banners(page)).toHaveCount(0);
  expect(deletes().map((c) => c.path)).toEqual([`/orgs/${ORG_ID}/payout-account/${accountId(1)}`]);

  // Hủy tài khoản cuối: Dialog báo BTC hết tài khoản; trang quay về trạng thái trống, banner NOT_LINKED hiện lại.
  await accountRow(page, 'MB Bank').getByRole('button', { name: 'Hủy liên kết' }).click();
  await expect(unlinkDialog(page)).toContainText('BTC sẽ không còn tài khoản nhận tiền nào');
  await unlinkDialog(page).getByRole('button', { name: 'Hủy liên kết' }).click();
  await expect(page.getByText('BTC chưa liên kết tài khoản ngân hàng nào.')).toBeVisible();
  await expect(linkButton(page)).toBeVisible();
  await expect(banners(page).first()).toContainText(NOT_LINKED_TITLE);
  expect(deletes()).toHaveLength(2);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

const eventsListResponse = (page: Page) =>
  page.waitForResponse((r) => r.request().method() === 'GET' && r.url().endsWith(`/orgs/${ORG_ID}/events`));
const eventRow = (n: number, name: string, status: string, payoutAccountId: string | null) => ({
  id: `019a3b2c-07${String(n).padStart(2, '0')}-7abc-8def-0123456789ab`,
  name,
  status,
  payoutAccountId,
});

test('Hủy liên kết tài khoản đang được hai Sự kiện chọn: hộp xác nhận nêu tên hai Sự kiện và câu về tài khoản mặc định', async ({
  page,
}) => {
  const { calls } = await openPage(page, {
    initial: {
      accounts: [linkedAccount(MB), linkedAccount(ACB, 1)],
      events: [
        eventRow(1, 'Giải Cờ Nhanh Mùa Đông', 'published', accountId(1)),
        eventRow(2, 'Đêm Nhạc Acoustic', 'draft', accountId(1)),
        eventRow(3, 'Giải Đã Hủy', 'cancelled', accountId(1)),
        eventRow(4, 'Hội Chợ Sách', 'published', accountId(0)),
        eventRow(5, 'Workshop Mặc Định', 'published', null),
      ],
    },
  });
  await accountRow(page, 'ACB').getByRole('button', { name: 'Hủy liên kết' }).click();
  await expect(unlinkDialog(page)).toContainText(
    'Tài khoản này đang nhận tiền cho: Giải Cờ Nhanh Mùa Đông, Đêm Nhạc Acoustic. Sau khi hủy, các Sự kiện này nhận tiền vào tài khoản mặc định.',
  );
  await expect(unlinkDialog(page)).not.toContainText('Đơn mới không bị ảnh hưởng');
  await expect(unlinkDialog(page)).not.toContainText('Giải Đã Hủy');
  await expect(unlinkDialog(page)).not.toContainText('Hội Chợ Sách');
  expect(calls.filter((c) => c.method === 'GET' && c.path === `/orgs/${ORG_ID}/events`)).toHaveLength(1);
});

test('Hủy liên kết tài khoản không Sự kiện nào chọn: hộp xác nhận không có đoạn đó', async ({ page }) => {
  await openPage(page, {
    initial: {
      accounts: [linkedAccount(MB), linkedAccount(ACB, 1)],
      events: [
        eventRow(1, 'Giải Cờ Nhanh Mùa Đông', 'published', accountId(0)),
        eventRow(2, 'Giải Đã Hủy', 'cancelled', accountId(1)),
        eventRow(3, 'Workshop Mặc Định', 'published', null),
      ],
    },
  });
  const loaded = eventsListResponse(page);
  await accountRow(page, 'ACB').getByRole('button', { name: 'Hủy liên kết' }).click();
  await expect(unlinkDialog(page)).toContainText('ACB •••• 2222 không phải tài khoản mặc định');
  await loaded;
  await expect(unlinkDialog(page)).toContainText('ACB •••• 2222 không phải tài khoản mặc định nên Đơn mới không bị ảnh hưởng.');
  await expect(unlinkDialog(page)).not.toContainText('đang nhận tiền cho');
  await expect(unlinkDialog(page)).not.toContainText('Sự kiện này nhận tiền vào tài khoản mặc định');
});

test('hủy liên kết tài khoản cuối làm mới trạng thái bán của Sự kiện (Story 4.2-c): về trang chủ BTC thì đọc lại', async ({
  page,
}) => {
  const { calls } = await openPage(page, { initial: { accounts: [linkedAccount(MB)] } });
  await expect(accountRows(page)).toHaveCount(1);
  const saleGets = () => calls.filter((c) => c.method === 'GET' && c.path === `/orgs/${ORG_ID}/event-sale-status`);
  // Nạp cache trạng thái bán ở trang chủ BTC rồi quay lại — đều trong app (không tải lại trang).
  const eventsTab = page.locator('[data-slot="bottom-tab-bar"]').getByRole('link', { name: 'Sự kiện' });
  await eventsTab.click();
  await expect.poll(() => saleGets().length).toBeGreaterThanOrEqual(1);
  await page.goBack();
  await expect(accountRows(page)).toHaveCount(1);
  const before = saleGets().length;

  await accountRow(page, 'MB Bank').getByRole('button', { name: 'Hủy liên kết' }).click();
  await unlinkDialog(page).getByRole('button', { name: 'Hủy liên kết' }).click();
  await expect(page.getByText('BTC chưa liên kết tài khoản ngân hàng nào.')).toBeVisible();
  await eventsTab.click();
  await expect.poll(() => saleGets().length).toBeGreaterThan(before);
});

test('hủy liên kết tài khoản mà tab khác đã hủy: toast "Tài khoản này đã được hủy liên kết.", danh sách đọc lại', async ({
  page,
}) => {
  const { state } = await openPage(page, {
    initial: { accounts: [linkedAccount(MB), linkedAccount(ACB, 1)] },
  });
  await expect(accountRows(page)).toHaveCount(2);
  state.accounts = state.accounts.filter((a) => a.vaAccountNumber !== ACB.vaAccountNumber);
  await accountRow(page, 'ACB').getByRole('button', { name: 'Hủy liên kết' }).click();
  // ACB không phải mặc định: Đơn mới không bị ảnh hưởng.
  await expect(unlinkDialog(page)).toContainText(
    'ACB •••• 2222 không phải tài khoản mặc định nên Đơn mới không bị ảnh hưởng.',
  );
  await expect(unlinkDialog(page)).not.toContainText('sẽ thành tài khoản mặc định');
  await unlinkDialog(page).getByRole('button', { name: 'Hủy liên kết' }).click();
  await expect(page.getByText('Tài khoản này đã được hủy liên kết.')).toBeVisible();
  await expect(unlinkDialog(page)).toHaveCount(0);
  await expect(accountRows(page)).toHaveCount(1);
});

test('đặt mặc định tài khoản mà tab khác đã hủy: toast "Tài khoản này không còn được liên kết.", danh sách đọc lại', async ({
  page,
}) => {
  const { state } = await openPage(page, {
    initial: { accounts: [linkedAccount(MB), linkedAccount(ACB, 1)] },
  });
  await expect(accountRows(page)).toHaveCount(2);
  state.accounts = state.accounts.filter((a) => a.vaAccountNumber !== ACB.vaAccountNumber);
  await accountRow(page, 'ACB').getByRole('button', { name: 'Đặt làm mặc định' }).click();
  await expect(page.getByText('Tài khoản này không còn được liên kết.')).toBeVisible();
  await expect(accountRows(page)).toHaveCount(1);
  await expect(accountRow(page, 'MB Bank').locator('[data-slot="status-badge"]')).toHaveText('Mặc định');
});

test('xác nhận lại: "Đặt làm mặc định" mở dialog "Xác nhận để tiếp tục"; Hủy thì không đổi gì; mật khẩu sai báo tại ô; đúng → tự chạy tiếp', async ({
  page,
}) => {
  const { calls, identityCalls, reauthHeaders } = await openPage(page, {
    initial: { accounts: [linkedAccount(MB), linkedAccount(ACB, 1, false)] },
    reauth: true,
  });
  const defaults = () => posts(calls, `/${accountId(1)}/default`);
  const password = () => reauthDialog(page).getByLabel('Mật khẩu', { exact: true });

  // Đóng dialog bằng "Hủy": thao tác không chạy, không báo lỗi.
  await accountRow(page, 'ACB').getByRole('button', { name: 'Đặt làm mặc định' }).click();
  await expect(reauthDialog(page)).toBeVisible();
  // Chỉ một ô mật khẩu: không còn gửi mã hay ô mã 6 số.
  await expect(password()).toHaveAttribute('autocomplete', 'current-password');
  await expect(reauthDialog(page).locator('input')).toHaveCount(1);
  await expect(reauthDialog(page).locator('[data-slot="otp-input"]')).toHaveCount(0);
  await expect(reauthDialog(page).getByRole('button', { name: /Gửi mã/ })).toHaveCount(0);
  await reauthDialog(page).getByRole('button', { name: 'Hủy', exact: true }).click();
  await expect(reauthDialog(page)).toBeHidden();
  await expect(accountRow(page, 'MB Bank').locator('[data-slot="status-badge"]')).toHaveText('Mặc định');
  await expect(page.getByText('Lỗi giả lập')).toHaveCount(0);
  expect(defaults()).toHaveLength(1);
  expect(identityCalls.filter((c) => c.path === '/identity/reauth')).toHaveLength(0);

  // Mật khẩu sai: báo tại ô, ô được xóa, dialog vẫn mở; đúng: đặt mặc định chạy lại với lần xác nhận, không phải bấm lại.
  await accountRow(page, 'ACB').getByRole('button', { name: 'Đặt làm mặc định' }).click();
  await password().fill('Saimatkhau!1');
  await page.keyboard.press('Enter');
  await expect(reauthDialog(page).getByText('Mật khẩu chưa đúng.')).toBeVisible();
  await expect(password()).toHaveValue('');
  await expect(password()).toHaveAttribute('aria-invalid', 'true');
  await expect(reauthDialog(page)).toBeVisible();
  await password().fill(PASSWORD);
  await page.keyboard.press('Enter');
  await expect(reauthDialog(page)).toBeHidden();
  await expect(accountRow(page, 'ACB').locator('[data-slot="status-badge"]')).toHaveText('Mặc định');
  await expect(page.getByText('ACB •••• 2222 là tài khoản mặc định.')).toBeVisible();
  expect(defaults()).toHaveLength(3);
  expect(reauthHeaders).toEqual([null, null, 'tok-1']);
  expect(identityCalls.filter((c) => c.path === '/identity/reauth').map((c) => c.body)).toEqual([
    { password: 'Saimatkhau!1' },
    { password: PASSWORD },
  ]);

  // Hủy liên kết: Dialog hủy liên kết đóng, dialog xác nhận hiện; mật khẩu đúng → hủy chạy tiếp mà không bấm lại.
  await accountRow(page, 'MB Bank').getByRole('button', { name: 'Hủy liên kết' }).click();
  await unlinkDialog(page).getByRole('button', { name: 'Hủy liên kết' }).click();
  await expect(reauthDialog(page)).toBeVisible();
  await expect(unlinkDialog(page)).toHaveCount(0);
  // Form dựng lại cho yêu cầu mới: không còn lỗi cũ.
  await expect(reauthDialog(page).getByText('Mật khẩu chưa đúng')).toHaveCount(0);
  await passReauth(page);
  await expect(reauthDialog(page)).toBeHidden();
  await expect(page.getByText('Đã hủy liên kết MB Bank •••• 4321.')).toBeVisible();
  await expect(accountRows(page)).toHaveCount(1);
  await expect(unlinkDialog(page)).toHaveCount(0);
  const deletes = calls.filter((c) => c.method === 'DELETE');
  expect(deletes.map((c) => c.path)).toEqual([
    `/orgs/${ORG_ID}/payout-account/${accountId(0)}`,
    `/orgs/${ORG_ID}/payout-account/${accountId(0)}`,
  ]);
  expect(reauthHeaders.slice(-2)).toEqual([null, 'tok-2']);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

test('xác nhận lại bị khóa (REAUTH_LOCKED): báo thời gian chờ tại ô, dialog vẫn mở, thao tác không chạy', async ({
  page,
}) => {
  const { calls, reauthHeaders } = await openPage(page, {
    initial: { accounts: [linkedAccount(MB), linkedAccount(ACB, 1, false)] },
    reauth: true,
    reauthLockedFor: 900,
  });
  await accountRow(page, 'ACB').getByRole('button', { name: 'Đặt làm mặc định' }).click();
  await passReauth(page);
  await expect(
    reauthDialog(page).getByText('Bạn đã nhập sai mật khẩu quá nhiều lần. Thử lại sau 15 phút.'),
  ).toBeVisible();
  await expect(reauthDialog(page)).toBeVisible();
  expect(posts(calls, `/${accountId(1)}/default`)).toHaveLength(1);
  expect(reauthHeaders).toEqual([null]);
});

test('hủy liên kết cần xác nhận lại: đóng dialog xác nhận → không hủy, không báo lỗi; xác nhận xong mà api lỗi → toast "Chưa hủy liên kết được."', async ({
  page,
}) => {
  const { state, reauthHeaders } = await openPage(page, {
    initial: { accounts: [linkedAccount(MB), linkedAccount(ACB, 1, false)] },
    reauth: true,
  });

  // (a) Đóng dialog xác nhận: tài khoản còn nguyên, không toast lỗi, không banner lỗi trong Dialog hủy liên kết.
  await accountRow(page, 'ACB').getByRole('button', { name: 'Hủy liên kết' }).click();
  await unlinkDialog(page).getByRole('button', { name: 'Hủy liên kết' }).click();
  await expect(reauthDialog(page)).toBeVisible();
  await expect(unlinkDialog(page)).toHaveCount(0);
  await reauthDialog(page).getByRole('button', { name: 'Hủy', exact: true }).click();
  await expect(reauthDialog(page)).toBeHidden();
  await expect(accountRows(page)).toHaveCount(2);
  await expect(page.getByText('Lỗi giả lập')).toHaveCount(0);
  await expect(page.getByText('Chưa hủy liên kết được')).toHaveCount(0);
  // Mở lại Dialog hủy liên kết: không còn lỗi cũ.
  await accountRow(page, 'ACB').getByRole('button', { name: 'Hủy liên kết' }).click();
  await expect(unlinkDialog(page)).toBeVisible();
  await expect(unlinkDialog(page).locator('[data-slot="status-banner"]')).toHaveCount(0);
  await unlinkDialog(page).getByRole('button', { name: 'Giữ tài khoản' }).click();
  expect(reauthHeaders).toEqual([null]);

  // (b) Xác nhận đúng nhưng hủy liên kết lỗi (không phải 404): Dialog hủy liên kết đã đóng nên báo bằng toast.
  state.unlinkFailure = true;
  await accountRow(page, 'ACB').getByRole('button', { name: 'Hủy liên kết' }).click();
  await unlinkDialog(page).getByRole('button', { name: 'Hủy liên kết' }).click();
  await passReauth(page);
  await expect(reauthDialog(page)).toBeHidden();
  await expect(page.getByText('Chưa hủy liên kết được.', { exact: false })).toBeVisible();
  await expect(unlinkDialog(page)).toHaveCount(0);
  await expect(accountRows(page)).toHaveCount(2);
  expect(reauthHeaders).toEqual([null, null, 'tok-1']);
});


test.describe('dịch vụ thanh toán bị ngắt (Story 4.2-b)', () => {
  test.use({ timezoneId: 'America/New_York' });

  const block = (page: Page) => page.locator('[data-slot="payment-service-block"]');
  const checkButton = (page: Page) => block(page).getByRole('button', { name: 'Kiểm tra lại' });
  const checks = (calls: Call[]) =>
    calls.filter((c) => c.method === 'POST' && c.path === `/orgs/${ORG_ID}/payment-service/check`);
  const LINKED = { accounts: [linkedAccount(MB)] };
  const PAUSED = 'Mọi Sự kiện có phí đang Tạm ngừng bán.';

  const REASONS = [
    {
      reason: 'token',
      text: 'Tingee báo đã hết Token (gói dịch vụ hết hạn).',
      guide: 'Mua thêm Token trên portal Tingee rồi bấm Kiểm tra lại.',
    },
    {
      reason: 'tingee_disabled',
      text: 'Tingee đang tạm ngừng dịch vụ thanh toán của BTC.',
      guide: 'Liên hệ Tingee để mở lại dịch vụ. Tickee tự kiểm tra mỗi 5 phút; bạn cũng có thể bấm Kiểm tra lại.',
    },
    {
      reason: 'credential_invalid',
      text: 'Key Tingee không còn dùng được.',
      guide: 'Key có thể đã bị thu hồi hoặc đổi trên Tingee. Đổi key Tingee để bán lại.',
    },
    {
      reason: 'gateway_permission_missing',
      text: 'Key Tingee chưa được cấp quyền Cổng thanh toán.',
      guide:
        'Cấp quyền “Cổng thanh toán” cho key trên portal Tingee rồi bấm Kiểm tra lại. Tickee không tự kiểm tra được quyền này; nếu vẫn thiếu, lần bán vé kế tiếp sẽ tạm ngừng lại.',
    },
    // Story 4.2-d (Mason chốt 14/11/2026).
    {
      reason: 'payout_account_not_allowed',
      text: 'Tingee chưa cho tài khoản nhận tiền mặc định dùng Cổng thanh toán.',
      guide:
        'Cho phép tài khoản này trên Cổng thanh toán ở portal Tingee rồi bấm Kiểm tra lại, hoặc đặt tài khoản khác làm mặc định. Tickee không tự kiểm tra được; nếu vẫn chưa được cho phép, lần bán vé kế tiếp sẽ tạm ngừng lại.',
    },
  ];

  test('BTC hoạt động bình thường: không có khối "Dịch vụ thanh toán"', async ({ page }) => {
    await openPage(page, { initial: LINKED });
    await expect(page.locator('[data-slot="payout-account-card"]')).toBeVisible();
    await expect(block(page)).toHaveCount(0);
  });

  test('khối theo lý do: badge danger, lý do, "Từ …", lần kiểm tra gần nhất (giờ Việt Nam), hướng dẫn; đặt trên nội dung trang', async ({
    page,
  }) => {
    const { state } = await openPage(page, { initial: { ...LINKED, paymentService: suspended('token') } });
    for (const copy of REASONS) {
      state.paymentService = suspended(copy.reason, copy.reason === 'tingee_disabled' ? CHECKED_AT : null);
      await page.reload();
      const b = block(page);
      await expect(b.getByRole('heading', { name: 'Dịch vụ thanh toán', level: 2 })).toBeVisible();
      await expect(b.locator('[data-slot="status-badge"]')).toHaveText('Tạm ngừng bán');
      await expect(b.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'danger');
      await expect(b.locator('[data-slot="payment-service-reason"]'), copy.reason).toHaveText(`${copy.text} ${PAUSED}`);
      const times = b.locator('[data-slot="payment-service-times"]');
      await expect(times).toContainText('Từ 10:04 13/11/2026');
      await expect(times, copy.reason).toContainText(
        copy.reason === 'tingee_disabled' ? 'Lần kiểm tra gần nhất: 10:20 13/11/2026' : 'Chưa kiểm tra',
      );
      const guide = b.locator('[data-slot="payment-service-guide"]');
      await expect(guide, copy.reason).toContainText(copy.guide);
      // Không còn liên kết ra ngoài hay nút đổi key trong khối.
      await expect(guide.getByRole('link'), copy.reason).toHaveCount(0);
      await expect(checkButton(page)).toBeVisible();
      await expect(b.getByRole('button', { name: 'Đổi key Tingee' }), copy.reason).toHaveCount(0);
      // Banner của dải trên cùng vẫn hiện (khối là chỗ xử lý).
      await expect(banners(page).first()).toHaveAttribute('data-tone', 'danger');
    }
    // Khối nằm trên nội dung trang (thẻ tài khoản nhận tiền).
    const blockBox = await block(page).boundingBox();
    const cardBox = await page.locator('[data-slot="payout-account-card"]').boundingBox();
    expect(blockBox!.y + blockBox!.height).toBeLessThanOrEqual(cardBox!.y);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  test('"Kiểm tra lại": toast đúng câu cho từng outcome; lỗi mạng/5xx → toast lỗi, bấm lại được; not_suspended → khối biến mất', async ({
    page,
  }) => {
    const { calls } = await openPage(page, {
      initial: {
        ...LINKED,
        paymentService: suspended('tingee_disabled'),
        checkReplies: [
          { outcome: 'still_suspended' },
          { outcome: 'cooldown', retryAfterSeconds: 12 },
          { outcome: 'unknown' },
          { outcome: 'no_target' },
          { error: 503 },
          { outcome: 'not_suspended' },
        ],
      },
    });
    await expect(block(page)).toContainText('Chưa kiểm tra');

    await checkButton(page).click();
    await expect(page.getByText('Tingee vẫn đang ngắt dịch vụ thanh toán.')).toBeVisible();
    // Lần kiểm tra vừa rồi hiện ngay (giờ Việt Nam), không cần tải lại trang.
    await expect(block(page)).toContainText('Lần kiểm tra gần nhất: 10:20 13/11/2026');

    await checkButton(page).click();
    await expect(page.getByText('Vừa kiểm tra xong. Thử lại sau 12 giây.')).toBeVisible();
    await checkButton(page).click();
    await expect(page.getByText('Chưa kiểm tra được với Tingee. Thử lại sau ít phút.')).toBeVisible();
    await checkButton(page).click();
    await expect(page.getByText('BTC chưa có tài khoản nhận tiền mặc định.')).toBeVisible();
    await checkButton(page).click();
    await expect(page.getByText('Lỗi giả lập')).toBeVisible();
    await expect(block(page)).toBeVisible();
    await expect(checkButton(page)).toBeEnabled();

    // Đường khác vừa mở lại (Quản trị Tingee, job dò): khối và banner biến mất.
    await checkButton(page).click();
    await expect(page.getByText('Dịch vụ thanh toán đang hoạt động.')).toBeVisible();
    await expect(block(page)).toHaveCount(0);
    await expect(banners(page)).toHaveCount(0);
    expect(checks(calls)).toHaveLength(6);
  });

  test('"Kiểm tra lại" → resumed: spinner, chặn bấm lặp; toast, khối và banner biến mất không cần tải lại trang', async ({
    page,
  }) => {
    const { calls, state } = await openPage(page, {
      initial: { ...LINKED, paymentService: suspended('token'), checkReplies: [{ outcome: 'resumed' }], checkDelayMs: 800 },
    });
    await expect(banners(page).first()).toContainText('Mọi Sự kiện có phí đang Tạm ngừng bán');
    await checkButton(page).click();
    await expect(checkButton(page)).toHaveAttribute('aria-busy', 'true');
    await checkButton(page).click({ force: true });
    await expect(page.getByText('Dịch vụ thanh toán đã hoạt động lại. Sự kiện có phí bán lại bình thường.')).toBeVisible();
    await expect(block(page)).toHaveCount(0);
    await expect(banners(page)).toHaveCount(0);
    expect(checks(calls)).toHaveLength(1);
    expect(state.paymentService.status).toBe('active');
  });

  test('payout_account_not_allowed (Story 4.2-d): đặt tài khoản khác làm mặc định → khối và banner biến mất, không gọi "Kiểm tra lại"', async ({
    page,
  }) => {
    const { calls, state } = await openPage(page, {
      initial: {
        accounts: [linkedAccount(MB), linkedAccount(ACB, 1)],
        paymentService: suspended('payout_account_not_allowed'),
      },
    });
    await expect(block(page).locator('[data-slot="payment-service-reason"]')).toHaveText(
      `Tingee chưa cho tài khoản nhận tiền mặc định dùng Cổng thanh toán. ${PAUSED}`,
    );
    await expect(banners(page).first()).toContainText('Tài khoản nhận tiền chưa dùng được với Cổng thanh toán');
    const action = banners(page).first().getByRole('link', { name: 'Xem cách xử lý' });
    await expect(action).toHaveAttribute('href', PAGE_PATH);

    await accountRow(page, 'ACB').getByRole('button', { name: 'Đặt làm mặc định' }).click();
    await expect(page.getByText('ACB •••• 2222 là tài khoản mặc định.')).toBeVisible();
    await expect(accountRow(page, 'ACB').locator('[data-slot="status-badge"]')).toHaveText('Mặc định');
    await expect(block(page)).toHaveCount(0);
    await expect(banners(page)).toHaveCount(0);
    expect(state.paymentService.status).toBe('active');
    expect(checks(calls)).toHaveLength(0);
  });

  test('payout_account_not_allowed: hủy tài khoản mặc định → khối và banner biến mất; lý do khác (token): đổi mặc định không tắt', async ({
    page,
  }) => {
    const { state } = await openPage(page, {
      initial: {
        accounts: [linkedAccount(MB), linkedAccount(ACB, 1)],
        paymentService: suspended('payout_account_not_allowed'),
      },
    });
    await expect(block(page)).toBeVisible();
    await accountRow(page, 'MB Bank').getByRole('button', { name: 'Hủy liên kết' }).click();
    await unlinkDialog(page).getByRole('button', { name: 'Hủy liên kết' }).click();
    await expect(page.getByText('Đã hủy liên kết MB Bank •••• 4321.')).toBeVisible();
    await expect(accountRow(page, 'ACB').locator('[data-slot="status-badge"]')).toHaveText('Mặc định');
    await expect(block(page)).toHaveCount(0);
    await expect(banners(page)).toHaveCount(0);

    // Hết Token: đổi tài khoản mặc định không chữa được, khối giữ nguyên.
    state.paymentService = suspended('token');
    state.accounts = [...state.accounts, linkedAccount(MB, 2, false)];
    await page.reload();
    await expect(block(page)).toBeVisible();
    await accountRow(page, 'MB Bank').getByRole('button', { name: 'Đặt làm mặc định' }).click();
    await expect(page.getByText('MB Bank •••• 4321 là tài khoản mặc định.')).toBeVisible();
    await expect(block(page)).toContainText('Tingee báo đã hết Token (gói dịch vụ hết hạn).');
    await expect(banners(page).first()).toContainText('Mọi Sự kiện có phí đang Tạm ngừng bán');
  });

  test('cờ đổi khi đang mở trang: org_status_changed qua stream cấp BTC → khối và banner hiện rồi biến mất, không tải lại trang', async ({
    page,
  }) => {
    const sse = await fakeEventSource(page, { url: ORG_LIVE_URL });
    const { state } = await openPage(page, { initial: LINKED });
    await expect(block(page)).toHaveCount(0);
    await expect.poll(sse.count).toBe(1);
    await sse.open();

    state.paymentService = suspended('gateway_permission_missing');
    await sse.message('org_status_changed');
    await expect(block(page)).toContainText('Key Tingee chưa được cấp quyền Cổng thanh toán.', { timeout: 3_000 });
    await expect(banners(page).first()).toContainText('Key Tingee chưa được cấp quyền Cổng thanh toán');

    state.paymentService = ACTIVE_SERVICE;
    await sse.message('org_status_changed');
    await expect(block(page)).toHaveCount(0, { timeout: 3_000 });
    await expect(banners(page)).toHaveCount(0);
    expect(await sse.count()).toBe(1);
  });

  test('không có SSE: banner đổi ở lần polling 10 giây → khối cũng cập nhật', async ({ page }) => {
    test.setTimeout(45_000);
    const { state } = await openPage(page, { initial: LINKED });
    await expect(block(page)).toHaveCount(0);
    state.paymentService = suspended('tingee_disabled');
    await expect(banners(page).first()).toContainText('Tingee đang tạm ngừng dịch vụ thanh toán của BTC', {
      timeout: 12_000,
    });
    await expect(block(page)).toContainText('Tingee đang tạm ngừng dịch vụ thanh toán của BTC.', { timeout: 3_000 });
  });
});

test('nhiều tài khoản: mặc định lên đầu kèm câu "Đơn mới nhận tiền vào tài khoản này."; tên ngân hàng theo BIN thay cho mã ngắn; số tài khoản đếm ở tiêu đề', async ({
  page,
}) => {
  await openPage(page, {
    initial: {
      accounts: [
        linkedAccount({ ...MB, bankName: 'MBB', vaAccountNumber: 'VQR0001' }, 0, false),
        linkedAccount({ ...ACB, vaAccountNumber: 'VQR0002' }, 1, true),
        linkedAccount({ ...MB, bankName: 'MBB', vaAccountNumber: 'VQR0003' }, 2, false),
      ],
    },
  });
  await expect(page.locator('[data-slot="payout-account-count"]')).toHaveText('3 tài khoản');
  await expect(accountRows(page)).toHaveCount(3);
  await expect(accountRows(page).locator('[data-slot="payout-account-va"] code')).toHaveText(['VQR0002', 'VQR0001', 'VQR0003']);
  await expect(accountRows(page).first()).toHaveAttribute('data-default', 'true');
  await expect(accountRows(page).first()).toContainText('Đơn mới nhận tiền vào tài khoản này.');
  await expect(accountRows(page).nth(1)).toContainText('MB Bank');
  await expect(accountRows(page).nth(1)).not.toContainText('Đơn mới nhận tiền vào tài khoản này.');
  await expect(page.getByText('MBB', { exact: true })).toHaveCount(2); // chỉ còn ở ô biểu tượng (aria-hidden)
});

const MANY = () => [
  linkedAccount({ ...MB, bankName: 'MBB', accountName: 'BUI NGOC CUONG', vaAccountNumber: 'VQR00099954088905', accountLast4: '3857' }, 0, false),
  linkedAccount({ ...MB, bankName: 'MBB', accountName: 'BUI NGOC CUONG', vaAccountNumber: 'VQR00099933980475', accountLast4: '3857' }, 1, true),
  linkedAccount({ ...ACB, accountName: 'CONG TY TNHH NAM NAM TEST', vaAccountNumber: '5474801884TEST', accountLast4: '6583' }, 2, false),
];
const filters = (page: Page) => page.locator('[data-slot="payout-account-filters"]');
const chip = (page: Page, name: RegExp) => filters(page).getByRole('button', { name });
const vaCodes = (page: Page) => accountRows(page).locator('[data-slot="payout-account-va"] code');

test('bộ lọc: ô tìm lọc ngay khi gõ (không dấu, nhiều từ), đếm "n / tổng"; "Bỏ lọc" trả lại đủ danh sách', async ({ page }) => {
  await openPage(page, { initial: { accounts: MANY() } });
  await expect(accountRows(page)).toHaveCount(3);
  const search = filters(page).getByRole('searchbox', { name: 'Tìm tài khoản' });
  await search.fill('nam nam');
  await expect(vaCodes(page)).toHaveText(['5474801884TEST']);
  await expect(page.locator('[data-slot="payout-account-count"]')).toHaveText('1 / 3 tài khoản');
  await search.fill('mb 8905');
  await expect(vaCodes(page)).toHaveText(['VQR00099954088905']);
  await search.fill('không có đâu');
  await expect(page.locator('[data-slot="payout-account-no-match"]')).toContainText('Không có tài khoản nào khớp bộ lọc.');
  await expect(accountRows(page)).toHaveCount(0);
  await page.locator('[data-slot="payout-clear-filters"]').click();
  await expect(accountRows(page)).toHaveCount(3);
  await expect(search).toHaveValue('');
  await expect(page.locator('[data-slot="payout-account-count"]')).toHaveText('3 tài khoản');
});

test('bộ lọc: chip trạng thái và chip ngân hàng (aria-pressed, có số đếm), kết hợp được; không có chip "Không nhận được tiền" khi không tài khoản nào bị chặn', async ({
  page,
}) => {
  await openPage(page, { initial: { accounts: MANY() } });
  await expect(chip(page, /^Tất cả 3$/)).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, /Không nhận được tiền/)).toHaveCount(0);
  await chip(page, /^Mặc định 1$/).click();
  await expect(vaCodes(page)).toHaveText(['VQR00099933980475']);
  await chip(page, /^Không mặc định 2$/).click();
  await expect(accountRows(page)).toHaveCount(2);
  await chip(page, /^MB Bank 2$/).click();
  await expect(chip(page, /^MB Bank 2$/)).toHaveAttribute('aria-pressed', 'true');
  await expect(vaCodes(page)).toHaveText(['VQR00099954088905']);
  // Bấm lại chip đang bật thì bỏ chip đó.
  await chip(page, /^MB Bank 2$/).click();
  await expect(accountRows(page)).toHaveCount(2);
});

test('bộ lọc chỉ hiện từ ba tài khoản; có tài khoản bị chặn thì có chip "Không nhận được tiền"', async ({ page }) => {
  await openPage(page, { initial: { accounts: [linkedAccount(MB), linkedAccount(ACB, 1)] } });
  await expect(accountRows(page)).toHaveCount(2);
  await expect(filters(page)).toHaveCount(0);
  await openPage(page, { initial: { accounts: [linkedAccount(MB), linkedAccount(ACB, 1), linkedAccount(VIETIN, 2)] } });
  await chip(page, /^Không nhận được tiền 1$/).click();
  await expect(accountRows(page)).toHaveCount(1);
  await expect(accountRows(page).first()).toHaveAttribute('data-blocked', 'true');
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.12: Tài khoản nhận tiền theo "Mực & Chanh" (DESIGN.md › card, filter-chip, input, status-badge, nút; thang
// `rounded`): thẻ, hàng tài khoản, khối không khớp và khối tải bo 24; chip lọc dùng lớp chip của danh sách Đơn (12.10).
// Giá trị đọc từ trình duyệt, đối chiếu frontmatter `colors` của DESIGN.md.
// ---------------------------------------------------------------------------------------------------------------

const LOOK_1212 = {
  light: {
    surface: 'rgb(255, 255, 255)',
    sunken: 'rgb(234, 234, 226)',
    text: 'rgb(17, 18, 9)',
    muted: 'rgb(92, 94, 82)',
    border: 'rgb(220, 221, 210)',
    inputBorder: 'rgb(137, 140, 125)',
    brand: 'rgb(198, 241, 53)',
    onBrand: 'rgb(17, 18, 9)',
    ring: 'rgb(74, 102, 0)',
    selected: 'rgb(17, 18, 9)',
    selectedText: 'rgb(243, 245, 234)',
    countSelected: 'rgb(43, 46, 34)',
    countSelectedText: 'rgb(243, 245, 234)',
    chipHover: 'rgb(220, 221, 210)',
  },
  dark: {
    surface: 'rgb(21, 23, 15)',
    sunken: 'rgb(7, 8, 5)',
    text: 'rgb(243, 245, 234)',
    muted: 'rgb(166, 170, 151)',
    border: 'rgb(43, 46, 34)',
    inputBorder: 'rgb(106, 110, 96)',
    brand: 'rgb(210, 255, 63)',
    onBrand: 'rgb(17, 18, 9)',
    ring: 'rgb(210, 255, 63)',
    selected: 'rgb(210, 255, 63)',
    selectedText: 'rgb(17, 18, 9)',
    countSelected: 'rgb(17, 18, 9)',
    countSelectedText: 'rgb(210, 255, 63)',
    chipHover: 'rgb(43, 46, 34)',
  },
} as const;
const DESKTOP_1212 = { width: 1280, height: 900 };
const PHONE_1212 = { width: 390, height: 844 };
const TRANSPARENT_1212 = 'rgba(0, 0, 0, 0)';
const box1212 = async (locator: Locator) => (await locator.boundingBox())!;
const hairline1212 = (color: string) => new RegExp(`${color.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`);
const isPill1212 = (locator: Locator) =>
  locator.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= el.getBoundingClientRect().height / 2);
const accountCard = (page: Page) => page.locator('[data-slot="payout-account-card"]');
const chips1212 = (page: Page) => filters(page).locator('[data-slot="payout-filter-chip"]');
const chipCount = (chipLocator: Locator) => chipLocator.locator('span').last();

/** Giữ `GET …/payout-account` (tổng quan) của lần tải kế tiếp tới khi gọi hàm trả về; các lần sau nhường API giả. */
async function holdOverview(page: Page): Promise<() => void> {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    (url) => url.pathname.endsWith(`/orgs/${ORG_ID}/payout-account`),
    async (route) => {
      if (route.request().method() === 'GET') await held;
      return route.fallback();
    },
  );
  return release;
}

for (const scheme of ['light', 'dark'] as const) {
  const look = LOOK_1212[scheme];

  test.describe(`Story 12.12 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('chưa liên kết (1280, 390): thẻ surface bo 24 hairline, câu như code; "Liên kết tài khoản ngân hàng" button-primary chanh cao 48', async ({
      page,
    }) => {
      for (const size of [DESKTOP_1212, PHONE_1212]) {
        await page.setViewportSize(size);
        await openPage(page);
        const card = accountCard(page);
        await expect(card).toHaveCSS('background-color', look.surface);
        await expect(card).toHaveCSS('border-top-left-radius', '24px');
        await expect(card).toHaveCSS('box-shadow', hairline1212(look.border));
        await expect(card.getByRole('heading', { name: 'Tài khoản nhận tiền', level: 2 })).toBeVisible();
        await expect(card.getByText('BTC chưa liên kết tài khoản ngân hàng nào.')).toBeVisible();
        const intro = card.getByText(
          'Đơn mới nhận tiền vào tài khoản mặc định (trừ Sự kiện đã chọn tài khoản riêng). Tickee không giữ tiền của BTC.',
        );
        await expect(intro).toHaveCSS('font-size', '14px');
        await expect(intro).toHaveCSS('line-height', '22px');
        await expect(intro).toHaveCSS('color', look.muted);
        const link = linkButton(page);
        await expect(link).toHaveCSS('background-color', look.brand);
        await expect(link).toHaveCSS('color', look.onBrand);
        expect((await box1212(link)).height).toBeCloseTo(48, 0);
        expect(await isPill1212(link)).toBe(true);
        expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      }
    });

    test('đã liên kết (1280, 390): hàng bo 24; ô chữ tắt sunken, tên label; badge "Mặc định" neutral kèm câu body-sm, "Không nhận được tiền" danger; số tabular; "Mã VA" body-sm kèm nút chép; "Đặt làm mặc định" secondary sm 40, "Hủy liên kết" ghost sm; "Thêm tài khoản" secondary', async ({
      page,
    }) => {
      for (const size of [DESKTOP_1212, PHONE_1212]) {
        await page.setViewportSize(size);
        await openPage(page, { initial: { accounts: [linkedAccount(MB), linkedAccount(VIETIN, 1)] } });
        await expect(accountRows(page)).toHaveCount(2);
        for (const row of await accountRows(page).all()) await expect(row).toHaveCSS('border-top-left-radius', '24px');

        const mb = accountRow(page, 'MB Bank');
        const initials = mb.locator('span[aria-hidden="true"]').first();
        await expect(initials).toHaveCSS('background-color', look.sunken);
        await expect(mb.getByText('MB Bank', { exact: true })).toHaveCSS('font-size', '14px');
        await expect(mb.getByText('MB Bank', { exact: true })).toHaveCSS('font-weight', '600');
        const defaultBadge = mb.locator('[data-slot="status-badge"]');
        await expect(defaultBadge).toHaveText('Mặc định');
        await expect(defaultBadge).toHaveAttribute('data-tone', 'neutral');
        const line = mb.getByText('Đơn mới nhận tiền vào tài khoản này.', { exact: true });
        await expect(line).toHaveCSS('font-size', '14px');
        await expect(line).toHaveCSS('line-height', '22px');
        expect(await mb.getByText('•••• 4321', { exact: true }).evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toContain(
          'tabular-nums',
        );
        const va = mb.locator('[data-slot="payout-account-va"]');
        await expect(va.getByText('Mã VA', { exact: true })).toHaveCSS('font-size', '14px');
        await expect(va.getByRole('button', { name: `Sao chép mã VA ${MB.vaAccountNumber}` })).toBeVisible();

        const vietin = accountRow(page, 'VietinBank');
        await expect(vietin.locator('[data-slot="status-badge"]')).toHaveText('Không nhận được tiền');
        await expect(vietin.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'danger');
        const setDefault = vietin.getByRole('button', { name: 'Đặt làm mặc định' });
        await expect(setDefault).toHaveCSS('background-color', look.surface);
        await expect(setDefault).toHaveCSS('border-top-color', look.border);
        expect((await box1212(setDefault)).height).toBeCloseTo(40, 0);
        const unlink = vietin.getByRole('button', { name: 'Hủy liên kết' });
        await expect(unlink).toHaveCSS('background-color', TRANSPARENT_1212);
        expect((await box1212(unlink)).height).toBeCloseTo(40, 0);
        await expect(addButton(page)).toHaveCSS('background-color', look.surface);
        await expect(addButton(page)).toHaveCSS('border-top-color', look.border);
        expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      }

      // Hộp hủy liên kết: `ConfirmDialog` như code (tiêu đề, nút xác nhận destructive, "Giữ tài khoản").
      await accountRow(page, 'VietinBank').getByRole('button', { name: 'Hủy liên kết' }).click();
      await expect(unlinkDialog(page)).toBeVisible();
      await expect(unlinkDialog(page).getByRole('button', { name: 'Hủy liên kết' })).toHaveClass(/bg-destructive/);
      await unlinkDialog(page).getByRole('button', { name: 'Giữ tài khoản' }).click();
      await expect(unlinkDialog(page)).toHaveCount(0);
    });

    test('bộ lọc (1280): ô tìm 48; chip 40 cách 8; chip tắt sunken chữ text; chip bật nền chọn chữ 700 kèm tích 16; số đếm caption-strong; aria-pressed và hai nhóm như code; "Bỏ lọc" 44; không khớp → khối bo 24 với "Bỏ lọc"', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP_1212);
      await openPage(page, { initial: { accounts: MANY() } });
      const search = filters(page).getByRole('searchbox', { name: 'Tìm tài khoản' });
      expect((await box1212(search)).height).toBeCloseTo(48, 0);
      await expect(search).toHaveCSS('border-top-color', look.inputBorder);
      await expect(filters(page).getByRole('group', { name: 'Lọc theo trạng thái' })).toBeVisible();
      await expect(filters(page).getByRole('group', { name: 'Lọc theo ngân hàng' })).toBeVisible();

      for (const item of await chips1212(page).all()) {
        expect((await box1212(item)).height).toBeCloseTo(40, 0);
        expect(await isPill1212(item)).toBe(true);
      }
      const first = await box1212(chips1212(page).nth(0));
      const second = await box1212(chips1212(page).nth(1));
      expect(second.x - (first.x + first.width)).toBeCloseTo(8, 0);

      const on = chip(page, /^Tất cả 3$/);
      await expect(on).toHaveAttribute('aria-pressed', 'true');
      await expect(on).toHaveCSS('background-color', look.selected);
      await expect(on).toHaveCSS('color', look.selectedText);
      await expect(on).toHaveCSS('font-weight', '700');
      const tick = on.locator('svg');
      await expect(tick).toHaveCount(1);
      expect((await box1212(tick)).width).toBeCloseTo(16, 0);
      await expect(chipCount(on)).toHaveCSS('background-color', look.countSelected);
      await expect(chipCount(on)).toHaveCSS('color', look.countSelectedText);
      await expect(chipCount(on)).toHaveCSS('font-size', '12px');
      await expect(chipCount(on)).toHaveCSS('line-height', '16px');
      await expect(chipCount(on)).toHaveCSS('font-weight', '600');

      const off = chip(page, /^Mặc định 1$/);
      await expect(off).toHaveAttribute('aria-pressed', 'false');
      await expect(off).toHaveCSS('background-color', look.sunken);
      await expect(off).toHaveCSS('color', look.text);
      await expect(off).toHaveCSS('font-weight', '600');
      await expect(off.locator('svg')).toHaveCount(0);
      await expect(chipCount(off)).toHaveCSS('background-color', look.surface);
      await expect(chipCount(off)).toHaveCSS('color', look.muted);
      await expect(chipCount(off)).toHaveCSS('font-size', '12px');

      await off.click();
      await expect(off).toHaveAttribute('aria-pressed', 'true');
      await expect(off).toHaveCSS('background-color', look.selected);
      await expect(on).toHaveAttribute('aria-pressed', 'false');
      const reset = page.locator('[data-slot="payout-clear-filters"]');
      expect((await box1212(reset)).height).toBeCloseTo(44, 0);
      await expect(reset).toHaveCSS('background-color', TRANSPARENT_1212);

      await search.fill('không có đâu');
      const noMatch = page.locator('[data-slot="payout-account-no-match"]');
      await expect(noMatch).toContainText('Không có tài khoản nào khớp bộ lọc.');
      await expect(noMatch).toHaveCSS('border-top-left-radius', '24px');
      await expect(noMatch).toHaveCSS('border-top-style', 'dashed');
      await noMatch.getByRole('button', { name: 'Bỏ lọc' }).click();
      await expect(accountRows(page)).toHaveCount(3);
    });

    test('bộ lọc dưới md (390): chip 44 cách 8; hàng chip đệm dọc 6px, vòng focus của chip đầu không bị cắt; trang không cuộn ngang', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize(PHONE_1212);
      await openPage(page, { initial: { accounts: MANY() } });
      for (const item of await chips1212(page).all()) expect((await box1212(item)).height).toBeCloseTo(44, 0);
      const first = await box1212(chips1212(page).nth(0));
      const second = await box1212(chips1212(page).nth(1));
      expect(second.x - (first.x + first.width)).toBeCloseTo(8, 0);

      const row = filters(page).getByRole('group', { name: 'Lọc theo trạng thái' });
      await expect(row).toHaveCSS('padding-top', '6px');
      await expect(row).toHaveCSS('padding-bottom', '6px');
      // `scroll-px-card-padding`: chip cuộn vào hàng dừng cách mép thẻ một khoảng đệm thẻ.
      await expect(row).toHaveCSS('scroll-padding-left', '20px');
      const alt = browserName === 'webkit' ? 'Alt+' : '';
      const target = chips1212(page).first();
      await target.focus();
      await page.keyboard.press(`${alt}Shift+Tab`);
      await page.keyboard.press(`${alt}Tab`);
      await expect(target).toBeFocused();
      await expect(target).toHaveCSS('outline-width', '3px');
      await expect(target).toHaveCSS('outline-offset', '3px');
      await expect(target).toHaveCSS('outline-color', look.ring);
      const inside = await target.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const f = el.parentElement!.getBoundingClientRect();
        return r.left - 6 >= f.left - 0.5 && r.top - 6 >= f.top - 0.5 && r.bottom + 6 <= f.bottom + 0.5;
      });
      expect(inside).toBe(true);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });

    test.describe('chuột', () => {
      test.use({ isMobile: false, hasTouch: false });
      test.beforeEach(async ({ page }) => {
        // Không chuyển màu: đo nền ngay khi hover.
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      });

      test('hover: chip tắt nền border (tối hover-dark); chip bật giữ nền chọn', async ({ page }) => {
        await page.setViewportSize(DESKTOP_1212);
        await openPage(page, { initial: { accounts: MANY() } });
        const off = chip(page, /^Không mặc định 2$/);
        await off.hover();
        await expect(off).toHaveCSS('background-color', look.chipHover);
        const on = chip(page, /^Tất cả 3$/);
        await on.hover();
        await expect(on).toHaveCSS('background-color', look.selected);
      });
    });

    test('merchant chưa sẵn: pending → thẻ bo 24, "Thử lại" button-secondary; thiếu SĐT → thẻ bo 24, ô SĐT 48 bo 12, "Lưu" button-primary; lỗi SĐT như code', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP_1212);
      await openPage(page, { initial: { merchant: 'pending' } });
      const notice = page.locator('[data-slot="merchant-notice"]');
      await expect(notice).toHaveAttribute('data-merchant', 'pending');
      await expect(notice).toHaveCSS('border-top-left-radius', '24px');
      await expect(notice).toHaveCSS('background-color', look.surface);
      const retry = notice.getByRole('button', { name: 'Thử lại' });
      await expect(retry).toHaveCSS('background-color', look.surface);
      await expect(retry).toHaveCSS('border-top-color', look.border);

      await openPage(page, { initial: { merchant: 'phone_required' } });
      await expect(notice).toHaveAttribute('data-merchant', 'phone_required');
      await expect(notice).toHaveCSS('border-top-left-radius', '24px');
      const phone = notice.getByLabel('Số điện thoại', { exact: true });
      expect((await box1212(phone)).height).toBeCloseTo(48, 0);
      await expect(phone).toHaveCSS('border-top-left-radius', '12px');
      await expect(phone).toHaveCSS('border-top-color', look.inputBorder);
      const note = notice.locator('[data-slot="contact-phone-login-note"]');
      await expect(note).toHaveCSS('font-size', '14px');
      await expect(note).toHaveCSS('color', look.muted);
      const save = notice.getByRole('button', { name: 'Lưu' });
      await expect(save).toHaveCSS('background-color', look.brand);
      await expect(save).toHaveCSS('color', look.onBrand);
      await phone.fill('12345');
      await save.click();
      await expect(phone).toHaveAttribute('aria-invalid', 'true');
    });

    test('tạm ngừng bán: khối "Dịch vụ thanh toán" là thẻ bo 24 surface, badge danger "Tạm ngừng bán", giờ body-sm muted, "Kiểm tra lại" button-primary', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP_1212);
      await openPage(page, { initial: { accounts: [linkedAccount(MB)], paymentService: suspended('token') } });
      const block = page.locator('[data-slot="payment-service-block"]');
      await expect(block).toHaveCSS('border-top-left-radius', '24px');
      await expect(block).toHaveCSS('background-color', look.surface);
      await expect(block).toHaveCSS('box-shadow', hairline1212(look.border));
      await expect(block.locator('[data-slot="status-badge"]')).toHaveText('Tạm ngừng bán');
      await expect(block.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'danger');
      const times = block.locator('[data-slot="payment-service-times"]');
      await expect(times).toHaveCSS('font-size', '14px');
      await expect(times).toHaveCSS('color', look.muted);
      await expect(block.getByRole('button', { name: 'Kiểm tra lại' })).toHaveCSS('background-color', look.brand);
    });

    test('đang tải: khối tải bo 24 nền sunken; lỗi tải: banner "Chưa tải được tài khoản nhận tiền" + "Thử lại" như code', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP_1212);
      await openPage(page, { initial: { accounts: [linkedAccount(MB)] } });
      const release = await holdOverview(page);
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Tài khoản nhận tiền', level: 1 })).toBeVisible();
      const skeleton = page.getByRole('main').locator('[aria-busy="true"]').filter({ hasText: 'Đang tải' });
      await expect(skeleton).toBeVisible();
      const block = skeleton.locator('div[aria-hidden="true"]');
      await expect(block).toHaveCSS('border-top-left-radius', '24px');
      await expect(block).toHaveCSS('background-color', look.sunken);
      release();
      await expect(accountRows(page)).toHaveCount(1);

      await page.route(
        (url) => url.pathname.endsWith(`/orgs/${ORG_ID}/payout-account`),
        (route) =>
          route.request().method() === 'GET'
            ? route.fulfill({
                status: 500,
                headers: {
                  'access-control-allow-origin': WEB_ORIGIN,
                  'access-control-allow-credentials': 'true',
                  'content-type': 'application/json',
                },
                body: JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Lỗi hệ thống', details: null } }),
              })
            : route.fallback(),
      );
      await page.reload();
      const banner = page.getByRole('main').locator('[data-slot="status-banner"]').filter({ hasText: 'Chưa tải được tài khoản nhận tiền' });
      await expect(banner).toBeVisible({ timeout: 15_000 });
      await expect(banner).toHaveAttribute('data-tone', 'danger');
      await expect(banner.getByRole('button', { name: 'Thử lại' })).toBeVisible();
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.14-a: dọn mã nền. Bo góc theo DESIGN.md › Shapes (ô chữ tắt ngân hàng là ô nhỏ `rounded.sm` 12, chip "Mã VA"
// `rounded.xs` 8). `cn()` gộp token spacing (Quyết định 1): nút xóa chữ ở ô tìm và nút sao chép mã VA bỏ `size-9`,
// `size-8` nên vẫn 40×40 (`icon-button`) như trước; link `sm` ("Bỏ lọc" khi không khớp) vẫn cao theo chữ.
// ---------------------------------------------------------------------------------------------------------------

const box1214a = async (locator: Locator) => {
  const b = (await locator.boundingBox())!;
  return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
};

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-a (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('ô chữ tắt ngân hàng 44×44 bo 12; chip "Mã VA" bo 8; nút sao chép mã VA 40×40 tròn', async ({ page }) => {
      for (const size of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(size);
        await openPage(page, { initial: { accounts: [linkedAccount(MB)] } });
        const row = accountRow(page, 'MB Bank');
        const initials = row.locator('span[aria-hidden="true"]').first();
        await expect(initials).toHaveCSS('border-top-left-radius', '12px');
        await expect(initials).toHaveCSS('border-bottom-right-radius', '12px');
        expect(await box1214a(initials)).toMatchObject({ width: 44, height: 44 });
        const code = row.locator('[data-slot="payout-account-va"] code');
        await expect(code).toHaveText(MB.vaAccountNumber);
        await expect(code).toHaveCSS('border-top-left-radius', '8px');
        await expect(code).toHaveCSS('border-bottom-right-radius', '8px');
        const copy = row.getByRole('button', { name: `Sao chép mã VA ${MB.vaAccountNumber}` });
        expect(await box1214a(copy)).toMatchObject({ width: 40, height: 40 });
        expect(await isPill1212(copy)).toBe(true);
      }
    });

    test('ô tìm có chữ: nút "Xóa chữ đang tìm" 40×40, cách mép phải ô 4px, giữa ô theo chiều dọc; không khớp: link "Bỏ lọc" (sm) cao theo chữ 20', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await openPage(page, { initial: { accounts: MANY() } });
      const search = filters(page).getByRole('searchbox', { name: 'Tìm tài khoản' });
      await search.fill('không có đâu');
      const clear = filters(page).getByRole('button', { name: 'Xóa chữ đang tìm' });
      const c = await box1214a(clear);
      const s = await box1214a(search);
      expect([c.width, c.height]).toEqual([40, 40]);
      expect(s.x + s.width - (c.x + c.width)).toBe(4);
      expect(c.y + c.height / 2).toBe(s.y + s.height / 2);

      const reset = page.locator('[data-slot="payout-account-no-match"]').getByRole('button', { name: 'Bỏ lọc' });
      await expect(reset).toBeVisible();
      const label = reset.locator('span').first();
      expect((await box1214a(reset)).height).toBe(20);
      expect((await box1214a(reset)).height).toBe((await box1214a(label)).height);
      await expect(reset).toHaveCSS('padding-left', '0px');

      await clear.click();
      await expect(search).toHaveValue('');
      await expect(accountRows(page)).toHaveCount(3);
    });
  });
}

// Story 12.14-b: `forced-colors` (Chromium) ở bộ lọc Tài khoản nhận tiền. Nền chip bị ép về `Canvas` nên mọi chip có
// viền `CanvasText` 1px; chip bật và pill số của nó nền `Highlight` chữ `HighlightText`. Chế độ thường trước và sau như
// cũ.
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-b (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('forced-colors: chip lọc có viền CanvasText; chip bật và pill số nền Highlight chữ HighlightText; chế độ thường như cũ', async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'forced-colors chỉ giả lập được trên Chromium');
      await page.setViewportSize({ width: 1280, height: 900 });
      await openPage(page, { initial: { accounts: MANY() } });
      const on = chip(page, /^Tất cả 3$/);
      await expect(on).toHaveAttribute('aria-pressed', 'true');
      const all = await filters(page).locator('[data-slot="payout-filter-chip"]').all();
      const off = filters(page).locator('[data-slot="payout-filter-chip"][aria-pressed="false"]').first();
      const onCount = on.locator('span').last();
      const targets = [...all, onCount];
      const snapshot = () => Promise.all(targets.map((target) => computed(target, PAINT_PROPS)));
      const before = await snapshot();
      for (const item of before.slice(0, all.length)) expect(item['border-top-width']).toBe('0px');

      await page.emulateMedia({ forcedColors: 'active' });
      const highlight = await systemColor(page, 'Highlight');
      const highlightText = await systemColor(page, 'HighlightText');
      const canvasText = await systemColor(page, 'CanvasText');
      for (const item of all) {
        await expect(item).toHaveCSS('border-top-style', 'solid');
        await expect(item).toHaveCSS('border-top-width', '1px');
        await expect(item).toHaveCSS('border-top-color', canvasText);
      }
      for (const item of [on, onCount]) {
        await expect(item).toHaveCSS('background-color', highlight);
        await expect(item).toHaveCSS('color', highlightText);
      }
      await expect(off).not.toHaveCSS('background-color', highlight);

      await page.emulateMedia({ forcedColors: 'none' });
      expect(await snapshot()).toEqual(before);
    });
  });
}
