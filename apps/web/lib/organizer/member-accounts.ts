import {
  ErrorCode,
  formatVnDateTime,
  IDEMPOTENCY_KEY_HEADER,
  MEMBER_ACCOUNTS_PER_ORG,
  MemberAccountList,
  MemberAccountStatus,
  MemberAccountSummary,
  ReauthScope,
  USERNAME_NAME_PATTERN,
  USERNAME_PREFIX_PATTERN,
  UsernamePrefixLockedDetails,
  type CreateMemberAccountRequest,
  type ResetMemberAccountPasswordRequest,
} from '@tickee/contracts';
import { z } from 'zod';

import type { StatusTone } from '@/components/tickee/tone';
import { apiRequest } from '@/lib/api/client';
import { ApiError, isNetworkError } from '@/lib/api/errors';
import { messageOf } from '@/lib/api/message-of';
import { retryAfterSeconds, waitText } from '@/lib/auth/form-errors';
import { withReauthHeader } from '@/lib/auth/reauth';

/*
 * Tài khoản Thành viên do Owner quản lý (Story 11.2): lớp api của 7 route `/v1/orgs/:orgId/member-accounts`, khóa
 * TanStack Query, và các hàm hiển thị (chuẩn hóa tên đăng nhập, trạng thái, bộ đếm, lọc, ánh xạ lỗi của lệnh tạo).
 */

/** Phạm vi grant nhóm của mọi thao tác "mở thêm quyền truy cập" (tạo, đặt lại mật khẩu, mở khóa). */
export const MEMBER_ACCOUNTS_REAUTH_SCOPE = ReauthScope.MEMBER_ACCOUNTS;

const basePath = (orgId: string) => `/orgs/${orgId}/member-accounts`;
const accountPath = (orgId: string, accountId: string) => `${basePath(orgId)}/${accountId}`;

/** Khóa TanStack Query: danh sách Tài khoản Thành viên của BTC. */
export const memberAccountsQueryKey = (orgId: string) => ['organizer', 'member-accounts', orgId] as const;

/** `GET …/member-accounts`. */
export const fetchMemberAccounts = (orgId: string, signal?: AbortSignal) =>
  apiRequest(basePath(orgId), { schema: MemberAccountList, init: { signal } });

/**
 * `POST …/member-accounts` (`201`, gửi lại cùng `Idempotency-Key` → `200` cùng tài khoản). Cần grant nhóm
 * (`reauthToken`): gọi qua `withReauth` hoặc bước xác nhận lại trong `Dialog`. Response không có mật khẩu.
 */
export const createMemberAccount = (
  orgId: string,
  body: CreateMemberAccountRequest,
  idempotencyKey: string,
  reauthToken?: string,
) =>
  apiRequest(basePath(orgId), {
    schema: MemberAccountSummary,
    init: withReauthHeader(
      { method: 'POST', body: JSON.stringify(body), headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey } },
      reauthToken,
    ),
  });

/** `POST …/:accountId/reset-password` (`204`, grant nhóm). */
export const resetMemberAccountPassword = (
  orgId: string,
  accountId: string,
  body: ResetMemberAccountPasswordRequest,
  reauthToken?: string,
) =>
  apiRequest(`${accountPath(orgId, accountId)}/reset-password`, {
    schema: z.undefined(),
    init: withReauthHeader({ method: 'POST', body: JSON.stringify(body) }, reauthToken),
  });

/** `POST …/:accountId/enable` (`204`, grant nhóm). */
export const enableMemberAccount = (orgId: string, accountId: string, reauthToken?: string) =>
  apiRequest(`${accountPath(orgId, accountId)}/enable`, {
    schema: z.undefined(),
    init: withReauthHeader({ method: 'POST' }, reauthToken),
  });

/** `POST …/:accountId/disable` (`204`, không cần xác nhận lại). */
export const disableMemberAccount = (orgId: string, accountId: string) =>
  apiRequest(`${accountPath(orgId, accountId)}/disable`, { schema: z.undefined(), init: { method: 'POST' } });

/** `POST …/:accountId/unlock-sign-in` (`204`, không cần xác nhận lại). */
export const unlockMemberAccountSignIn = (orgId: string, accountId: string) =>
  apiRequest(`${accountPath(orgId, accountId)}/unlock-sign-in`, { schema: z.undefined(), init: { method: 'POST' } });

/** `DELETE …/:accountId` (`204`, không cần xác nhận lại). */
export const deleteMemberAccount = (orgId: string, accountId: string) =>
  apiRequest(accountPath(orgId, accountId), { schema: z.undefined(), init: { method: 'DELETE' } });

