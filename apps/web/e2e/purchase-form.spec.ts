import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, me, mockIdentityApi, type Call, type Handler, type Reply } from './identity-mock';
import { EVENT_LOCKED_MESSAGE, memberships, mockOrganizerApi, organization, ORG_ID } from './organizer-mock';

/*
 * Form mua vé (Story 2.9): trình sửa dùng chung ở wizard bước 3 và tab "Form mua" — trường mặc định chỉ đọc, câu hỏi
 * riêng (Thêm/Sửa qua `Dialog`, Xóa qua `Dialog` nêu hậu quả, "Lên"/"Xuống"), phần xem trước; bước 4 hiện mục "Form
 * mua" bằng cùng phần xem trước. API giả có trạng thái như api thật (id câu hỏi và id phương án ổn định). Story 7.1-b:
 * Sự kiện đã hủy → tab "Form mua" là bản xem trước chỉ đọc; mọi lệnh ghi form trả 409 `EVENT_CANCELLED`. Story 7.4-b:
 * Sự kiện hoặc BTC bị khóa → tab "Form mua" và wizard bước 3 chỉ đọc kèm lý do; lệnh ghi form trả 409 `EVENT_LOCKED`.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const EVENT_ID = '019a3b2c-0700-7abc-8def-0123456789ab';
const base = `/btc/${ORG_ID}/su-kien/${EVENT_ID}`;
const questionId = (n: number) => `019a3b2c-0a${String(n).padStart(2, '0')}-7abc-8def-0123456789ab`;
const optionId = (n: number) => `019a3b2c-0b${String(n).padStart(2, '0')}-7abc-8def-0123456789ab`;
const QUESTION_IDS = Array.from({ length: 21 }, (_, n) => questionId(n));
const formPath = `/orgs/${ORG_ID}/events/${EVENT_ID}/form`;

type Option = { id: string; label: string };
type Question = {
  id: string;
  position: number;
  label: string;
  kind: 'text' | 'choice';
  required: boolean;
  options: Option[];
};
type Body = { label: string; kind: 'text' | 'choice'; required: boolean; options: { id?: string; label: string }[] };

type EventStatus = 'draft' | 'published' | 'cancelled';

/** Khóa của Sự kiện/BTC (Story 7.4-b) trên `EventDetail`. */
type Lock = { lock: { lockedAt: string } | null; organizationLocked: boolean };

const event = (status: EventStatus = 'draft', lock: Lock = { lock: null, organizationLocked: false }) => ({
  id: EVENT_ID,
  organizationId: ORG_ID,
  slug: 'giai-co-vua-mo-rong-a2b3',
  name: 'Giải cờ vua mở rộng',
  status,
  startsAt: '2026-11-16T07:00:00+07:00',
  endsAt: '2026-11-16T17:00:00+07:00',
  effectiveEndAt: '2026-11-16T23:59:59+07:00',
  endedManuallyAt: null,
  venue: null,
  description: null,
  refundPolicy: null,
  imageKey: null,
  imageUrl: null,
  payoutAccountId: null,
  payoutAccount: null,
  maxTicketsPerOrder: 10,
  createdAt: '2026-11-03T03:00:00+07:00',
  updatedAt: '2026-11-03T03:00:00+07:00',
  ...lock,
});

const level = (n: number, overrides: Partial<Question> = {}): Question => ({
  id: questionId(n),
  position: n,
  label: 'Trình độ',
  kind: 'choice',
  required: true,
  options: [
    { id: optionId(n * 10), label: 'Mới chơi' },
    { id: optionId(n * 10 + 1), label: 'Trung bình' },
    { id: optionId(n * 10 + 2), label: 'Khá' },
  ],
  ...overrides,
});
const club = (n: number, overrides: Partial<Question> = {}): Question => ({
  id: questionId(n),
  position: n,
  label: 'Câu lạc bộ',
  kind: 'text',
  required: false,
  options: [],
  ...overrides,
});

const key = (label: string) => label.trim().toLowerCase();
const invalidOptions = (body: Body) =>
  body.kind === 'choice'
    ? body.options.length < 2 ||
      body.options.length > 20 ||
      new Set(body.options.map((o) => key(o.label))).size !== body.options.length
    : body.options.length > 0;

/**
 * API giả có trạng thái: Sự kiện nháp + câu hỏi riêng của form. `intercept(key)` trả reply thì dùng reply đó thay
 * handler (vd. 500 lần đầu), `undefined` thì handler chạy như thường.
 */
