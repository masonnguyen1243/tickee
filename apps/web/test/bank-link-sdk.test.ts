import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * `openBankLink` (cửa sổ liên kết ngân hàng): môi trường node, nên `window`/`document` là bản giả tối thiểu. Script giả
 * "nạp xong" bằng cách đặt `window.TingeeBankLink` rồi gọi `onload`; mỗi ca dùng địa chỉ script riêng và nạp lại module
 * để bộ nhớ đệm lần nạp không dính giữa các ca.
 */

type Options = {
  theme?: { primaryColor?: string };
  onSuccess: (payload: unknown) => void;
  onFailed: (payload: unknown) => void;
  onCancelled: (payload?: unknown) => void;
  onError: (error?: unknown) => void;
  onClose: () => void;
};

type FakeScript = { src: string; async: boolean; onload: (() => void) | null; onerror: (() => void) | null; remove: () => void };

let scripts: FakeScript[];
let removed: FakeScript[];
let setups: Options[];
let opened: string[];
/** Cách script giả phản ứng khi được gắn vào trang. */
let onAppend: (script: FakeScript) => void;

const sdk = {
  Setup: (options: Options) => {
    setups.push(options);
  },
  Url: {
    Open: (url: string) => {
      opened.push(url);
    },
  },
};

const loadOk = (script: FakeScript) => {
  (globalThis as unknown as { window: { TingeeBankLink?: unknown } }).window.TingeeBankLink = sdk;
  script.onload?.();
};

async function freshModule() {
  vi.resetModules();
  return import('@/lib/organizer/bank-link-sdk');
}