// ---------------------------------------------------------------------------------------------------------------
// Tên đăng nhập
// ---------------------------------------------------------------------------------------------------------------

/**
 * Chuẩn hóa phần tên (hoặc tiền tố) khi rời ô: bỏ khoảng trắng hai đầu, bỏ dấu tiếng Việt ("Lân" → "lan", "Đức" →
 * "duc"), chữ thường. Khoảng trắng giữa và ký tự khác giữ nguyên để báo lỗi tại ô.
 */
export function normalizeUsernamePart(raw: string): string {
  return raw
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export const PREFIX_HINT = '3–16 ký tự, bắt đầu bằng chữ cái';
export const NAME_HINT = '2–32 ký tự: chữ thường không dấu, số, - hoặc _';

/** Lỗi tại ô tiền tố (đã chuẩn hóa); hợp lệ → `null`. */
export function prefixError(prefix: string): string | null {
  if (prefix === '') return 'Nhập tiền tố.';
  return USERNAME_PREFIX_PATTERN.test(prefix) ? null : `Tiền tố chưa đúng: ${PREFIX_HINT}.`;
}

/** Lỗi tại ô phần tên (đã chuẩn hóa); hợp lệ → `null`. */
export function nameError(name: string): string | null {
  if (name === '') return 'Nhập phần tên.';
  return USERNAME_NAME_PATTERN.test(name) ? null : `Phần tên chưa đúng: ${NAME_HINT}.`;
}

/** Gợi ý tiền tố từ tên BTC: chữ và số không dấu, bắt đầu bằng chữ cái, tối đa 16 ký tự; không gợi được → rỗng. */
export function suggestPrefix(organizationName: string): string {
  const letters = normalizeUsernamePart(organizationName).replace(/[^a-z0-9]/g, '');
  const start = letters.search(/[a-z]/);
  if (start < 0) return '';
  const candidate = letters.slice(start, start + 16);
  return USERNAME_PREFIX_PATTERN.test(candidate) ? candidate : '';
}

/** Tên đăng nhập xem trước `<tiền tố>.<tên>` (thiếu phần nào thì để trống phần đó). */
export const usernamePreview = (prefix: string, name: string): string => `${prefix}.${name}`;

// ---------------------------------------------------------------------------------------------------------------
// Danh sách
// ---------------------------------------------------------------------------------------------------------------

/** Bộ lọc trạng thái của danh sách. */
export type MemberAccountFilter = 'all' | typeof MemberAccountStatus.DISABLED | typeof MemberAccountStatus.SIGN_IN_LOCKED;

export const MEMBER_ACCOUNT_FILTERS: readonly { value: MemberAccountFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: MemberAccountStatus.DISABLED, label: 'Đã khóa' },
  { value: MemberAccountStatus.SIGN_IN_LOCKED, label: 'Tạm khóa đăng nhập' },
];

/** Badge trạng thái: đang dùng → không badge; "Đã khóa" neutral; "Tạm khóa đăng nhập" warning. */
export function memberAccountBadge(status: MemberAccountStatus): { label: string; tone: StatusTone } | null {
  if (status === MemberAccountStatus.DISABLED) return { label: 'Đã khóa', tone: 'neutral' };
  if (status === MemberAccountStatus.SIGN_IN_LOCKED) return { label: 'Tạm khóa đăng nhập', tone: 'warning' };
  return null;
}

/** Lọc phía client theo trạng thái và chữ tìm (tên hiển thị hoặc tên đăng nhập, không phân biệt hoa thường và dấu). */
export function filterMemberAccounts(
  accounts: readonly MemberAccountSummary[],
  query: string,
  filter: MemberAccountFilter,
): MemberAccountSummary[] {
  const needle = normalizeUsernamePart(query);
  return accounts.filter((account) => {
    if (filter !== 'all' && account.status !== filter) return false;
    if (needle === '') return true;
    return (
      normalizeUsernamePart(account.displayName).includes(needle) || account.username.toLowerCase().includes(needle)
    );
  });
}

/** Từ chừng này tài khoản bộ đếm chuyển màu warning, kèm chữ. */
export const MEMBER_ACCOUNTS_WARNING_AT = 180;

/** Bộ đếm "Đã dùng {n} trên 200 tài khoản". */
export function memberAccountCounter(count: number, limit: number = MEMBER_ACCOUNTS_PER_ORG) {
  return {
    text: `Đã dùng ${count} trên ${limit} tài khoản`,
    warning: count >= MEMBER_ACCOUNTS_WARNING_AT,
    full: count >= limit,
  };
}

