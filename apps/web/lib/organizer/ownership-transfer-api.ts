import {
  AcceptedOwnershipTransfer,
  OWNERSHIP_TRANSFER_ACCEPT_API_PATH,
  OWNERSHIP_TRANSFER_PREVIEW_API_PATH,
  ownershipTransferApiPath,
  ownershipTransferCancelApiPath,
  ownershipTransferResendApiPath,
  OwnershipTransferPreview,
  OwnershipTransferResponse,
  type InviteOwnershipTransferRequest,
  type OwnershipTransferTokenRequest,
} from '@tickee/contracts';
import { z } from 'zod';

import { apiRequest } from '@/lib/api/client';
import { withReauthHeader } from '@/lib/auth/reauth';

/*
 * Chuyển quyền Owner (Story 10.5-a): khối "Chuyển quyền Owner" ở Cài đặt BTC (lời mời đang chờ, mời, hủy) và trang nhận
 * `/nhan-quyen-owner`. Đường dẫn và schema lấy từ contracts.
 */

/** Khóa TanStack Query: lời mời chuyển quyền đang chờ của một BTC. */
export const ownershipTransferQueryKey = (orgId: string) => ['organizer', 'ownership-transfer', orgId] as const;

/** `GET …/ownership-transfer`: lời mời đang chờ còn hạn, không có thì `transfer: null`. */
export const fetchOwnershipTransfer = (orgId: string, signal?: AbortSignal) =>
  apiRequest(ownershipTransferApiPath(orgId), { schema: OwnershipTransferResponse, init: { signal } });

/**
 * `POST …/ownership-transfer` (`201`): mời một email nhận quyền Owner; lời mời đang chờ bị thay. Cần lần xác nhận lại
 * (`reauthToken`, qua `withReauth`) và tên BTC gõ lại.
 */
export const inviteOwnershipTransfer = (orgId: string, body: InviteOwnershipTransferRequest, reauthToken?: string) =>
  apiRequest(ownershipTransferApiPath(orgId), {
    schema: OwnershipTransferResponse,
    init: withReauthHeader({ method: 'POST', body: JSON.stringify(body) }, reauthToken),
  });

/** `POST …/ownership-transfer/cancel` (`204`): link trong email hết dùng. */
export const cancelOwnershipTransfer = (orgId: string) =>
  apiRequest(ownershipTransferCancelApiPath(orgId), { schema: z.undefined(), init: { method: 'POST' } });

/**
 * `POST …/ownership-transfer/:transferId/resend` (`204`, Story 10.5-c): gửi lại email của đúng lời mời đang hiện khi
 * email chưa gửi được; không cần xác nhận lại. Email đã gửi → `409 INVITATION_EMAIL_ALREADY_SENT`; lời mời đó không còn
 * là lời mời đang chờ (đã bị thay, hủy, nhận, hết hạn) → `404 NOT_FOUND`.
 */
export const resendOwnershipTransfer = (orgId: string, transferId: string) =>
  apiRequest(ownershipTransferResendApiPath(orgId, transferId), { schema: z.undefined(), init: { method: 'POST' } });

// ---------------------------------------------------------------------------------------------------------------
// Trang nhận quyền Owner
// ---------------------------------------------------------------------------------------------------------------

/** Tiền tố của mọi khóa xem trước: khóa chứa token thô, nên trang nhận bỏ cả nhóm khỏi cache khi quên token. */
export const OWNERSHIP_TRANSFER_PREVIEW_QUERY_PREFIX = ['organizer', 'ownership-transfer-preview'] as const;

/**
 * Khóa TanStack Query: xem trước lời mời `token` cho tài khoản `userId` (`null` khi chưa đăng nhập). `emailMatches` của
 * kết quả phụ thuộc người đang đăng nhập, nên bản xem trước của người này không được dùng lại cho người khác.
 */
export const ownershipTransferPreviewQueryKey = (token: string, userId: string | null) =>
  [...OWNERSHIP_TRANSFER_PREVIEW_QUERY_PREFIX, token, userId] as const;

/** Token chỉ đi trong body `POST`, không bao giờ trong đường dẫn hay query. */
const tokenBody = (token: string, signal?: AbortSignal): RequestInit => ({
  method: 'POST',
  body: JSON.stringify({ token } satisfies OwnershipTransferTokenRequest),
  signal,
});

/** `POST /v1/ownership-transfers/preview` (không bắt buộc đăng nhập). Link hỏng → một trong bốn mã `OWNERSHIP_TRANSFER_*`. */
export const previewOwnershipTransfer = (token: string, signal?: AbortSignal) =>
  apiRequest(OWNERSHIP_TRANSFER_PREVIEW_API_PATH, { schema: OwnershipTransferPreview, init: tokenBody(token, signal) });

/** `POST /v1/ownership-transfers/accept` (cần đăng nhập, đúng email được mời). */
export const acceptOwnershipTransfer = (token: string) =>
  apiRequest(OWNERSHIP_TRANSFER_ACCEPT_API_PATH, { schema: AcceptedOwnershipTransfer, init: tokenBody(token) });
