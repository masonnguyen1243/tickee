import {
  ErrorCode,
  isMemberAccountMe,
  Me,
  PasswordResetResponse,
  RegisterInvitedResponse,
  RegisterResponse,
  SignInResponse,
  type ChangePasswordRequest,
  type PasswordResetConfirmRequest,
  type PasswordResetRequest,
  type RegisterInvitedRequest,
  type RegisterRequest,
  type SignInRequest,
} from '@tickee/contracts';
import { z } from 'zod';

import { apiRequest } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';

/** Khóa TanStack Query của Tài khoản đang đăng nhập. */
export const ME_QUERY_KEY = ['identity', 'me'] as const;

const json = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

/** Đăng nhập bằng số điện thoại, email hoặc tên đăng nhập + mật khẩu; thành công thì api set cookie phiên. */
export const signIn = (body: SignInRequest) =>
  apiRequest('/identity/sign-in', { schema: SignInResponse, init: json(body) });

/** Đăng ký: tạo tài khoản, BTC và merchant con trong một bước; thành công thì api set cookie phiên. */
export const register = (body: RegisterRequest) =>
  apiRequest('/identity/register', { schema: RegisterResponse, init: json(body) });

/**
 * Người được mời tạo tài khoản ngay trên trang lời mời (không tạo BTC); thành công thì api set cookie phiên và nhận lời
 * mời luôn. Token chỉ đi trong body, không bao giờ trong URL.
 */
export const registerInvited = (body: RegisterInvitedRequest) =>
  apiRequest('/identity/register-invited', { schema: RegisterInvitedResponse, init: json(body) });

/** Xin mã đặt lại mật khẩu: luôn 200 dù email có tài khoản hay không. */
export const requestPasswordReset = (body: PasswordResetRequest) =>
  apiRequest('/identity/password-reset', { schema: PasswordResetResponse, init: json(body) });

/** 204: đặt mật khẩu mới bằng mã; api hủy mọi phiên, không tự đăng nhập. */
export const confirmPasswordReset = (body: PasswordResetConfirmRequest) =>
  apiRequest('/identity/password-reset/confirm', { schema: z.undefined(), init: json(body) });

/** 204: đổi mật khẩu khi đã đăng nhập; api hủy các phiên khác. */
export const changePassword = (body: ChangePasswordRequest) =>
  apiRequest('/identity/password', { schema: z.undefined(), init: json(body) });

export const fetchMe = (signal?: AbortSignal) => apiRequest('/identity/me', { schema: Me, init: { signal } });

/**
 * Tên gọi tài khoản để hiện cho người dùng: Tài khoản Thành viên (Story 11.1) → tên hiển thị, không có thì tên đăng nhập;
 * tài khoản khác → email, không có thì số điện thoại, không có nữa thì tên.
 */
export function accountLabel(me: Me | Pick<Me, 'email' | 'phone' | 'name'>): string {
  if ('kind' in me && isMemberAccountMe(me)) return me.displayName.trim() || me.username;
  return me.email ?? me.phone ?? (me.name.trim() || 'tài khoản của bạn');
}

export const giveConsent = () => apiRequest('/identity/consent', { schema: Me, init: { method: 'POST' } });

/** 204 No Content. Session đã hết (401) cũng coi như đã đăng xuất. */
export async function signOut(): Promise<void> {
  try {
    await apiRequest('/identity/sign-out', { schema: z.undefined(), init: { method: 'POST' } });
  } catch (error) {
    if (!hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) throw error;
  }
}

export function hasErrorCode(error: unknown, code: ErrorCode): error is ApiError {
  return error instanceof ApiError && error.code === code;
}
