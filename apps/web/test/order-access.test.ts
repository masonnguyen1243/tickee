import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { orderAccessOf, rememberOrderAccess, resetOrderAccessForTest } from '@/lib/order/access';
import { fetchBuyerOrder, orderLivePath, retryPaymentLink } from '@/lib/order/api';

/*
 * Mua vé không đăng nhập: mã truy cập Đơn nhớ ở trình duyệt (`lib/order/access.ts`, bộ nhớ của tab + `localStorage`) và
 * việc chọn đường api theo mã đó (`lib/order/api.ts`: có mã → `/v1/orders/:code…?k=`, không → `/v1/me/orders/:code…`).
 */

const STORAGE_KEY = 'tickee:order-access';
const CODE = 'TK8F3Q2AXM';
const OTHER = 'TK5R8W1CAB';
const TOKEN = 'Zx9_aB3-kLm0Qr7Tu1Vw2y';
const TOKEN_2 = 'aB3-kLm0Qr7Tu1Vw2yZx9_';

/** Mã Đơn hợp lệ thứ `n` (bảng chữ của mã Đơn không có I, L, O, U). */
const codeOf = (n: number) => `TK${String(n).padStart(8, '0')}`;

/** `window.localStorage` giả: `Map` đọc được từ test. */
function stubStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  const localStorage = {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => void store.set(key, value)),
  };
  vi.stubGlobal('window', { localStorage });
  return { store, localStorage };
}

const stored = (store: Map<string, string>): unknown => JSON.parse(store.get(STORAGE_KEY) ?? 'null');

beforeEach(() => {
  resetOrderAccessForTest();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  resetOrderAccessForTest();
});

describe('rememberOrderAccess / orderAccessOf', () => {
  it('nhớ rồi đọc lại theo mã Đơn; Đơn chưa nhớ → null; ghi cả vào localStorage', () => {
    const { store } = stubStorage();
    expect(orderAccessOf(CODE)).toBeNull();
    rememberOrderAccess(CODE, TOKEN);
    expect(orderAccessOf(CODE)).toBe(TOKEN);
    expect(orderAccessOf(OTHER)).toBeNull();
    expect(stored(store)).toEqual([[CODE, TOKEN]]);
  });

  it('mã mới của cùng Đơn thay mã cũ; Đơn vừa ghi đứng cuối', () => {
    const { store } = stubStorage();
    rememberOrderAccess(CODE, TOKEN);
    rememberOrderAccess(OTHER, TOKEN);
    rememberOrderAccess(CODE, TOKEN_2);
    expect(orderAccessOf(CODE)).toBe(TOKEN_2);
    expect(stored(store)).toEqual([
      [OTHER, TOKEN],
      [CODE, TOKEN_2],
    ]);
  });

  it.each([
    ['token null', CODE, null],
    ['token undefined', CODE, undefined],
    ['token rỗng', CODE, ''],
    ['token ngắn hơn 22 ký tự', CODE, TOKEN.slice(1)],
    ['token dài hơn 22 ký tự', CODE, `${TOKEN}A`],
    ['token có ký tự ngoài base64url', CODE, `${TOKEN.slice(0, 21)}=`],
    ['mã Đơn sai dạng', 'tk8f3q2axm', TOKEN],
    ['mã Đơn có ký tự bị loại (O)', 'TKO0000000', TOKEN],
  ])('%s → bỏ qua, không ghi gì', (_label, code, token) => {
    const { store, localStorage } = stubStorage();
    rememberOrderAccess(code, token);
    expect(orderAccessOf(code)).toBeNull();
    expect(localStorage.setItem).not.toHaveBeenCalled();
    expect(store.has(STORAGE_KEY)).toBe(false);
  });

  it('giá trị sai dạng không xóa mã đang nhớ của Đơn đó', () => {
    stubStorage();
    rememberOrderAccess(CODE, TOKEN);
    rememberOrderAccess(CODE, 'sai');
    rememberOrderAccess(CODE, null);
    expect(orderAccessOf(CODE)).toBe(TOKEN);
  });

  it('chỉ nhớ 20 Đơn gần nhất: Đơn thứ 21 đẩy Đơn cũ nhất ra, cả trong localStorage', () => {
    const { store } = stubStorage();
    for (let n = 1; n <= 21; n += 1) rememberOrderAccess(codeOf(n), TOKEN);
    expect(orderAccessOf(codeOf(1))).toBeNull();
    expect(orderAccessOf(codeOf(2))).toBe(TOKEN);
    expect(orderAccessOf(codeOf(21))).toBe(TOKEN);
    const saved = stored(store) as [string, string][];
    expect(saved).toHaveLength(20);
    expect(saved[0]![0]).toBe(codeOf(2));
    expect(saved.at(-1)![0]).toBe(codeOf(21));

    // Ghi lại một Đơn đang nhớ làm nó thành mới nhất: Đơn kế tiếp bị bỏ là Đơn cũ nhất còn lại.
    rememberOrderAccess(codeOf(2), TOKEN_2);
    rememberOrderAccess(codeOf(22), TOKEN);
    expect(orderAccessOf(codeOf(2))).toBe(TOKEN_2);
    expect(orderAccessOf(codeOf(3))).toBeNull();
    expect((stored(store) as unknown[]).length).toBe(20);
  });
});

