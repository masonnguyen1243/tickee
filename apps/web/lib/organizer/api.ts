import {
  BankLinkSession,
  leaveEventApiPath,
  MemberList,
  MembershipList,
  Organization,
  OrganizationEventMembers,
  organizationEventMembersApiPath,
  paymentServiceCheckApiPath,
  PaymentServiceCheckResult,
  PayoutAccountOverview,
  type SetContactPhoneRequest,
  type SyncPayoutAccountRequest,
} from '@tickee/contracts';
import { z } from 'zod';

import { apiRequest } from '@/lib/api/client';
import { withReauthHeader } from '@/lib/auth/reauth';

/** Khóa TanStack Query: các BTC tài khoản đang đăng nhập là Owner và các Sự kiện tài khoản là Thành viên Sự kiện. */
export const MEMBERSHIPS_QUERY_KEY = ['organizer', 'memberships'] as const;
export const organizationQueryKey = (orgId: string) => ['organizer', 'organization', orgId] as const;
/** Thành viên cấp BTC của một BTC (chỉ Owner). */
export const membersQueryKey = (orgId: string) => ['organizer', 'members', orgId] as const;
/** Trạng thái merchant và các tài khoản nhận tiền hiện hành của một BTC (chỉ Owner). */
export const payoutAccountQueryKey = (orgId: string) => ['organizer', 'payout-account', orgId] as const;
const json = (method: 'POST' | 'PUT', body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });
const orgPath = (orgId: string) => `/orgs/${encodeURIComponent(orgId)}`;

export const fetchMemberships = (signal?: AbortSignal) =>
  apiRequest('/me/memberships', { schema: MembershipList, init: { signal } });

/**
 * "Rời Sự kiện" (Story 10.5-b; `204`): dòng của chính tài khoản ở Sự kiện thành `revoked`. Không vào lại được bằng lời mời
 * hay link soát vé; chỉ Owner "Khôi phục" được. Không còn là thành viên (hoặc là Owner của BTC) → `404 NOT_FOUND`.
 */
export const leaveEvent = (eventId: string) =>
  apiRequest(leaveEventApiPath(eventId), { schema: z.undefined(), init: { method: 'POST' } });

export const fetchOrganization = (orgId: string, signal?: AbortSignal) =>
  apiRequest(orgPath(orgId), { schema: Organization, init: { signal } });

export const fetchMembers = (orgId: string, signal?: AbortSignal) =>
  apiRequest(`${orgPath(orgId)}/members`, { schema: MemberList, init: { signal } });

/** Khóa TanStack Query: bảng "ai đang ở Sự kiện nào" của một BTC (chỉ Owner, Story 10.5-c). */
export const organizationEventMembersQueryKey = (orgId: string) => ['organizer', 'organization-event-members', orgId] as const;

/** `GET …/event-members`: mọi Sự kiện của BTC có thành viên, kèm từng thành viên (chỉ đọc). */
export const fetchOrganizationEventMembers = (orgId: string, signal?: AbortSignal) =>
  apiRequest(organizationEventMembersApiPath(orgId), { schema: OrganizationEventMembers, init: { signal } });

export const fetchPayoutAccount = (orgId: string, signal?: AbortSignal) =>
  apiRequest(`${orgPath(orgId)}/payout-account`, { schema: PayoutAccountOverview, init: { signal } });

/**
 * "Kiểm tra lại" dịch vụ thanh toán (Story 4.2-b, chỉ Owner): api dò nhà cung cấp thanh toán (trừ khi BTC không bị ngắt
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

/**
 * Lưu số điện thoại của BTC (mở tài khoản nhận tiền); trả BTC với số đã chuẩn hóa. Số liên hệ cũng là số đăng nhập của
 * Owner nên khi số đổi thật api đòi lần xác nhận lại (`reauthToken`): gọi qua `withReauth`.
 */
export const setContactPhone = (orgId: string, body: SetContactPhoneRequest, reauthToken?: string) =>
  apiRequest(`${orgPath(orgId)}/contact-phone`, {
    schema: Organization,
    init: withReauthHeader(json('PUT', body), reauthToken),
  });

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