export const MEMBER_ACCOUNTS_NEAR_LIMIT = 'Sắp đạt giới hạn';
export const MEMBER_ACCOUNT_LIMIT_MESSAGE = 'BTC đã có 200 tài khoản. Xóa tài khoản không dùng để tạo thêm.';
export const NO_MEMBER_ACCOUNTS = 'Chưa có tài khoản nào.';
export const MEMBER_ACCOUNT_NOTICE_LINE =
  'Tickee gửi email báo cho bạn mỗi khi có tài khoản được tạo, đặt lại mật khẩu hoặc mở khóa.';

/** Dòng phụ trong ô tên: "Đăng nhập gần nhất {ngày giờ}" hoặc "Chưa đăng nhập". */
export const lastSignedInLine = (lastSignedInAt: string | null): string =>
  lastSignedInAt ? `Đăng nhập gần nhất ${formatVnDateTime(lastSignedInAt)}` : 'Chưa đăng nhập';

// ---------------------------------------------------------------------------------------------------------------
// Lỗi của lệnh tạo
// ---------------------------------------------------------------------------------------------------------------

export const CREATE_NETWORK_MESSAGE = 'Chưa tạo được tài khoản. Kiểm tra kết nối rồi thử lại.';
export const USERNAME_TAKEN_MESSAGE = 'Tên đăng nhập này đã được dùng, kể cả bởi tài khoản đã xóa. Chọn tên khác.';
export const PREFIX_TAKEN_MESSAGE = 'Tiền tố này đã được BTC khác dùng. Chọn tiền tố khác.';
export const prefixLockedMessage = (prefix: string) => `BTC đã chốt tiền tố ${prefix}. Kiểm tra lại tên đăng nhập.`;

/** Trạng thái lỗi riêng của từng mã khi tạo (form giữ dữ liệu ở mọi trường hợp). */
export type CreateFailure =
  | { kind: 'name'; message: string }
  | { kind: 'prefix'; message: string }
  | { kind: 'prefix_locked'; prefix: string; message: string }
  | { kind: 'limit'; message: string }
  | { kind: 'network'; message: string }
  | { kind: 'form'; message: string };

export function createFailure(error: unknown): CreateFailure {
  if (isNetworkError(error)) return { kind: 'network', message: CREATE_NETWORK_MESSAGE };
  if (error instanceof ApiError) {
    switch (error.code) {
      case ErrorCode.USERNAME_TAKEN:
        return { kind: 'name', message: USERNAME_TAKEN_MESSAGE };
      case ErrorCode.USERNAME_PREFIX_TAKEN:
        return { kind: 'prefix', message: PREFIX_TAKEN_MESSAGE };
      case ErrorCode.USERNAME_PREFIX_LOCKED: {
        const details = UsernamePrefixLockedDetails.safeParse(error.details);
        if (details.success) {
          return { kind: 'prefix_locked', prefix: details.data.prefix, message: prefixLockedMessage(details.data.prefix) };
        }
        return { kind: 'form', message: messageOf(error) };
      }
      case ErrorCode.MEMBER_ACCOUNT_LIMIT:
        return { kind: 'limit', message: MEMBER_ACCOUNT_LIMIT_MESSAGE };
      case ErrorCode.RATE_LIMITED: {
        const seconds = retryAfterSeconds(error);
        return {
          kind: 'form',
          message: `Bạn vừa tạo nhiều tài khoản. Thử lại sau ${waitText(seconds ?? 60)}.`,
        };
      }
      default:
        break;
    }
  }
  return { kind: 'form', message: messageOf(error) };
}

/** Lỗi khi đặt lại mật khẩu: mất mạng có câu riêng, còn lại câu của api. */
export const resetFailureMessage = (error: unknown): string =>
  isNetworkError(error) ? 'Chưa đặt lại được mật khẩu. Kiểm tra kết nối rồi thử lại.' : messageOf(error);

/** Thao tác dòng gặp `404 MEMBER_ACCOUNT_NOT_FOUND`: tài khoản đã bị xóa (vd. ở tab khác). */
export const isMemberAccountGone = (error: unknown): boolean =>
  error instanceof ApiError && error.code === ErrorCode.MEMBER_ACCOUNT_NOT_FOUND;
export const MEMBER_ACCOUNT_GONE_MESSAGE = 'Tài khoản này không còn. Danh sách đã được tải lại.';

/** URL màn đăng nhập (cho "Sao chép cả tên đăng nhập và mật khẩu"). */
export const loginUrl = (origin: string): string => `${origin}/dang-nhap`;

/** Nội dung "Sao chép cả": tên đăng nhập, mật khẩu, URL đăng nhập, mỗi thứ một dòng. */
export const credentialsText = (username: string, password: string, origin: string): string =>
  [username, password, loginUrl(origin)].join('\n');
