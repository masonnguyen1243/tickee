import { ErrorCode, REAUTH_HEADER, ReauthGrant } from '@tickee/contracts';

import { apiRequest } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';

/*
 * Xác nhận lại trước thao tác nhạy cảm (Story 2.13): đổi tài khoản nhận tiền mặc định, hủy liên kết tài khoản nhận
 * tiền, đổi key Tingee, chuyển quyền Owner (2.14). Web không đoán trước thao tác nào cần xác nhận: gọi bình thường, api
 * trả `REAUTH_REQUIRED` thì `withReauth` mở dialog "Xác nhận để tiếp tục" (`ReauthDialog`, gắn một lần trong
 * `Providers`): người dùng nhập mật khẩu của tài khoản, đúng thì lấy lần xác nhận rồi gọi lại đúng thao tác đó kèm
 * header `REAUTH_HEADER`.
 */

/** Nhập mật khẩu hiện tại → lần xác nhận dùng một lần cho session hiện tại, 5 phút. */
export async function requestReauth(password: string): Promise<ReauthGrant> {
  return apiRequest('/identity/reauth', {
    schema: ReauthGrant,
    init: { method: 'POST', body: JSON.stringify({ password }) },
  });
}

/** Thêm header `REAUTH_HEADER` vào `init` khi có lần xác nhận. */
export function withReauthHeader(init: RequestInit, reauthToken?: string): RequestInit {
  if (!reauthToken) return init;
  const headers = new Headers(init.headers);
  headers.set(REAUTH_HEADER, reauthToken);
  return { ...init, headers };
}

/** Lỗi là `REAUTH_REQUIRED`: thao tác cần xác nhận lại (hoặc người dùng vừa đóng dialog xác nhận). */
export const isReauthRequired = (error: unknown): error is ApiError =>
  error instanceof ApiError && error.code === ErrorCode.REAUTH_REQUIRED;

/** Yêu cầu xác nhận lại đang chờ dialog. */
export type ReauthPrompt = { readonly id: number };

type PendingPrompt = ReauthPrompt & { readonly resolve: (token: string | null) => void };

let pending: PendingPrompt | null = null;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};

/** Cho `useSyncExternalStore` của `ReauthDialog`. */
export function subscribeReauthPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Yêu cầu đang chờ (`null`: dialog đóng). Cùng một object tới khi yêu cầu đổi. */
export function currentReauthPrompt(): ReauthPrompt | null {
  return pending;
}

/** Mở dialog và chờ: token khi xác nhận xong, `null` khi người dùng đóng. Chỉ một dialog mỗi lúc: yêu cầu mới thay cũ. */
function openReauthPrompt(): Promise<string | null> {
  const previous = pending;
  return new Promise((resolve) => {
    pending = { id: nextId++, resolve };
    emit();
    previous?.resolve(null);
  });
}

/** Dialog trả kết quả cho yêu cầu `id` (bỏ qua nếu yêu cầu đó không còn chờ). */
export function settleReauthPrompt(id: number, token: string | null): void {
  if (!pending || pending.id !== id) return;
  const { resolve } = pending;
  pending = null;
  emit();
  resolve(token);
}

export type WithReauthOptions = {
  /** Gọi ngay trước khi mở dialog xác nhận (vd. đóng `Dialog` của chính thao tác để chỉ một dialog hiện). */
  onPrompt?: () => void;
};

/**
 * Chạy thao tác nhạy cảm: gọi `call()` không header; api trả `REAUTH_REQUIRED` thì mở dialog xác nhận, có lần xác nhận
 * thì gọi lại `call(token)` (người dùng không phải bấm lại). Lần gọi lại vẫn `REAUTH_REQUIRED` (vd. hết hạn) thì hỏi
 * lại. Người dùng đóng dialog → ném lại lỗi `REAUTH_REQUIRED` (người gọi coi là đã hủy, không báo lỗi). Lỗi khác ném
 * nguyên trạng.
 */
export async function withReauth<T>(
  call: (reauthToken?: string) => Promise<T>,
  options: WithReauthOptions = {},
): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (!isReauthRequired(error)) throw error;
    options.onPrompt?.();
    let required: ApiError = error;
    for (;;) {
      const token = await openReauthPrompt();
      if (token === null) throw required;
      try {
        return await call(token);
      } catch (retryError) {
        if (!isReauthRequired(retryError)) throw retryError;
        required = retryError;
      }
    }
  }
}
