/*
 * Cửa sổ liên kết ngân hàng của nhà cung cấp thanh toán (Bank Link SDK). Script nạp bằng thẻ `<script>` theo `scriptUrl`
 * do api trả (web không giữ địa chỉ nhà cung cấp nào). SDK gọi `Setup` rồi `Url.Open(url)`; các callback của SDK
 * (`onSuccess`, `onFailed`, `onCancelled`, `onError`, `onClose`) được gộp thành đúng một kết quả cho mỗi lần mở.
 */

type SuccessPayload = { status?: string; bankName?: string; vaAccountNumber?: string };
type FailedPayload = { status?: string; errorCode?: string; errorMessage?: string };

type SetupOptions = {
  size?: string;
  theme?: { primaryColor?: string };
  onSuccess: (payload: SuccessPayload) => void;
  onFailed: (payload: FailedPayload) => void;
  onCancelled: (payload?: unknown) => void;
  onError: (error?: unknown) => void;
  onClose: () => void;
};

type BankLinkGlobal = {
  Setup: (options: SetupOptions) => void;
  Url: { Open: (url: string) => void };
};

/**
 * Kết quả một lần mở: `{ vaAccountNumber }` khi ngân hàng báo thành công, `{ failed }` khi ngân hàng từ chối hoặc SDK
 * báo lỗi (`failed` là mô tả cho nhật ký, không hiện cho BTC), `'closed'` khi người dùng đóng cửa sổ.
 */
export type BankLinkResult = { vaAccountNumber: string } | { failed: string } | 'closed';

/** Màu dự phòng (token `--primary` của Tickee) khi không đọc được từ CSS. */
export const FALLBACK_PRIMARY_COLOR = '#FF4D6A';

const COLOR_PATTERN = /^(#[0-9a-f]{3,8}|rgba?\([^)]*\))$/i;

/** Màu chính của Tickee (token `--primary`) ở dạng hex/rgb mà SDK nhận được; không đọc được thì dùng màu dự phòng. */
export function readPrimaryColor(): string {
  try {
    const value = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();
    return COLOR_PATTERN.test(value) ? value : FALLBACK_PRIMARY_COLOR;
  } catch {
    return FALLBACK_PRIMARY_COLOR;
  }
}

const sdkOf = (): BankLinkGlobal | undefined =>
  (window as unknown as { TingeeBankLink?: BankLinkGlobal }).TingeeBankLink;

/** Lần nạp script theo địa chỉ: nạp một lần cho mọi lần mở; lỗi thì xóa để "Thử lại" nạp lại được. */
const scriptLoads = new Map<string, Promise<void>>();

function loadScript(scriptUrl: string): Promise<void> {
  const cached = scriptLoads.get(scriptUrl);
  if (cached) return cached;
  const load = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      script.remove();
      scriptLoads.delete(scriptUrl);
      reject(new Error(`Không nạp được script liên kết ngân hàng: ${scriptUrl}`));
    };
    script.async = true;
    script.src = scriptUrl;
    script.onload = () => (sdkOf() ? resolve() : fail());
    script.onerror = fail;
    document.head.appendChild(script);
  });
  scriptLoads.set(scriptUrl, load);
  return load;
}

/** Lần mở đang chờ kết quả (chỉ một cửa sổ mỗi lần): callback của lần mở cũ bị bỏ qua. */
let active: { id: symbol; settle: (result: BankLinkResult) => void } | null = null;

/**
 * Mở cửa sổ liên kết ngân hàng và chờ kết quả. Mỗi lần gọi resolve đúng một lần; callback đến sau khi đã có kết quả,
 * hoặc của lần mở trước, bị bỏ qua. Script không nạp được → reject. Mở lần nữa khi lần trước chưa xong thì lần trước
 * coi như `'closed'`.
 */
export async function openBankLink({
  scriptUrl,
  url,
  primaryColor,
}: {
  scriptUrl: string;
  url: string;
  primaryColor: string;
}): Promise<BankLinkResult> {
  await loadScript(scriptUrl);
  const sdk = sdkOf();
  if (!sdk) throw new Error('SDK liên kết ngân hàng chưa sẵn sàng');

  active?.settle('closed');
  return new Promise<BankLinkResult>((resolve, reject) => {
    const id = Symbol('bank-link');
    let done = false;
    const settle = (result: BankLinkResult) => {
      if (done) return;
      done = true;
      if (active?.id === id) active = null;
      resolve(result);
    };
    active = { id, settle };
    // Chỉ callback của lần mở này (còn là lần mở hiện tại) mới có tác dụng.
    const guard =
      <A extends unknown[]>(fn: (...args: A) => void) =>
      (...args: A) => {
        if (active?.id === id) fn(...args);
      };
    try {
      sdk.Setup({
        size: 'medium',
        theme: { primaryColor },
        onSuccess: guard((payload) => {
          const vaAccountNumber = payload?.vaAccountNumber?.trim();
          settle(vaAccountNumber ? { vaAccountNumber } : { failed: 'Thiếu số tài khoản trong kết quả của SDK' });
        }),
        onFailed: guard((payload) => settle({ failed: payload?.errorCode ?? payload?.errorMessage ?? 'failed' })),
        onCancelled: guard(() => settle('closed')),
        onError: guard((error) => settle({ failed: error instanceof Error ? error.message : 'error' })),
        // `onClose` luôn đến sau các callback trên: tới đây mà chưa có kết quả thì người dùng chỉ đóng cửa sổ.
        onClose: guard(() => settle('closed')),
      });
      sdk.Url.Open(url);
    } catch (error) {
      if (active?.id === id) active = null;
      done = true;
      reject(error instanceof Error ? error : new Error('Không mở được cửa sổ liên kết ngân hàng'));
    }
  });
}
