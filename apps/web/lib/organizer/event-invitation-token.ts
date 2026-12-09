/*
 * Token của lời mời Sự kiện (`/loi-moi-su-kien#token`, Story 10.2), giữ trong `sessionStorage` của tab khi phải rời trang
 * để đăng nhập/đồng ý rồi đọc lại khi quay về. Khóa riêng, không dùng chung với link soát vé. Cách giữ: xem
 * `lib/auth/hash-token.ts`.
 */

import { hashTokenStore } from '@/lib/auth/hash-token';

/** Khóa `sessionStorage` của token lời mời Sự kiện. */
export const EVENT_INVITATION_TOKEN_STORAGE_KEY = 'tickee:loi-moi-su-kien:token';

const store = hashTokenStore(EVENT_INVITATION_TOKEN_STORAGE_KEY);

export const rememberEventInvitationToken = store.remember;
export const recallEventInvitationToken = store.recall;
export const forgetEventInvitationToken = store.forget;
