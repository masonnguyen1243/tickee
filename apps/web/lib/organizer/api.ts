import {
  AcceptedInvitation,
  BankLinkSession,
  CreatedOrganization,
  InvitationPreview,
  MemberList,
  MembershipList,
  Organization,
  OrganizationInvitation,
  paymentServiceCheckApiPath,
  PaymentServiceCheckResult,
  PayoutAccountOverview,
  type CreateOrganizationRequest,
  type InviteAdminRequest,
  type SetContactPhoneRequest,
  type SyncPayoutAccountRequest,
} from '@tickee/contracts';
import { z } from 'zod';

import { apiRequest } from '@/lib/api/client';
import { withReauthHeader } from '@/lib/auth/reauth';

/** Khóa TanStack Query: BTC mà tài khoản đang đăng nhập là thành viên. */
export const MEMBERSHIPS_QUERY_KEY = ['organizer', 'memberships'] as const;
export const organizationQueryKey = (orgId: string) => ['organizer', 'organization', orgId] as const;
/** Thành viên + lời mời đang chờ của một BTC (chỉ Owner). */
export const membersQueryKey = (orgId: string) => ['organizer', 'members', orgId] as const;
/** Trạng thái merchant và các tài khoản nhận tiền hiện hành của một BTC (chỉ Owner). */
export const payoutAccountQueryKey = (orgId: string) => ['organizer', 'payout-account', orgId] as const;
const json = (method: 'POST' | 'PUT', body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });
const orgPath = (orgId: string) => `/orgs/${encodeURIComponent(orgId)}`;

export const createOrganization = (body: CreateOrganizationRequest) =>
  apiRequest('/orgs', { schema: CreatedOrganization, init: json('POST', body) });

export const fetchMemberships = (signal?: AbortSignal) =>
  apiRequest('/me/memberships', { schema: MembershipList, init: { signal } });

export const fetchOrganization = (orgId: string, signal?: AbortSignal) =>
  apiRequest(orgPath(orgId), { schema: Organization, init: { signal } });

export const fetchMembers = (orgId: string, signal?: AbortSignal) =>
  apiRequest(`${orgPath(orgId)}/members`, { schema: MemberList, init: { signal } });

export const inviteAdmin = (orgId: string, body: InviteAdminRequest) =>
  apiRequest(`${orgPath(orgId)}/invitations`, { schema: OrganizationInvitation, init: json('POST', body) });

/** 204 No Content. */
export const revokeInvitation = (orgId: string, invitationId: string) =>
  apiRequest(`${orgPath(orgId)}/invitations/${encodeURIComponent(invitationId)}`, {
    schema: z.undefined(),
    init: { method: 'DELETE' },
  });

/** 204 No Content. `memberId` là id dòng thành viên (không phải id tài khoản). */
export const removeMember = (orgId: string, memberId: string) =>
  apiRequest(`${orgPath(orgId)}/members/${encodeURIComponent(memberId)}`, {
    schema: z.undefined(),
    init: { method: 'DELETE' },
  });

/**
 * Chuyển quyền Owner cho Admin `memberId` (id dòng thành viên; Story 2.14); 204 No Content. Cần lần xác nhận lại
 * (`reauthToken`): gọi qua `withReauth`.
 */
export const transferOwnership = (orgId: string, memberId: string, reauthToken?: string) =>
  apiRequest(`${orgPath(orgId)}/members/${encodeURIComponent(memberId)}/ownership-transfer`, {
    schema: z.undefined(),
    init: withReauthHeader({ method: 'POST' }, reauthToken),
  });

/** Lời mời Admin: token luôn đi trong body (không bao giờ trong URL của request). */
export const previewInvitation = (token: string) =>
  apiRequest('/org-invitations/preview', { schema: InvitationPreview, init: json('POST', { token }) });

export const acceptInvitation = (token: string) =>
  apiRequest('/org-invitations/accept', { schema: AcceptedInvitation, init: json('POST', { token }) });

export const fetchPayoutAccount = (orgId: string, signal?: AbortSignal) =>
  apiRequest(`${orgPath(orgId)}/payout-account`, { schema: PayoutAccountOverview, init: { signal } });

/**
 * "Kiểm tra lại" dịch vụ thanh toán (Story 4.2-b, chỉ Owner): api dò Tingee bằng key hiện hành (trừ khi BTC không bị ngắt
 * hoặc lần trước chưa quá 30 giây) rồi trả trạng thái mới và kết quả để chọn câu báo.
 */
export const checkPaymentService = (orgId: string) =>
  apiRequest(paymentServiceCheckApiPath(orgId), { schema: PaymentServiceCheckResult, init: { method: 'POST' } });

/** Phiên liên kết ngân hàng: `url` mở bằng SDK ở `scriptUrl` (`openBankLink`). Dùng nguyên văn, không lưu. */
export const createBankLinkSession = (orgId: string) =>
  apiRequest(`${orgPath(orgId)}/payout-account/link-session`, { schema: BankLinkSession, init: { method: 'POST' } });

/** Sau khi SDK báo thành công: api đọc lại tài khoản của BTC từ nhà cung cấp và trả tổng quan mới. */
export const syncPayoutAccount = (orgId: string, body: SyncPayoutAccountRequest) =>
  apiRequest(`${orgPath(orgId)}/payout-account/sync`, { schema: PayoutAccountOverview, init: json('POST', body) });

/** Lưu số điện thoại của BTC (mở tài khoản nhận tiền); trả BTC với số đã chuẩn hóa. */
export const setContactPhone = (orgId: string, body: SetContactPhoneRequest) =>
  apiRequest(`${orgPath(orgId)}/contact-phone`, { schema: Organization, init: json('PUT', body) });

/**
 * Hủy liên kết một tài khoản nhận tiền (Tickee ngừng dùng, không gọi nhà cung cấp); trả tổng quan mới. Cần lần xác nhận lại
 * (`reauthToken`, Story 2.13): gọi qua `withReauth`.
 */
export const unlinkPayoutAccount = (orgId: string, accountId: string, reauthToken?: string) =>
  apiRequest(`${orgPath(orgId)}/payout-account/${encodeURIComponent(accountId)}`, {
    schema: PayoutAccountOverview,
    init: withReauthHeader({ method: 'DELETE' }, reauthToken),
  });

/** Đặt một tài khoản nhận tiền làm mặc định; trả tổng quan mới. Cần lần xác nhận lại: gọi qua `withReauth`. */
export const setDefaultPayoutAccount = (orgId: string, accountId: string, reauthToken?: string) =>
  apiRequest(`${orgPath(orgId)}/payout-account/${encodeURIComponent(accountId)}/default`, {
    schema: PayoutAccountOverview,
    init: withReauthHeader({ method: 'POST' }, reauthToken),
  });
