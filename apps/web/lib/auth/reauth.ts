import { ErrorCode, REAUTH_HEADER, ReauthGrant, type ReauthScope } from '@tickee/contracts';

import { apiRequest } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';

/*
 * Xác nhận lại trước thao tác nhạy cảm (Story 2.13): đổi tài khoản nhận tiền mặc định, hủy liên kết tài khoản nhận
 * tiền, đổi key Tingee, chuyển quyền Owner (2.14). Web không đoán trước thao tác nào cần xác nhận: gọi bình thường, api
 * trả `REAUTH_REQUIRED` thì `withReauth` mở dialog "Xác nhận để tiếp tục" (`ReauthDialog`, gắn một lần trong
 * `Providers`): người dùng nhập mật khẩu của tài khoản, đúng thì lấy lần xác nhận rồi gọi lại đúng thao tác đó kèm
 * header `REAUTH_HEADER`.
 */

/**
 * Nhập mật khẩu hiện tại → lần xác nhận cho session hiện tại, 5 phút. Không `scope`: dùng một lần. `scope`
 * (`member_accounts`, Story 11.2): grant nhóm dùng lại được cho mọi thao tác của nhóm tới `expiresAt`; được nhớ trong bộ
 * nhớ trang (`groupReauthToken`) để thao tác nhóm kế tiếp không hỏi lại.
 */
export async function requestReauth(password: string, scope?: ReauthScope): Promise<ReauthGrant> {
  const grant = await apiRequest('/identity/reauth', {
    schema: ReauthGrant,
    init: { method: 'POST', body: JSON.stringify(scope ? { password, scope } : { password }) },
  });
  if (scope) rememberGroupGrant(scope, grant);
  return grant;
}

// ---------------------------------------------------------------------------------------------------------------
// Grant nhóm (Story 11.2, AD-26): chỉ trong bộ nhớ trang, không lưu ở đâu khác; tải lại trang thì hỏi lại.
// ---------------------------------------------------------------------------------------------------------------

/** Trừ hao lệch giờ và thời gian request: coi grant hết sớm chừng này ms. */
const GROUP_GRANT_MARGIN_MS = 5_000;

const groupGrants = new Map<ReauthScope, { token: string; expiresAt: number }>();

/** Nhớ grant nhóm `scope` tới `expiresAt`. */
export function rememberGroupGrant(scope: ReauthScope, grant: ReauthGrant): void {
  groupGrants.set(scope, { token: grant.reauthToken, expiresAt: Date.parse(grant.expiresAt) });
}

/** Token của grant nhóm `scope` còn hạn, hoặc `undefined`. */
export function groupReauthToken(scope: ReauthScope, now: number = Date.now()): string | undefined {
  const grant = groupGrants.get(scope);
  if (!grant) return undefined;
  if (grant.expiresAt - GROUP_GRANT_MARGIN_MS <= now) {
    groupGrants.delete(scope);
    return undefined;
  }
  return grant.token;
}

/** Bỏ mọi grant nhóm: phiên kết thúc (đăng xuất, `401`, `ACCOUNT_DISABLED`) — không để grant sang phiên sau. */
export function clearGroupGrants(): void {
  groupGrants.clear();
}

/** Bỏ grant nhóm `scope` (api vừa trả `REAUTH_REQUIRED` cho nó: hết hạn sớm, session đổi). */
export function forgetGroupGrant(scope: ReauthScope): void {
  groupGrants.delete(scope);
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

/** Yêu cầu xác nhận lại đang chờ dialog; `scope`: xin grant nhóm thay vì grant dùng một lần. */
export type ReauthPrompt = { readonly id: number; readonly scope?: ReauthScope };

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
function openReauthPrompt(scope?: ReauthScope): Promise<string | null> {
  const previous = pending;
  return new Promise((resolve) => {
    pending = { id: nextId++, resolve, ...(scope ? { scope } : {}) };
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
  /**
   * Thao tác thuộc nhóm có grant nhóm (`member_accounts`): grant còn hạn trong bộ nhớ trang thì gọi luôn với nó; dialog
   * xin grant nhóm (dùng lại cho thao tác nhóm kế tiếp).
   */
  scope?: ReauthScope;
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
  const { scope } = options;
  try {
    const cached = scope ? groupReauthToken(scope) : undefined;
    return await (cached ? call(cached) : call());
  } catch (error) {
    if (!isReauthRequired(error)) throw error;
    if (scope) forgetGroupGrant(scope);
    options.onPrompt?.();
    let required: ApiError = error;
    for (;;) {
      const token = await openReauthPrompt(scope);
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