beforeEach(() => {
  scripts = [];
  removed = [];
  setups = [];
  opened = [];
  onAppend = loadOk;
  const fakeWindow: Record<string, unknown> = {};
  const fakeDocument = {
    createElement: () => {
      const script: FakeScript = {
        src: '',
        async: false,
        onload: null,
        onerror: null,
        remove: () => removed.push(script),
      };
      return script;
    },
    head: {
      appendChild: (script: FakeScript) => {
        scripts.push(script);
        queueMicrotask(() => onAppend(script));
      },
    },
    documentElement: {},
  };
  vi.stubGlobal('window', fakeWindow);
  vi.stubGlobal('document', fakeDocument);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const args = (scriptUrl = 'https://sdk.example/js/bank-link.js', url = 'https://sdk.example/session/1') => ({
  scriptUrl,
  url,
  primaryColor: '#FF4D6A',
});

/** Chờ tới khi SDK giả nhận `Setup` lần thứ `n`. */
const setupAt = async (n: number) => {
  await vi.waitFor(() => expect(setups.length).toBeGreaterThanOrEqual(n));
  return setups[n - 1]!;
};

describe('openBankLink', () => {
  it('nạp script một lần cho hai lần gọi, mỗi lần gọi Setup với màu chính rồi Url.Open', async () => {
    const { openBankLink } = await freshModule();

    const first = openBankLink(args(undefined, 'https://sdk.example/session/1'));
    (await setupAt(1)).onSuccess({ status: 'success', vaAccountNumber: '9600004321' });
    await first;

    const second = openBankLink(args(undefined, 'https://sdk.example/session/2'));
    (await setupAt(2)).onClose();
    await second;

    expect(scripts).toHaveLength(1);
    expect(scripts[0]!.src).toBe('https://sdk.example/js/bank-link.js');
    expect(opened).toEqual(['https://sdk.example/session/1', 'https://sdk.example/session/2']);
    expect(setups[0]!.theme?.primaryColor).toBe('#FF4D6A');
  });

  it('onSuccess resolve đúng số VA; onClose đến sau không đổi kết quả', async () => {
    const { openBankLink } = await freshModule();
    const result = openBankLink(args());
    const options = await setupAt(1);
    options.onSuccess({ status: 'success', bankName: 'MB', vaAccountNumber: '9600004321', shopId: 'x' });
    options.onClose();
    await expect(result).resolves.toEqual({ vaAccountNumber: '9600004321' });
  });

  it('onClose khi chưa có gì trước đó resolve "closed"', async () => {
    const { openBankLink } = await freshModule();
    const result = openBankLink(args());
    (await setupAt(1)).onClose();
    await expect(result).resolves.toBe('closed');
  });

  it('onCancelled resolve "closed"', async () => {
    const { openBankLink } = await freshModule();
    const result = openBankLink(args());
    const options = await setupAt(1);
    options.onCancelled({ status: 'cancelled', errorCode: 'USER_CLOSED' });
    options.onClose();
    await expect(result).resolves.toBe('closed');
  });

  it('onFailed và onError resolve { failed }, onClose đến sau bị bỏ qua', async () => {
    const { openBankLink } = await freshModule();
    const failed = openBankLink(args());
    const first = await setupAt(1);
    first.onFailed({ status: 'failed', errorCode: 'BANK_REJECTED', errorMessage: 'Ngân hàng từ chối' });
    first.onClose();
    await expect(failed).resolves.toEqual({ failed: 'BANK_REJECTED' });

    const errored = openBankLink(args());
    const second = await setupAt(2);
    second.onError(new Error('boom'));
    second.onClose();
    await expect(errored).resolves.toEqual({ failed: 'boom' });
  });

  it('resolve một lần: callback thứ hai (sau onSuccess) bị bỏ qua', async () => {
    const { openBankLink } = await freshModule();
    const result = openBankLink(args());
    const options = await setupAt(1);
    options.onSuccess({ vaAccountNumber: '111' });
    options.onFailed({ errorCode: 'X' });
    options.onSuccess({ vaAccountNumber: '222' });
    await expect(result).resolves.toEqual({ vaAccountNumber: '111' });
  });

  it('callback trễ của lần mở trước không ảnh hưởng lần mở sau', async () => {
    const { openBankLink } = await freshModule();
    const first = openBankLink(args());
    const firstOptions = await setupAt(1);
    firstOptions.onClose();
    await expect(first).resolves.toBe('closed');

    const second = openBankLink(args());
    const secondOptions = await setupAt(2);
    // Callback của lần mở đầu tới trễ.
    firstOptions.onSuccess({ vaAccountNumber: 'STALE' });
    firstOptions.onClose();
    secondOptions.onSuccess({ vaAccountNumber: 'FRESH' });
    await expect(second).resolves.toEqual({ vaAccountNumber: 'FRESH' });
  });

  it('script không tải được → reject, xóa thẻ script; gọi lại thì nạp lại', async () => {
    const { openBankLink } = await freshModule();
    onAppend = (script) => script.onerror?.();
    await expect(openBankLink(args())).rejects.toThrow();
    expect(removed).toHaveLength(1);

    onAppend = loadOk;
    const retry = openBankLink(args());
    (await setupAt(1)).onClose();
    await expect(retry).resolves.toBe('closed');
    expect(scripts).toHaveLength(2);
  });

  it('script tải xong mà không có SDK → reject', async () => {
    const { openBankLink } = await freshModule();
    onAppend = (script) => script.onload?.();
    await expect(openBankLink(args())).rejects.toThrow();
  });

  it('Url.Open ném lỗi → reject', async () => {
    const { openBankLink } = await freshModule();
    const open = vi.spyOn(sdk.Url, 'Open').mockImplementation(() => {
      throw new Error('không mở được');
    });
    await expect(openBankLink(args())).rejects.toThrow('không mở được');
    open.mockRestore();
  });
});

describe('openBankLink: dữ liệu sai', () => {
  it.each([
    ['thiếu', {}],
    ['trống', { vaAccountNumber: '   ' }],
    ['không phải chuỗi', { vaAccountNumber: 123456 }],
  ])('onSuccess với vaAccountNumber %s → { failed }, không ném lỗi trong callback', async (_name, payload) => {
    const { openBankLink } = await freshModule();
    const result = openBankLink(args());
    const options = await setupAt(1);
    expect(() => options.onSuccess(payload)).not.toThrow();
    await expect(result).resolves.toEqual({ failed: expect.any(String) });
  });

  it('hai lần gọi đồng thời cùng scriptUrl chỉ thêm đúng một thẻ script', async () => {
    const { openBankLink } = await freshModule();
    const a = openBankLink(args(undefined, 'https://sdk.example/session/a'));
    const b = openBankLink(args(undefined, 'https://sdk.example/session/b'));
    await vi.waitFor(() => expect(setups.length).toBeGreaterThanOrEqual(1));
    expect(scripts).toHaveLength(1);
    setups.at(-1)!.onClose();
    await b;
    await a;
  });

  it('scriptUrl không phải http(s) → reject, không gắn thẻ script', async () => {
    const { openBankLink } = await freshModule();
    await expect(openBankLink(args('javascript:alert(1)'))).rejects.toThrow();
    await expect(openBankLink(args('data:text/javascript,1'))).rejects.toThrow();
    expect(scripts).toHaveLength(0);
  });

  it('url phiên không phải http(s) → reject, không gọi Setup/Open', async () => {
    const { openBankLink } = await freshModule();
    await expect(openBankLink(args(undefined, 'javascript:alert(1)'))).rejects.toThrow();
    expect(setups).toHaveLength(0);
    expect(opened).toHaveLength(0);
  });
});

describe('readPrimaryColor', () => {
  it('đọc --primary từ CSS; giá trị không phải hex/rgb thì dùng màu dự phòng', async () => {
    const { readPrimaryColor, FALLBACK_PRIMARY_COLOR } = await freshModule();
    let value = ' #123abc';
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => value }));
    expect(readPrimaryColor()).toBe('#123abc');
    value = 'oklch(0.7 0.2 20)';
    expect(readPrimaryColor()).toBe(FALLBACK_PRIMARY_COLOR);
    value = '';
    expect(readPrimaryColor()).toBe(FALLBACK_PRIMARY_COLOR);
  });
});
