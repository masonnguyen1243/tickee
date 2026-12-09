/*
 * Token của lời mời nhận quyền Owner (`/nhan-quyen-owner#token`, Story 10.5-a), giữ trong `sessionStorage` của tab khi
 * phải rời trang để đăng nhập/đồng ý rồi đọc lại khi quay về. Khóa riêng, không dùng chung với lời mời Sự kiện hay link
 * soát vé. Cách giữ: xem `lib/auth/hash-token.ts`.
 */

import { hashTokenStore } from '@/lib/auth/hash-token';

/** Khóa `sessionStorage` của token lời mời nhận quyền Owner. */
export const OWNERSHIP_TRANSFER_TOKEN_STORAGE_KEY = 'tickee:nhan-quyen-owner:token';

const store = hashTokenStore(OWNERSHIP_TRANSFER_TOKEN_STORAGE_KEY);

export const rememberOwnershipTransferToken = store.remember;
export const recallOwnershipTransferToken = store.recall;
export const forgetOwnershipTransferToken = store.forget;