async function openApi(
  page: Page,
  seeded: Question[] = [],
  intercept: (key: string) => Reply | undefined = () => undefined,
  initialStatus: EventStatus = 'draft',
): Promise<{ calls: Call[]; questions: Question[]; state: { status: EventStatus } & Lock }> {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const questions = [...seeded];
  const state: { status: EventStatus } & Lock = { status: initialStatus, lock: null, organizationLocked: false };
  let nextQuestion = seeded.length;
  /** Phương án mới: id `0b50`…`0b99`, không trùng id phương án của câu hỏi dựng sẵn. */
  let nextOption = 50;
  const renumber = () => questions.forEach((q, position) => (q.position = position));
  const optionsOf = (body: Body, current: Option[] = []): Option[] =>
    body.kind === 'choice'
      ? body.options.map((o) => ({
          id: o.id && current.some((c) => c.id === o.id) ? o.id : optionId(nextOption++),
          label: o.label.trim(),
        }))
      : [];
  const validation = (): Reply => apiError(400, 'VALIDATION_FAILED', { issues: [{ path: 'options', code: 'custom' }] });

  const perQuestion = Object.fromEntries(
    QUESTION_IDS.flatMap((id): [string, Handler][] => [
      [
        `PATCH ${formPath}/questions/${id}`,
        (request) => {
          const index = questions.findIndex((q) => q.id === id);
          if (index < 0) return apiError(404, 'FORM_QUESTION_NOT_FOUND');
          const body = request.postDataJSON() as Body;
          if (invalidOptions(body)) return validation();
          const current = questions[index]!;
          questions[index] = {
            ...current,
            label: body.label.trim(),
            kind: body.kind,
            required: body.required,
            options: optionsOf(body, current.options),
          };
          return { status: 200, body: questions[index] };
        },
      ],
      [
        `DELETE ${formPath}/questions/${id}`,
        () => {
          const index = questions.findIndex((q) => q.id === id);
          if (index < 0) return apiError(404, 'FORM_QUESTION_NOT_FOUND');
          questions.splice(index, 1);
          renumber();
          return { status: 204 };
        },
      ],
    ]),
  );
  const handlers: Record<string, Handler> = {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET /orgs/${ORG_ID}/events/${EVENT_ID}`]: () => ({ status: 200, body: event(state.status, state) }),
    [`PATCH /orgs/${ORG_ID}/events/${EVENT_ID}`]: () => ({ status: 200, body: event(state.status) }),
    [`GET ${formPath}`]: () => ({ status: 200, body: { questions } }),
    [`POST ${formPath}/questions`]: (request) => {
      if (questions.length >= 20) return apiError(409, 'FORM_QUESTION_LIMIT_REACHED', { limit: 20 });
      const body = request.postDataJSON() as Body;
      if (invalidOptions(body)) return validation();
      const created: Question = {
        id: questionId(nextQuestion++),
        position: questions.length,
        label: body.label.trim(),
        kind: body.kind,
        required: body.required,
        options: optionsOf(body),
      };
      questions.push(created);
      return { status: 201, body: created };
    },
    [`PUT ${formPath}/order`]: (request) => {
      const ids = (request.postDataJSON() as { questionIds: string[] }).questionIds;
      const same = ids.length === questions.length && ids.every((id) => questions.some((q) => q.id === id));
      if (!same || new Set(ids).size !== ids.length) {
        return apiError(400, 'VALIDATION_FAILED', { issues: [{ path: 'questionIds', code: 'custom' }] });
      }
      questions.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      renumber();
      return { status: 200, body: { questions } };
    },
    ...perQuestion,
  };
  // Story 7.1: Sự kiện đã hủy → mọi lệnh ghi form trả 409 `EVENT_CANCELLED` (câu của api).
  const cancelledWrite = (key: string): Reply | undefined =>
    state.status === 'cancelled' && !key.startsWith('GET ') && key.includes('/form')
      ? { status: 409, body: { error: { code: 'EVENT_CANCELLED', message: EVENT_CANCELLED_MESSAGE, details: null } } }
      : undefined;
  // Story 7.4-b: Sự kiện bị khóa → mọi lệnh ghi form trả 409 `EVENT_LOCKED` (sau "đã hủy", như api).
  const lockedWrite = (key: string): Reply | undefined =>
    state.lock && !key.startsWith('GET ') && key.includes('/form')
      ? { status: 409, body: { error: { code: 'EVENT_LOCKED', message: EVENT_LOCKED_MESSAGE, details: null } } }
      : undefined;
  const intercepted = Object.fromEntries(
    Object.entries(handlers).map(([key, handler]): [string, Handler] => [
      key,
      (request) => intercept(key) ?? cancelledWrite(key) ?? lockedWrite(key) ?? handler(request),
    ]),
  );
  const calls = await mockOrganizerApi(page, intercepted);
  return { calls, questions, state };
}

const EVENT_CANCELLED_MESSAGE = 'Sự kiện đã hủy, không sửa được nữa.';

const writes = (calls: Call[]) => calls.filter((c) => c.method !== 'GET');
const formWrites = (calls: Call[]) => writes(calls).filter((c) => c.path.startsWith(formPath));
const dialog = (page: Page) => page.getByRole('dialog');
const inDialog = (page: Page, label: string) => dialog(page).getByLabel(label, { exact: true });
const rows = (page: Page) => page.locator('[data-slot="form-question-row"]');
const preview = (page: Page) =>
  page.locator('[data-slot="purchase-form-preview-card"] [data-slot="purchase-form-preview"]');
const previewFields = (page: Page) => preview(page).locator('[data-slot="purchase-form-field"]');
const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Tên các trường của một phần xem trước theo thứ tự (nhãn, bỏ dấu `*` và "(bắt buộc)"). */
const fieldNames = (fields: ReturnType<Page['locator']>) =>
  fields.evaluateAll((elements) =>
    elements.map((el) => {
      const label = el.querySelector('legend, label');
      const text = (label?.firstElementChild ?? label)?.textContent ?? '';
      return text.trim();
    }),
  );

test('wizard bước 3: trường mặc định chỉ đọc; thêm "Trình độ" (lựa chọn, bắt buộc) → hiện ngay ở danh sách và xem trước; tab "Form mua" thấy đúng câu đó', async ({
  page,
}) => {
  const { calls } = await openApi(page);
  await page.goto(`${base}/thiet-lap?buoc=3`);
  await expect(page.getByText('Bước 3/4 · Form mua')).toBeVisible();

  const defaults = page.locator('[data-slot="purchase-form-default-field"]');
  // Năm trường mặc định như form thật ở Checkout (29/12/2026: thêm Giới tính, Tuổi; bỏ ghi chú thời còn đăng nhập).
  await expect(defaults).toHaveText([
    'Họ tênBắt buộc',
    'Số điện thoạiBắt buộc',
    'EmailBắt buộc · Vé và Mã QR vé gửi về email này',
    'Giới tínhBắt buộc · Nam hoặc Nữ',
    'TuổiBắt buộc · từ 1 đến 120',
  ]);
  await expect(page.getByText(/tài khoản chưa có|Tự điền từ tài khoản/)).toHaveCount(0);
  await expect(defaults.locator('input, button, textarea')).toHaveCount(0);
  await expect(preview(page).getByRole('textbox', { name: /^Họ tên/ })).toHaveAttribute('readonly', '');
  await expect(preview(page).getByRole('textbox', { name: /^Số điện thoại/ })).toHaveAttribute('readonly', '');
  await expect(preview(page).getByRole('textbox', { name: /^Email/ })).toHaveAttribute('readonly', '');
  // Ô xem trước không là điểm dừng Tab; Enter trong ô không gửi form wizard (không PATCH, không sang bước 4).
  const previewName = preview(page).getByRole('textbox', { name: /^Họ tên/ });
  await expect(previewName).toHaveAttribute('tabindex', '-1');
  await previewName.focus();
  await previewName.press('Enter');
  await expect(page.getByText('Bước 3/4 · Form mua')).toBeVisible();
  await expect(page.getByText('Chưa có câu hỏi riêng.')).toBeVisible();

  await page.getByRole('button', { name: 'Thêm câu hỏi' }).click();
  await expect(dialog(page).getByRole('heading', { name: 'Thêm câu hỏi' })).toBeVisible();
  await inDialog(page, 'Câu hỏi').fill('Trình độ');
  await dialog(page).getByRole('radio', { name: 'Lựa chọn (chọn một)' }).check();
  await dialog(page).getByRole('checkbox', { name: 'Bắt buộc trả lời' }).click();
  await inDialog(page, 'Phương án 1').fill('Mới chơi');
  await inDialog(page, 'Phương án 2').fill('Trung bình');
  await dialog(page).getByRole('button', { name: 'Thêm phương án' }).click();
  await expect(inDialog(page, 'Phương án 3')).toBeFocused();
  await inDialog(page, 'Phương án 3').fill('Khá');
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();

  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Trình độ');
  await expect(rows(page).first()).toContainText('Lựa chọn (chọn một) · Bắt buộc');
  await expect(rows(page).first()).toContainText('Mới chơi · Trung bình · Khá');
  const group = preview(page).getByRole('group', { name: /Trình độ/ });
  await expect(group).toBeVisible();
  await expect(group.getByRole('radio')).toHaveCount(3);
  await expect(group).toContainText('(bắt buộc)');
  // Vẫn ở bước 3: submit trong `Dialog` không gửi form wizard.
  await expect(page.getByText('Bước 3/4 · Form mua')).toBeVisible();
  expect(writes(calls)).toEqual([
    {
      method: 'POST',
      path: `${formPath}/questions`,
      body: {
        label: 'Trình độ',
        kind: 'choice',
        required: true,
        options: [{ label: 'Mới chơi' }, { label: 'Trung bình' }, { label: 'Khá' }],
      },
    },
  ]);

  await page.goto(`${base}?tab=form-mua`);
  await expect(page.getByRole('tab', { name: 'Form mua' })).toHaveAttribute('aria-selected', 'true');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Trình độ');
  await expect(preview(page).getByRole('group', { name: /Trình độ/ }).getByRole('radio')).toHaveCount(3);
  // Story 12.3: radio xem trước là `radio-filter` tắt kiểu Form mua: vòng 20px, viền `input-border`, nền `sunken`.
  const option = preview(page).getByRole('group', { name: /Trình độ/ }).getByRole('radio').first();
  await expect(option).toBeDisabled();
  await expect(option).toHaveCSS('appearance', 'none');
  await expect(option).toHaveCSS('width', '20px');
  await expect(option).toHaveCSS('border-top-color', 'rgb(137, 140, 125)');
  await expect(option).toHaveCSS('background-color', 'rgb(234, 234, 226)');
});

test('lỗi phương án: còn 1 phương án → lỗi tại danh sách; "Khá" và " khá " → lỗi tại ô trùng; không gọi api', async ({
  page,
}) => {
  const { calls } = await openApi(page);
  await page.goto(`${base}?tab=form-mua`);
  await page.getByRole('button', { name: 'Thêm câu hỏi' }).click();
  await inDialog(page, 'Câu hỏi').fill('Trình độ');
  await dialog(page).getByRole('radio', { name: 'Lựa chọn (chọn một)' }).check();
  await inDialog(page, 'Phương án 1').fill('Khá');
  await dialog(page).getByRole('button', { name: 'Xóa phương án 2' }).click();
  await expect(inDialog(page, 'Phương án 1')).toBeFocused();
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();
  await expect(dialog(page).getByText('Câu lựa chọn cần ít nhất 2 phương án.')).toBeVisible();
  expect(formWrites(calls)).toEqual([]);

  await dialog(page).getByRole('button', { name: 'Thêm phương án' }).click();
  await expect(dialog(page).getByText('Câu lựa chọn cần ít nhất 2 phương án.')).toHaveCount(0);
  await inDialog(page, 'Phương án 2').fill(' khá ');
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();
  await expect(dialog(page).getByText('Các phương án không được trùng nhau.')).toBeVisible();
  await expect(dialog(page).getByText('Trùng với một phương án ở trên.')).toBeVisible();
  await expect(inDialog(page, 'Phương án 2')).toHaveAttribute('aria-invalid', 'true');
  await expect(inDialog(page, 'Phương án 1')).not.toHaveAttribute('aria-invalid', 'true');
  expect(formWrites(calls)).toEqual([]);

  // Sửa ô trước của cặp trùng → bỏ lỗi ở cả ô sau.
  await inDialog(page, 'Phương án 1').fill('Khá ');
  await expect(dialog(page).getByText('Trùng với một phương án ở trên.')).toHaveCount(0);
  await expect(inDialog(page, 'Phương án 2')).not.toHaveAttribute('aria-invalid', 'true');

  // Ô phương án trống → lỗi tại ô đó.
  await inDialog(page, 'Phương án 1').fill('Khá');
  await inDialog(page, 'Phương án 2').fill('');
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();
  await expect(dialog(page).getByText('Nhập phương án hoặc xóa ô này.')).toBeVisible();
  expect(formWrites(calls)).toEqual([]);

  await inDialog(page, 'Phương án 2').fill('Trung bình');
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  expect(formWrites(calls).map((c) => c.method)).toEqual(['POST']);
});

test('sửa nhãn: Dialog điền sẵn; PATCH giữ id phương án; danh sách và xem trước đổi theo', async ({ page }) => {
  const { calls } = await openApi(page, [level(0)]);
  await page.goto(`${base}?tab=form-mua`);
  await page.getByRole('button', { name: 'Sửa Trình độ' }).click();
  await expect(dialog(page).getByRole('heading', { name: 'Sửa câu hỏi' })).toBeVisible();
  await expect(inDialog(page, 'Câu hỏi')).toHaveValue('Trình độ');
  await expect(dialog(page).getByRole('radio', { name: 'Lựa chọn (chọn một)' })).toBeChecked();
  await expect(dialog(page).getByRole('checkbox', { name: 'Bắt buộc trả lời' })).toBeChecked();
  await expect(inDialog(page, 'Phương án 3')).toHaveValue('Khá');
  await inDialog(page, 'Câu hỏi').fill('Trình độ cờ vua');
  await dialog(page).getByRole('button', { name: 'Lưu', exact: true }).click();

  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page).first()).toContainText('Trình độ cờ vua');
  await expect(preview(page).getByRole('group', { name: /Trình độ cờ vua/ })).toBeVisible();
  expect(formWrites(calls)).toEqual([
    {
      method: 'PATCH',
      path: `${formPath}/questions/${questionId(0)}`,
      body: {
        label: 'Trình độ cờ vua',
        kind: 'choice',
        required: true,
        options: [
          { id: optionId(0), label: 'Mới chơi' },
          { id: optionId(1), label: 'Trung bình' },
          { id: optionId(2), label: 'Khá' },
        ],
      },
    },
  ]);
});

test('xóa qua Dialog nêu hậu quả: "Hủy" không gọi api; "Xóa" → 204, câu hỏi biến mất khỏi danh sách và xem trước', async ({
  page,
}) => {
  const { calls } = await openApi(page, [club(0), level(1)]);
  await page.goto(`${base}?tab=form-mua`);
  await expect(rows(page)).toHaveCount(2);

  await page.getByRole('button', { name: 'Xóa Câu lạc bộ' }).click();
  await expect(dialog(page).getByRole('heading', { name: 'Xóa câu hỏi Câu lạc bộ?' })).toBeVisible();
  await expect(dialog(page)).toContainText('Đơn đã đặt vẫn giữ câu trả lời cũ.');
  await dialog(page).getByRole('button', { name: 'Hủy' }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(formWrites(calls)).toEqual([]);

  await page.getByRole('button', { name: 'Xóa Câu lạc bộ' }).click();
  await dialog(page).getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Đã xóa câu hỏi.')).toBeVisible();
  // Nút "Xóa" của hàng đã mất: focus sang "Thêm câu hỏi", không rơi về body.
  await expect(page.getByRole('button', { name: 'Thêm câu hỏi' })).toBeFocused();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Trình độ');
  await expect(preview(page).getByRole('textbox', { name: /^Câu lạc bộ/ })).toHaveCount(0);
  expect(formWrites(calls)).toEqual([
    { method: 'DELETE', path: `${formPath}/questions/${questionId(0)}`, body: null },
  ]);
});

test('sắp thứ tự: "Lên" ở câu thứ hai → đổi ở danh sách và xem trước, PUT order; tải lại vẫn đúng', async ({ page }) => {
  const { calls } = await openApi(page, [club(0), level(1)]);
  await page.goto(`${base}?tab=form-mua`);
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Lên Câu lạc bộ' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Xuống Trình độ' })).toBeDisabled();
  expect(await fieldNames(previewFields(page))).toEqual(['Họ tên', 'Số điện thoại', 'Email', 'Giới tính', 'Tuổi', 'Câu lạc bộ', 'Trình độ']);

  await page.getByRole('button', { name: 'Lên Trình độ' }).click();
  await expect(rows(page).nth(0)).toContainText('Trình độ');
  await expect(rows(page).nth(1)).toContainText('Câu lạc bộ');
  await expect
    .poll(() => fieldNames(previewFields(page)))
    .toEqual(['Họ tên', 'Số điện thoại', 'Email', 'Giới tính', 'Tuổi', 'Trình độ', 'Câu lạc bộ']);
  // Câu vừa lên đầu: nút "Lên" tắt, focus sang "Xuống" của cùng hàng.
  await expect(page.getByRole('button', { name: 'Lên Trình độ' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Xuống Trình độ' })).toBeFocused();
  expect(formWrites(calls)).toEqual([
    { method: 'PUT', path: `${formPath}/order`, body: { questionIds: [questionId(1), questionId(0)] } },
  ]);

  await page.reload();
  await expect(rows(page).nth(0)).toContainText('Trình độ');
  await expect(rows(page).nth(1)).toContainText('Câu lạc bộ');
  expect(await fieldNames(previewFields(page))).toEqual(['Họ tên', 'Số điện thoại', 'Email', 'Giới tính', 'Tuổi', 'Trình độ', 'Câu lạc bộ']);
});

test('"Xuống" ở câu đầu trong ba câu → focus vẫn ở nút "Xuống" của câu đó', async ({ page }) => {
  const { calls } = await openApi(page, [club(0, { label: 'A' }), club(1, { label: 'B' }), club(2, { label: 'C' })]);
  await page.goto(`${base}?tab=form-mua`);
  await expect(rows(page)).toHaveCount(3);
  await page.getByRole('button', { name: 'Xuống A' }).click();
  await expect(rows(page).nth(0)).toContainText('B');
  await expect(rows(page).nth(1)).toContainText('A');
  await expect(page.getByRole('button', { name: 'Xuống A' })).toBeFocused();
  expect(formWrites(calls)).toEqual([
    { method: 'PUT', path: `${formPath}/order`, body: { questionIds: [questionId(1), questionId(0), questionId(2)] } },
  ]);
});

test('sắp thứ tự khi danh sách vừa đổi ở nơi khác (400) → toast, tải lại danh sách', async ({ page }) => {
  const { questions } = await openApi(page, [club(0, { label: 'A' }), club(1, { label: 'B' })]);
  await page.goto(`${base}?tab=form-mua`);
  await expect(rows(page)).toHaveCount(2);
  questions.push(club(2, { label: 'C' }));
  await page.getByRole('button', { name: 'Lên B' }).click();
  await expect(page.getByText('Danh sách câu hỏi vừa thay đổi. Đã tải lại, hãy thử lại.')).toBeVisible();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(0)).toContainText('A');
});

test('sắp thứ tự lỗi 500 → banner "Chưa đổi được thứ tự"; "Thử lại" gửi lại PUT và thành công', async ({ page }) => {
  let failed = false;
  const { calls } = await openApi(page, [club(0, { label: 'A' }), club(1, { label: 'B' })], (key) => {
    if (key !== `PUT ${formPath}/order` || failed) return undefined;
    failed = true;
    return apiError(500, 'INTERNAL_ERROR');
  });
  await page.goto(`${base}?tab=form-mua`);
  await page.getByRole('button', { name: 'Lên B' }).click();
  await expect(page.getByText('Chưa đổi được thứ tự')).toBeVisible();
  await expect(rows(page).nth(0)).toContainText('A');

  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(rows(page).nth(0)).toContainText('B');
  await expect(page.getByText('Chưa đổi được thứ tự')).toHaveCount(0);
  const body = { questionIds: [questionId(1), questionId(0)] };
  expect(formWrites(calls)).toEqual([
    { method: 'PUT', path: `${formPath}/order`, body },
    { method: 'PUT', path: `${formPath}/order`, body },
  ]);
});

test('câu "Văn bản" (mặc định): POST options []; sửa câu lựa chọn thành "Văn bản" → PATCH options []', async ({
  page,
}) => {
  const { calls } = await openApi(page, [level(0)]);
  await page.goto(`${base}?tab=form-mua`);
  await page.getByRole('button', { name: 'Thêm câu hỏi' }).click();
  await expect(dialog(page).getByRole('radio', { name: 'Văn bản', exact: true })).toBeChecked();
  await expect(inDialog(page, 'Phương án 1')).toHaveCount(0);
  await inDialog(page, 'Câu hỏi').fill('Câu lạc bộ');
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(1)).toContainText('Câu lạc bộ');
  await expect(rows(page).nth(1)).toContainText('Văn bản · Không bắt buộc');
  await expect(preview(page).getByRole('textbox', { name: 'Câu lạc bộ', exact: true })).toHaveAttribute('readonly', '');

  await page.getByRole('button', { name: 'Sửa Trình độ' }).click();
  await dialog(page).getByRole('radio', { name: 'Văn bản', exact: true }).check();
  await expect(inDialog(page, 'Phương án 1')).toHaveCount(0);
  await dialog(page).getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page).nth(0)).toContainText('Văn bản · Bắt buộc');
  await expect(preview(page).getByRole('group', { name: /Trình độ/ })).toHaveCount(0);
  await expect(preview(page).getByRole('textbox', { name: /^Trình độ/ })).toBeVisible();
  expect(formWrites(calls)).toEqual([
    {
      method: 'POST',
      path: `${formPath}/questions`,
      body: { label: 'Câu lạc bộ', kind: 'text', required: false, options: [] },
    },
    {
      method: 'PATCH',
      path: `${formPath}/questions/${questionId(0)}`,
      body: { label: 'Trình độ', kind: 'text', required: true, options: [] },
    },
  ]);
});

test('sửa câu hỏi đã bị xóa ở nơi khác (404) → toast "Câu hỏi này không còn nữa.", Dialog đóng, hàng biến mất', async ({
  page,
}) => {
  const { questions } = await openApi(page, [level(0)]);
  await page.goto(`${base}?tab=form-mua`);
  await page.getByRole('button', { name: 'Sửa Trình độ' }).click();
  await expect(dialog(page)).toBeVisible();
  questions.splice(0);
  await inDialog(page, 'Câu hỏi').fill('Trình độ cờ vua');
  await dialog(page).getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page.getByText('Câu hỏi này không còn nữa.')).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText('Chưa có câu hỏi riêng.')).toBeVisible();
});

test('tải form lỗi 500 → banner "Chưa tải được form mua"; "Thử lại" tải lại danh sách', async ({ page }) => {
  let failing = true;
  await openApi(page, [level(0)], (key) =>
    failing && key === `GET ${formPath}` ? apiError(500, 'INTERNAL_ERROR') : undefined,
  );
  await page.goto(`${base}?tab=form-mua`);
  await expect(page.getByText('Chưa tải được form mua')).toBeVisible();
  await expect(rows(page)).toHaveCount(0);

  failing = false;
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Trình độ');
  await expect(page.getByText('Chưa tải được form mua')).toHaveCount(0);
});

test('xóa lỗi 500 → "Chưa xóa được" trong Dialog, hàng vẫn còn', async ({ page }) => {
  const { calls } = await openApi(page, [level(0)], (key) =>
    key === `DELETE ${formPath}/questions/${questionId(0)}` ? apiError(500, 'INTERNAL_ERROR') : undefined,
  );
  await page.goto(`${base}?tab=form-mua`);
  await page.getByRole('button', { name: 'Xóa Trình độ' }).click();
  await dialog(page).getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(dialog(page).getByText('Chưa xóa được')).toBeVisible();
  await expect(dialog(page)).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Hủy' }).click();
  await expect(rows(page)).toHaveCount(1);
  expect(formWrites(calls)).toEqual([{ method: 'DELETE', path: `${formPath}/questions/${questionId(0)}`, body: null }]);
});

test('xóa câu hỏi đã bị xóa ở nơi khác (404) → toast "Câu hỏi này không còn nữa.", Dialog đóng, hàng biến mất', async ({
  page,
}) => {
  const { questions } = await openApi(page, [level(0)]);
  await page.goto(`${base}?tab=form-mua`);
  await page.getByRole('button', { name: 'Xóa Trình độ' }).click();
  await expect(dialog(page)).toBeVisible();
  questions.splice(0);
  await dialog(page).getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(page.getByText('Câu hỏi này không còn nữa.')).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
});

test('409 đủ 20 câu khi thêm (danh sách vừa đổi ở nơi khác) → banner giới hạn; "Thêm câu hỏi" tắt sau khi tải lại', async ({
  page,
}) => {
  const { questions } = await openApi(page, [club(0, { label: 'Câu 1' })]);
  await page.goto(`${base}?tab=form-mua`);
  await expect(rows(page)).toHaveCount(1);
  for (let n = 1; n < 20; n++) questions.push(club(n, { label: `Câu ${n + 1}` }));
  await page.getByRole('button', { name: 'Thêm câu hỏi' }).click();
  await inDialog(page, 'Câu hỏi').fill('Câu 21');
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();
  await expect(dialog(page).getByText('Chưa lưu được câu hỏi')).toBeVisible();
  await expect(
    dialog(page).getByText('Mỗi Sự kiện tối đa 20 câu hỏi. Xóa bớt câu hỏi để thêm câu mới.'),
  ).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Hủy' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(20);
  await expect(page.getByRole('button', { name: 'Thêm câu hỏi' })).toBeDisabled();
});

test('server báo VALIDATION_FAILED tại options.1.label → lỗi tại ô "Phương án 2"', async ({ page }) => {
  await openApi(page, [], (key) =>
    key === `POST ${formPath}/questions`
      ? apiError(400, 'VALIDATION_FAILED', { issues: [{ path: 'options.1.label', code: 'too_big' }] })
      : undefined,
  );
  await page.goto(`${base}?tab=form-mua`);
  await page.getByRole('button', { name: 'Thêm câu hỏi' }).click();
  await inDialog(page, 'Câu hỏi').fill('Trình độ');
  await dialog(page).getByRole('radio', { name: 'Lựa chọn (chọn một)' }).check();
  await inDialog(page, 'Phương án 1').fill('Mới chơi');
  await inDialog(page, 'Phương án 2').fill('Khá');
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();
  await expect(inDialog(page, 'Phương án 2')).toHaveAttribute('aria-invalid', 'true');
  await expect(inDialog(page, 'Phương án 1')).not.toHaveAttribute('aria-invalid', 'true');
  await expect(dialog(page).getByText('Phương án tối đa 100 ký tự.')).toBeVisible();
});

test('bước 4: mục "Form mua" hiện đúng các trường và câu hỏi như xem trước ở bước 3; có phần mở bán', async ({
  page,
}) => {
  await openApi(page, [level(0), club(1)]);
  await page.goto(`${base}/thiet-lap?buoc=3`);
  await expect(rows(page)).toHaveCount(2);
  const atStep3 = await fieldNames(previewFields(page));
  expect(atStep3).toEqual(['Họ tên', 'Số điện thoại', 'Email', 'Giới tính', 'Tuổi', 'Trình độ', 'Câu lạc bộ']);

  await page.getByRole('button', { name: 'Tiếp' }).click();
  await expect(page.getByText('Bước 4/4 · Xem trước & mở bán')).toBeVisible();
  const review = page.locator('[data-slot="purchase-form-review"]');
  await expect(review.getByRole('heading', { name: 'Form mua' })).toBeVisible();
  const reviewFields = review.locator('[data-slot="purchase-form-field"]');
  await expect(reviewFields).toHaveCount(7);
  expect(await fieldNames(reviewFields)).toEqual(atStep3);
  await expect(review.getByRole('group', { name: /Trình độ/ }).getByRole('radio')).toHaveCount(3);
  await expect(page.getByText('Sắp có', { exact: true })).toHaveCount(0);
  await expect(page.locator('[data-slot="publish-panel"]').getByRole('heading', { name: 'Mở bán' })).toBeVisible();
  await expect(page.getByText('Đã đủ điều kiện mở bán.')).toBeVisible();
});

test('đủ 20 câu hỏi: "Thêm câu hỏi" tắt kèm lý do', async ({ page }) => {
  await openApi(page, Array.from({ length: 20 }, (_, n) => club(n, { label: `Câu ${n + 1}` })));
  await page.goto(`${base}?tab=form-mua`);
  await expect(rows(page)).toHaveCount(20);
  await expect(page.getByRole('button', { name: 'Thêm câu hỏi' })).toBeDisabled();
  await expect(page.getByText('Đã đủ 20 câu hỏi. Xóa bớt để thêm câu mới.')).toBeVisible();
});

// ---------------------------------------------------------------------------------------------------------------
// Story 7.1-b: Sự kiện đã hủy → tab "Form mua" chỉ đọc
// ---------------------------------------------------------------------------------------------------------------

const READ_ONLY_BANNER = 'Sự kiện đã hủy, không sửa được Form mua.';

async function expectReadOnly(page: Page) {
  await expect(page.getByText(READ_ONLY_BANNER)).toBeVisible();
  const review = page.locator('[data-slot="purchase-form-review"]');
  await expect(review.getByRole('heading', { name: 'Form mua' })).toBeVisible();
  // Trình sửa không còn: không thêm/sửa/xóa/sắp thứ tự.
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('[data-slot="purchase-form-read-only"]').getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Thêm câu hỏi' })).toHaveCount(0);
}

test('Sự kiện đã hủy: tab "Form mua" là banner + bản xem trước chỉ đọc đúng các câu hỏi; không gọi lệnh ghi nào', async ({
  page,
}) => {
  const { calls } = await openApi(page, [level(0), club(1)], undefined, 'cancelled');
  await page.goto(`${base}?tab=form-mua`);
  await expectReadOnly(page);
  const reviewFields = page.locator('[data-slot="purchase-form-review"] [data-slot="purchase-form-field"]');
  await expect(reviewFields).toHaveCount(7);
  expect(await fieldNames(reviewFields)).toEqual(['Họ tên', 'Số điện thoại', 'Email', 'Giới tính', 'Tuổi', 'Trình độ', 'Câu lạc bộ']);
  expect(writes(calls)).toEqual([]);
});

test('thêm câu hỏi trên trang cũ (Sự kiện vừa bị hủy) → 409 EVENT_CANCELLED: Sự kiện tải lại, tab thành chỉ đọc', async ({
  page,
}) => {
  const { calls, state } = await openApi(page, [club(0)], undefined, 'published');
  await page.goto(`${base}?tab=form-mua`);
  await expect(rows(page)).toHaveCount(1);
  state.status = 'cancelled';
  await page.getByRole('button', { name: 'Thêm câu hỏi' }).click();
  await inDialog(page, 'Câu hỏi').fill('Size áo');
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();
  await expectReadOnly(page);
  await expect(dialog(page)).toHaveCount(0);
  expect(formWrites(calls)).toHaveLength(1);
});

test('"Lên" trên trang cũ (Sự kiện vừa bị hủy) → 409 EVENT_CANCELLED: tab thành chỉ đọc, thứ tự giữ như server', async ({
  page,
}) => {
  const { state } = await openApi(page, [level(0), club(1)], undefined, 'published');
  await page.goto(`${base}?tab=form-mua`);
  await expect(rows(page)).toHaveCount(2);
  state.status = 'cancelled';
  await page.getByRole('button', { name: 'Lên Câu lạc bộ' }).click();
  await expectReadOnly(page);
  expect(
    await fieldNames(page.locator('[data-slot="purchase-form-review"] [data-slot="purchase-form-field"]')),
  ).toEqual(['Họ tên', 'Số điện thoại', 'Email', 'Giới tính', 'Tuổi', 'Trình độ', 'Câu lạc bộ']);
});

test('320px: trình sửa, xem trước và Dialog không cuộn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openApi(page, [
    level(0, {
      label: 'Câu hỏi có nhãn rất dài để kiểm tra xuống dòng ở màn hình hẹp của điện thoại',
      options: [
        { id: optionId(0), label: 'Phương án có nhãn rất dài để kiểm tra xuống dòng ở màn hình hẹp' },
        { id: optionId(1), label: 'Ngắn' },
      ],
    }),
    club(1),
  ]);
  await page.goto(`${base}?tab=form-mua`);
  await expect(rows(page)).toHaveCount(2);
  await expect(preview(page)).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  await page.goto(`${base}/thiet-lap?buoc=3`);
  await expect(rows(page)).toHaveCount(2);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  await page.getByRole('button', { name: /^Sửa Câu hỏi có nhãn rất dài/ }).click();
  await expect(dialog(page)).toBeVisible();
  await expect(inDialog(page, 'Phương án 2')).toHaveValue('Ngắn');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

// ---------------------------------------------------------------------------------------------------------------
// Story 7.4-b: Sự kiện hoặc BTC bị khóa → "Form mua" chỉ đọc
// ---------------------------------------------------------------------------------------------------------------

const EVENT_LOCKED_REASON = 'Sự kiện đang bị Tingee khóa nên không thay đổi được.';
const ORGANIZATION_LOCKED_REASON = 'BTC đang bị Tingee khóa nên không tạo hay thay đổi được Sự kiện.';

async function expectLockedReadOnly(page: Page, reason: string) {
  const readOnly = page.locator('[data-slot="purchase-form-read-only"]');
  await expect(readOnly.locator('[data-slot="status-banner"]')).toHaveText(reason);
  await expect(readOnly.locator('[data-slot="purchase-form-review"]').getByRole('heading', { name: 'Form mua' })).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  await expect(readOnly.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Thêm câu hỏi' })).toHaveCount(0);
}

test('Sự kiện bị khóa: tab "Form mua" là banner lý do khóa + bản xem trước chỉ đọc; không gọi lệnh ghi nào', async ({
  page,
}) => {
  const { calls, state } = await openApi(page, [level(0), club(1)], undefined, 'published');
  state.lock = { lockedAt: '2026-11-30T10:00:00+07:00' };
  await page.goto(`${base}?tab=form-mua`);
  await expectLockedReadOnly(page, EVENT_LOCKED_REASON);
  expect(
    await fieldNames(page.locator('[data-slot="purchase-form-review"] [data-slot="purchase-form-field"]')),
  ).toEqual(['Họ tên', 'Số điện thoại', 'Email', 'Giới tính', 'Tuổi', 'Trình độ', 'Câu lạc bộ']);
  expect(writes(calls)).toEqual([]);
});

test('BTC bị khóa: wizard bước 3 của Sự kiện nháp chỉ đọc kèm lý do BTC bị khóa, không "Lưu nháp"/"Tiếp"', async ({
  page,
}) => {
  const { calls, state } = await openApi(page, [club(0)]);
  state.organizationLocked = true;
  await page.goto(`${base}/thiet-lap?buoc=3`);
  await expect(page.getByText('Bước 3/4 · Form mua')).toBeVisible();
  await expectLockedReadOnly(page, ORGANIZATION_LOCKED_REASON);
  await expect(page.getByRole('button', { name: 'Lưu nháp' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tiếp' })).toHaveCount(0);
  expect(writes(calls)).toEqual([]);
});

test('thêm câu hỏi trên trang cũ (Sự kiện vừa bị khóa) → 409 EVENT_LOCKED: Sự kiện tải lại, tab chỉ đọc kèm lý do khóa', async ({
  page,
}) => {
  const { calls, state } = await openApi(page, [club(0)], undefined, 'published');
  await page.goto(`${base}?tab=form-mua`);
  await expect(rows(page)).toHaveCount(1);
  state.lock = { lockedAt: '2026-11-30T10:00:00+07:00' };
  await page.getByRole('button', { name: 'Thêm câu hỏi' }).click();
  await inDialog(page, 'Câu hỏi').fill('Size áo');
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();
  await expectLockedReadOnly(page, EVENT_LOCKED_REASON);
  await expect(dialog(page)).toHaveCount(0);
  expect(formWrites(calls)).toHaveLength(1);
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.11: bước "Form mua" của wizard và tab "Form mua" (bề mặt dùng chung) theo "Mực & Chanh" (DESIGN.md › Wizard
// tạo, thiết lập Sự kiện, `radio-filter` › Xem trước, input, Nút, thang `rounded`). Năm trường mặc định như Checkout
// (N14 đã xử lý 29/12/2026). Giá trị đọc từ trình duyệt, đối chiếu frontmatter `colors` của DESIGN.md.
// ---------------------------------------------------------------------------------------------------------------

const FORM_LOOK = {
  light: {
    surface: 'rgb(255, 255, 255)',
    sunken: 'rgb(234, 234, 226)',
    text: 'rgb(17, 18, 9)',
    muted: 'rgb(92, 94, 82)',
    border: 'rgb(220, 221, 210)',
    inputBorder: 'rgb(137, 140, 125)',
    brand: 'rgb(198, 241, 53)',
    onBrand: 'rgb(17, 18, 9)',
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
  },
} as const;
type FormLook = (typeof FORM_LOOK)[keyof typeof FORM_LOOK];

const formPill = (locator: Locator) =>
  locator.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= el.getBoundingClientRect().height / 2);
const formHairline = (color: string) => new RegExp(`${color.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`);
const defaultsCard = (page: Page) => page.locator('[data-slot="purchase-form-defaults"]');
const questionsCard = (page: Page) =>
  page
    .locator('[data-slot="purchase-form-editor"] section')
    .filter({ has: page.getByRole('heading', { name: 'Câu hỏi riêng', exact: true }) });
const previewCard = (page: Page) => page.locator('[data-slot="purchase-form-preview-card"]');

/** Thẻ: nền `surface`, bo 24, hairline `border`, đệm 20; tiêu đề `title` 18/24 700. */
async function expectFormCard(card: Locator, title: string, look: FormLook) {
  await expect(card).toHaveCSS('background-color', look.surface);
  await expect(card).toHaveCSS('border-top-left-radius', '24px');
  await expect(card).toHaveCSS('box-shadow', formHairline(look.border));
  await expect(card).toHaveCSS('padding-top', '20px');
  await expect(card).toHaveCSS('padding-left', '20px');
  const heading = card.getByRole('heading', { name: title, exact: true });
  await expect(heading).toHaveCSS('font-size', '18px');
  await expect(heading).toHaveCSS('line-height', '24px');
  await expect(heading).toHaveCSS('font-weight', '700');
}

/**
 * Thẻ Xem trước (29/12/2026): khác màu và nổi lên. Khung mực (`ink`; tối `hover-dark`, sáng hơn thẻ một bậc) bo 28 đệm 12, có
 * bóng đổ; chữ trên khung màu `ink-foreground` / `ink-muted`; bên trong là "màn hình" nền `surface` bo 24 đệm 20 chứa form.
 */
const INK_FRAME = {
  light: { bg: 'rgb(17, 18, 9)', border: '0px' },
  dark: { bg: 'rgb(43, 46, 34)', border: '0px' },
} as const;
async function expectPreviewCard(card: Locator, look: FormLook, scheme: 'light' | 'dark') {
  await expect(card).toHaveCSS('background-color', INK_FRAME[scheme].bg);
  await expect(card).toHaveCSS('border-top-left-radius', '28px');
  await expect(card).toHaveCSS('padding-top', '12px');
  await expect(card).toHaveCSS('border-top-width', INK_FRAME[scheme].border);
  // Bóng đổ thật (lệch xuống, có độ nhòe), không phải hairline 1px của thẻ thường.
  const shadow = await card.evaluate((el) => getComputedStyle(el).boxShadow);
  expect(shadow).toMatch(/0px 24px 48px -16px/);
  const heading = card.getByRole('heading', { name: 'Xem trước', exact: true });
  await expect(heading).toHaveCSS('font-size', '18px');
  await expect(heading).toHaveCSS('font-weight', '700');
  await expect(heading).toHaveCSS('color', 'rgb(243, 245, 234)');
  const caption = card.getByText('Người mua thấy form này khi đặt vé.');
  await expect(caption).toHaveCSS('font-size', '14px');
  await expect(caption).toHaveCSS('color', 'rgb(166, 170, 151)');
  const screen = card.locator('[data-slot="purchase-form-preview-screen"]');
  await expect(screen).toHaveCSS('background-color', look.surface);
  await expect(screen).toHaveCSS('border-top-left-radius', '24px');
  await expect(screen).toHaveCSS('padding-top', '20px');
}

/** Chữ phụ `body-sm` 14/22 400 màu `muted`. */
async function expectFormHint(text: Locator, look: FormLook) {
  await expect(text).toHaveCSS('font-size', '14px');
  await expect(text).toHaveCSS('line-height', '22px');
  await expect(text).toHaveCSS('font-weight', '400');
  await expect(text).toHaveCSS('color', look.muted);
}

for (const scheme of ['light', 'dark'] as const) {
  const look = FORM_LOOK[scheme];

  test.describe(`Story 12.11 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('bước "Form mua" (1280): hai thẻ nền surface bo 24 hairline đệm 20, thẻ Xem trước là khung mực nổi có bóng, tiêu đề title, chữ phụ body-sm muted; "Thêm câu hỏi" button-primary sm; "Lên" ở câu đầu, "Xuống" ở câu cuối tắt opacity .4, nút còn lại opacity 1; ô xem trước nền sunken, chỉ để xem (không nhận chuột), không vào thứ tự Tab; radio xem trước 20px viền input-border nền sunken không mờ; chữ ba trường mặc định như code', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      const { calls } = await openApi(page, [level(0), club(1)]);
      await page.goto(`${base}/thiet-lap?buoc=3`);
      await expect(rows(page)).toHaveCount(2);

      await expectFormCard(defaultsCard(page), 'Trường mặc định', look);
      await expectFormCard(questionsCard(page), 'Câu hỏi riêng', look);
      await expectPreviewCard(previewCard(page), look, scheme);
      await expectFormHint(defaultsCard(page).getByText('Luôn có trong form mua, không sửa được.'), look);
      await expectFormHint(rows(page).nth(0).getByText('Lựa chọn (chọn một) · Bắt buộc'), look);
      await expectFormHint(rows(page).nth(0).getByText('Mới chơi · Trung bình · Khá'), look);
      await expectFormHint(preview(page).getByText(/là câu bắt buộc\.$/), look);

      // Nút: "Thêm câu hỏi" `button-primary` sm; "Lên"/"Xuống"/"Sửa"/"Xóa" `button-secondary` sm.
      const add = page.getByRole('button', { name: 'Thêm câu hỏi' });
      await expect(add).toHaveCSS('background-color', look.brand);
      await expect(add).toHaveCSS('color', look.onBrand);
      await expect(add).toHaveCSS('height', '40px');
      expect(await formPill(add)).toBe(true);
      const disabledMoves = [
        page.getByRole('button', { name: 'Lên Trình độ' }),
        page.getByRole('button', { name: 'Xuống Câu lạc bộ' }),
      ];
      const enabledMoves = [
        page.getByRole('button', { name: 'Xuống Trình độ' }),
        page.getByRole('button', { name: 'Lên Câu lạc bộ' }),
      ];
      for (const button of [...disabledMoves, ...enabledMoves]) {
        await expect(button).toHaveCSS('background-color', look.surface);
        await expect(button).toHaveCSS('border-top-color', look.border);
        await expect(button).toHaveCSS('height', '40px');
        expect(await formPill(button)).toBe(true);
      }
      for (const button of disabledMoves) {
        await expect(button).toBeDisabled();
        await expect(button).toHaveCSS('opacity', '0.4');
      }
      for (const button of enabledMoves) {
        await expect(button).toBeEnabled();
        await expect(button).toHaveCSS('opacity', '1');
      }
      // "Sửa"/"Xóa" của hàng câu hỏi: `button-secondary` sm.
      for (const label of ['Sửa Trình độ', 'Xóa Trình độ']) {
        const button = page.getByRole('button', { name: label });
        await expect(button).toHaveCSS('background-color', look.surface);
        await expect(button).toHaveCSS('border-top-width', '1px');
        await expect(button).toHaveCSS('border-top-color', look.border);
        await expect(button).toHaveCSS('height', '40px');
        expect(await formPill(button)).toBe(true);
      }
      // Hộp "Thêm câu hỏi": nút gửi "Thêm" `button-primary`, "Hủy" `button-secondary`; đóng không lưu.
      await add.click();
      const submit = dialog(page).getByRole('button', { name: 'Thêm', exact: true });
      await expect(submit).toHaveAttribute('type', 'submit');
      await expect(submit).toHaveCSS('background-color', look.brand);
      await expect(submit).toHaveCSS('color', look.onBrand);
      expect(await formPill(submit)).toBe(true);
      const cancel = dialog(page).getByRole('button', { name: 'Hủy', exact: true });
      await expect(cancel).toHaveCSS('background-color', look.surface);
      await expect(cancel).toHaveCSS('border-top-width', '1px');
      await expect(cancel).toHaveCSS('border-top-color', look.border);
      expect(await formPill(cancel)).toBe(true);
      await cancel.click();
      await expect(dialog(page)).toHaveCount(0);
      await expect(rows(page)).toHaveCount(2);
      expect(writes(calls)).toEqual([]);

      // Trường mặc định và thứ tự như Người mua thấy ở Checkout.
      expect(await fieldNames(previewFields(page))).toEqual(['Họ tên', 'Số điện thoại', 'Email', 'Giới tính', 'Tuổi', 'Trình độ', 'Câu lạc bộ']);
      await expectFormHint(preview(page).getByText('Vé và Mã QR vé sẽ gửi về email này.', { exact: true }), look);

      // Phần xem trước chỉ để xem (29/12/2026): không nhận chuột (không hover, không bấm, không đặt con trỏ), không chọn
      // chữ; điểm giữa một ô không trả về ô đó.
      await expect(preview(page)).toHaveCSS('pointer-events', 'none');
      await expect(preview(page)).toHaveCSS('user-select', 'none');
      await expect(preview(page)).toHaveAttribute('aria-label', 'Xem trước form mua (chỉ để xem, không nhập được)');
      const nameInput = preview(page).getByRole('textbox', { name: /^Họ tên/ });
      await nameInput.scrollIntoViewIfNeeded();
      const nameBox = (await nameInput.boundingBox())!;
      // Phần tử nhận chuột ở giữa ô là "màn hình" của thẻ Xem trước phía sau, không phải ô hay phần nào của bản xem trước.
      const hit = await page.evaluate(
        ([x, y]) => {
          const el = document.elementFromPoint(x!, y!);
          return {
            slot: el?.getAttribute('data-slot') ?? null,
            inCard: Boolean(el?.closest('[data-slot="purchase-form-preview-card"]')),
            inPreview: Boolean(el?.closest('[data-slot="purchase-form-preview"]')),
          };
        },
        [nameBox.x + nameBox.width / 2, nameBox.y + nameBox.height / 2],
      );
      expect(hit).toEqual({ slot: 'purchase-form-preview-screen', inCard: true, inPreview: false });
      // Gợi ý và placeholder như Checkout: ví dụ số điện thoại và câu về email nằm dưới ô; ba ô đầu không placeholder.
      await expect(preview(page).getByText('vd. 0912 345 678', { exact: true })).toBeVisible();
      for (const name of [/^Họ tên/, /^Số điện thoại/, /^Email/]) {
        await expect(preview(page).getByRole('textbox', { name })).toHaveAttribute('placeholder', '');
      }
      await expect(preview(page).getByText(/Phần này chỉ để xem, không nhập được\./)).toBeVisible();
      // Giới tính như Checkout: hai radio tắt "Nam", "Nữ"; Tuổi là ô hẹp.
      const gender = preview(page).getByRole('group', { name: /^Giới tính/ });
      await expect(gender.getByRole('radio')).toHaveCount(2);
      await expect(gender).toContainText('Nam');
      await expect(gender).toContainText('Nữ');
      for (const radio of await gender.getByRole('radio').all()) await expect(radio).toBeDisabled();
      expect((await preview(page).getByRole('textbox', { name: /^Tuổi/ }).boundingBox())!.width).toBeLessThanOrEqual(128);

      // Ô xem trước: nền `sunken` (không phải ô nhập thật), viền 1px `input-border`, bo 12, cao 48, chữ 16px; chỉ đọc, ngoài Tab.
      for (const name of [/^Họ tên/, /^Số điện thoại/, /^Email/, /^Tuổi/, /^Câu lạc bộ/]) {
        const box = preview(page).getByRole('textbox', { name });
        await expect(box).toHaveAttribute('readonly', '');
        await expect(box).toHaveAttribute('tabindex', '-1');
        await expect(box).toHaveCSS('background-color', look.sunken);
        await expect(box).toHaveCSS('border-top-width', '1px');
        await expect(box).toHaveCSS('border-top-color', look.inputBorder);
        await expect(box).toHaveCSS('border-top-left-radius', '12px');
        await expect(box).toHaveCSS('height', '48px');
        await expect(box).toHaveCSS('font-size', '16px');
        await expect(box).toHaveCSS('opacity', '1');
      }

      // Radio xem trước (`radio-filter` › Xem trước): 20px, viền `input-border`, nền `sunken`, không mờ; nhãn màu chữ.
      const group = preview(page).getByRole('group', { name: /Trình độ/ });
      const radios = group.getByRole('radio');
      await expect(radios).toHaveCount(3);
      for (const radio of await radios.all()) {
        await expect(radio).toBeDisabled();
        await expect(radio).toHaveCSS('width', '20px');
        await expect(radio).toHaveCSS('height', '20px');
        await expect(radio).toHaveCSS('border-top-color', look.inputBorder);
        await expect(radio).toHaveCSS('background-color', look.sunken);
        await expect(radio).toHaveCSS('opacity', '1');
      }
      const option = group.getByText('Mới chơi', { exact: true });
      await expect(option).toHaveCSS('color', look.text);
      await expect(option).toHaveCSS('opacity', '1');
      await expect(option).toHaveCSS('font-size', '16px');

      // Không vào thứ tự Tab: từ nút cuối của danh sách câu hỏi, Tab bỏ qua cả thẻ xem trước tới "Quay lại" của wizard.
      const alt = browserName === 'webkit' ? 'Alt+' : '';
      const last = page.getByRole('button', { name: 'Xóa Câu lạc bộ' });
      await last.focus();
      await expect(last).toBeFocused();
      await page.keyboard.press(`${alt}Tab`);
      await expect(page.getByRole('button', { name: 'Quay lại' })).toBeFocused();
    });

    test('tab "Form mua" (bề mặt dùng chung; 390, 1280): đang tải thì khối tải bo 24 nền sunken; ba thẻ bo 24 đệm 20; không cuộn ngang', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      await openApi(page, [level(0)]);
      // Giữ phản hồi form: route đăng ký sau chạy trước, xong thì nhường cho API giả.
      await page.route(`**/v1${formPath}`, async (route) => {
        await held;
        await route.fallback();
      });
      await page.goto(`${base}?tab=form-mua`);
      const skeletons = page.locator(
        '[data-slot="purchase-form-editor"] [role="status"][aria-busy="true"] > div[aria-hidden="true"]',
      );
      await expect(skeletons).toHaveCount(2);
      for (const skeleton of await skeletons.all()) {
        await expect(skeleton).toHaveCSS('border-top-left-radius', '24px');
        await expect(skeleton).toHaveCSS('background-color', look.sunken);
      }
      release();
      await expect(rows(page)).toHaveCount(1);
      await page.unroute(`**/v1${formPath}`);

      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await expectFormCard(defaultsCard(page), 'Trường mặc định', look);
        await expectFormCard(questionsCard(page), 'Câu hỏi riêng', look);
        await expectPreviewCard(previewCard(page), look, scheme);
        expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      }
    });
  });
}
