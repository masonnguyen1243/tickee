import { ORDER_ACCESS_TOKEN_PATTERN, ORDER_CODE_PATTERN } from '@tickee/contracts';

/*
 * Mã truy cập Đơn ở trình duyệt (mua vé không đăng nhập). Trang Đơn nhận mã từ link (`/orders/:code?k=…`) hoặc từ lần
 * tạo Đơn vừa xong, ghi vào đây; các hàm gọi api của Đơn (`lib/order/api.ts`) đọc lại để đi đường không cần đăng nhập.
 * Giữ trong bộ nhớ của tab và `localStorage` (vài Đơn gần nhất) để tải lại trang, quay về từ trang thanh toán hay bấm
 * "Gửi Đơn" lần nữa khi còn Đơn chờ vẫn mở được Đơn. Chỉ có mã Đơn và mã truy cập, không có thông tin Người mua.
 */

const STORAGE_KEY = 'tickee:order-access';
/** Số Đơn gần nhất còn nhớ trên máy này. */
const MAX_REMEMBERED = 20;

const memory = new Map<string, string>();
let loaded = false;

const valid = (code: string, token: string): boolean =>
  ORDER_CODE_PATTERN.test(code) && ORDER_ACCESS_TOKEN_PATTERN.test(token);

/** Nạp từ `localStorage` một lần; storage bị chặn (chế độ riêng tư…) hay dữ liệu hỏng thì chỉ dùng bộ nhớ của tab. */
function load(): void {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(stored)) return;
    for (const entry of stored) {
      if (!Array.isArray(entry)) continue;
      const [code, token] = entry as unknown[];
      if (typeof code === 'string' && typeof token === 'string' && valid(code, token) && !memory.has(code)) {
        memory.set(code, token);
      }
    }
  } catch {
    // Không đọc được: bỏ qua.
  }
}

/** Ghi nhớ mã truy cập của Đơn `code` (mã sai dạng bị bỏ qua). Đơn vừa ghi đứng cuối; quá giới hạn thì bỏ Đơn cũ nhất. */
export function rememberOrderAccess(code: string, token: string | null | undefined): void {
  if (!token || !valid(code, token)) return;
  load();
  memory.delete(code);
  memory.set(code, token);
  while (memory.size > MAX_REMEMBERED) {
    const oldest = memory.keys().next().value;
    if (oldest === undefined) break;
    memory.delete(oldest);
  }
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...memory]));
  } catch {
    // Không lưu được: mã vẫn còn trong bộ nhớ của tab.
  }
}

/** Quên mã truy cập của Đơn `code` (api báo mã không dùng được): lần mở sau đọc Đơn bằng phiên đăng nhập. */
export function forgetOrderAccess(code: string): void {
  load();
  if (!memory.delete(code) || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...memory]));
  } catch {
    // Không lưu được: mã đã bỏ khỏi bộ nhớ của tab.
  }
}

/** Mã truy cập đã nhớ của Đơn `code`; không có → `null` (Đơn đọc bằng phiên đăng nhập). */
export function orderAccessOf(code: string): string | null {
  load();
  return memory.get(code) ?? null;
}

/** Chỉ cho test: xóa bộ nhớ của tab và buộc nạp lại từ storage. */
export function resetOrderAccessForTest(): void {
  memory.clear();
  loaded = false;
}