describe('qua lần tải lại trang (localStorage)', () => {
  it('tab mới (bộ nhớ trống) đọc lại được mã đã lưu', () => {
    const { store } = stubStorage();
    rememberOrderAccess(CODE, TOKEN);
    rememberOrderAccess(OTHER, TOKEN_2);
    // Tải lại trang: bộ nhớ của tab mất, storage còn.
    resetOrderAccessForTest();
    expect(orderAccessOf(CODE)).toBe(TOKEN);
    expect(orderAccessOf(OTHER)).toBe(TOKEN_2);
    // Ghi thêm sau khi nạp: không làm mất các Đơn đã lưu.
    rememberOrderAccess(codeOf(7), TOKEN);
    expect(stored(store)).toEqual([
      [CODE, TOKEN],
      [OTHER, TOKEN_2],
      [codeOf(7), TOKEN],
    ]);
  });

  it('dữ liệu lưu hỏng hay sai dạng bị bỏ qua từng mục, mục hợp lệ vẫn dùng được', () => {
    stubStorage({
      [STORAGE_KEY]: JSON.stringify([
        [CODE, TOKEN],
        ['khong-phai-ma-don', TOKEN],
        [OTHER, 'token-sai'],
        [OTHER],
        'chuoi',
        null,
        { code: OTHER, token: TOKEN },
        [codeOf(9), TOKEN_2, 'thua'],
      ]),
    });
    expect(orderAccessOf(CODE)).toBe(TOKEN);
    expect(orderAccessOf(OTHER)).toBeNull();
    expect(orderAccessOf(codeOf(9))).toBe(TOKEN_2);
  });

  it.each([
    ['không phải JSON', '{{{'],
    ['không phải mảng', JSON.stringify({ [CODE]: TOKEN })],
    ['null', 'null'],
  ])('storage chứa %s → coi như chưa nhớ gì, không ném lỗi; ghi mới vẫn được', (_label, raw) => {
    const { store } = stubStorage({ [STORAGE_KEY]: raw });
    expect(orderAccessOf(CODE)).toBeNull();
    rememberOrderAccess(CODE, TOKEN);
    expect(orderAccessOf(CODE)).toBe(TOKEN);
    expect(stored(store)).toEqual([[CODE, TOKEN]]);
  });

  it('localStorage ném lỗi khi đọc và khi ghi (chế độ riêng tư): vẫn nhớ trong bộ nhớ của tab, không ném', () => {
    const blocked = () => {
      throw new DOMException('Bị chặn', 'SecurityError');
    };
    vi.stubGlobal('window', { localStorage: { getItem: vi.fn(blocked), setItem: vi.fn(blocked) } });
    expect(orderAccessOf(CODE)).toBeNull();
    expect(() => rememberOrderAccess(CODE, TOKEN)).not.toThrow();
    expect(orderAccessOf(CODE)).toBe(TOKEN);
  });

  it('truy cập window.localStorage ném lỗi (trình duyệt chặn hẳn storage) → không ném, vẫn nhớ trong tab', () => {
    vi.stubGlobal(
      'window',
      Object.defineProperty({}, 'localStorage', {
        get() {
          throw new DOMException('Bị chặn', 'SecurityError');
        },
      }),
    );
    expect(orderAccessOf(CODE)).toBeNull();
    expect(() => rememberOrderAccess(CODE, TOKEN)).not.toThrow();
    expect(orderAccessOf(CODE)).toBe(TOKEN);
  });

  it('không có window (render ở server): chỉ dùng bộ nhớ, không ném', () => {
    expect(orderAccessOf(CODE)).toBeNull();
    expect(() => rememberOrderAccess(CODE, TOKEN)).not.toThrow();
    expect(orderAccessOf(CODE)).toBe(TOKEN);
  });
});

describe('đường api của Đơn theo mã truy cập (lib/order/api.ts)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const notFound = () =>
    new Response(JSON.stringify({ error: { code: 'ORDER_NOT_FOUND', message: 'Không tìm thấy Đơn.', details: null } }), {
      status: 404,
      headers: { 'content-type': 'application/json' },
    });

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', 'http://api.test');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockImplementation(() => Promise.resolve(notFound()));
  });
  afterEach(() => {
    fetchMock.mockReset();
  });

  it('không có mã: đường của phiên đăng nhập /v1/me/orders/:code (GET, SSE, payment-link)', async () => {
    expect(orderLivePath(CODE)).toBe(`/me/orders/${CODE}/live`);
    await expect(fetchBuyerOrder(CODE)).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    await expect(retryPaymentLink(CODE)).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    const [get, post] = fetchMock.mock.calls;
    expect(get![0]).toBe(`http://api.test/v1/me/orders/${CODE}`);
    expect(get![1]?.method).toBeUndefined();
    expect(get![1]?.referrerPolicy).toBeUndefined();
    expect(post![0]).toBe(`http://api.test/v1/me/orders/${CODE}/payment-link`);
    expect(post![1]?.method).toBe('POST');
  });

  it('mã đã nhớ bị api từ chối (404): quên mã, lần tải sau đi đường phiên đăng nhập; lỗi khác thì giữ mã', async () => {
    rememberOrderAccess(CODE, TOKEN);
    fetchMock.mockImplementationOnce(() => Promise.resolve(new Response('{}', { status: 500 })));
    await expect(fetchBuyerOrder(CODE)).rejects.toBeDefined();
    expect(orderAccessOf(CODE)).toBe(TOKEN);
    await expect(fetchBuyerOrder(CODE)).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    expect(orderAccessOf(CODE)).toBeNull();
    await expect(fetchBuyerOrder(CODE)).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    expect(fetchMock.mock.calls.at(-1)![0]).toBe(`http://api.test/v1/me/orders/${CODE}`);
  });

  it('có mã đã nhớ: đường /v1/orders/:code…?k=<mã>; GET không gửi Referer (mã nằm trên URL)', async () => {
    rememberOrderAccess(CODE, TOKEN);
    expect(orderLivePath(CODE)).toBe(`/orders/${CODE}/live?k=${TOKEN}`);
    // Thử lại link trước: `fetchBuyerOrder` nhận 404 sẽ quên mã (kiểm ở test dưới).
    await expect(retryPaymentLink(CODE)).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    await expect(fetchBuyerOrder(CODE)).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    const [post, get] = fetchMock.mock.calls;
    expect(get![0]).toBe(`http://api.test/v1/orders/${CODE}?k=${TOKEN}`);
    expect(get![1]?.referrerPolicy).toBe('no-referrer');
    expect(post![0]).toBe(`http://api.test/v1/orders/${CODE}/payment-link?k=${TOKEN}`);
    expect(post![1]?.method).toBe('POST');
  });

  it('mã của Đơn này không dùng cho Đơn khác', async () => {
    rememberOrderAccess(CODE, TOKEN);
    expect(orderLivePath(OTHER)).toBe(`/me/orders/${OTHER}/live`);
    await expect(fetchBuyerOrder(OTHER)).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    expect(fetchMock.mock.calls[0]![0]).toBe(`http://api.test/v1/me/orders/${OTHER}`);
  });
});
