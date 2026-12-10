import {
  AcceptedEventInvitation,
  EVENT_INVITATION_ACCEPT_API_PATH,
  EVENT_INVITATION_PREVIEW_API_PATH,
  EventInvitationPreview,
  EventMember,
  EventMemberAction,
  eventMemberActionApiPath,
  eventMemberApiPath,
  EventMemberList,
  eventMembersApiPath,
  type AssignEventMemberRequest,
  type EventInvitationTokenRequest,
  type UpdateEventMemberRequest,
} from '@tickee/contracts';
import { z } from 'zod';

import { apiRequest } from '@/lib/api/client';
import { withReauthHeader } from '@/lib/auth/reauth';

/*
 * Thành viên Sự kiện (Story 10.2, 11.3): tab "Thành viên" của Owner (danh sách, gán Tài khoản Thành viên, sửa quyền, thu
 * hồi, khôi phục) và trang nhận lời mời `/loi-moi-su-kien` (còn tới Story 11.5). Đường dẫn và schema lấy từ contracts.
 */

/** Khóa TanStack Query: thành viên và lời mời đang chờ của một Sự kiện. */
export const eventMembersQueryKey = (orgId: string, eventId: string) =>
  ['organizer', 'event-members', orgId, eventId] as const;

/** `GET …/members`: mọi thành viên (kể cả đã thu hồi) và lời mời đang chờ. */
export const fetchEventMembers = (orgId: string, eventId: string, signal?: AbortSignal) =>
  apiRequest(eventMembersApiPath(orgId, eventId), { schema: EventMemberList, init: { signal } });

/**
 * `POST …/members` (`201` gán mới, `200` khôi phục dòng đã thu hồi với tập mới hoặc đã gán đúng tập này): gán Tài khoản
 * Thành viên `username`. Tập có quyền ngoài bộ Soát vé cần grant nhóm (`reauthToken`); thiếu → `403 REAUTH_REQUIRED`.
 * Dòng `active` khác tập → `409 EVENT_MEMBER_ASSIGNED` (`details.memberId`).
 */
export const assignEventMember = (orgId: string, eventId: string, body: AssignEventMemberRequest, reauthToken?: string) =>
  apiRequest(eventMembersApiPath(orgId, eventId), {
    schema: EventMember,
    init: withReauthHeader({ method: 'POST', body: JSON.stringify(body) }, reauthToken),
  });

/**
 * `PATCH …/members/:memberId` (`204`): thay cả tập quyền; có hiệu lực ở request kế tiếp của người đó. Tập mới có quyền
 * ngoài bộ Soát vé cần grant nhóm (`reauthToken`).
 */
export const updateEventMember = (
  orgId: string,
  eventId: string,
  memberId: string,
  body: UpdateEventMemberRequest,
  reauthToken?: string,
) =>
  apiRequest(eventMemberApiPath(orgId, eventId, memberId), {
    schema: z.undefined(),
    init: withReauthHeader({ method: 'PATCH', body: JSON.stringify(body) }, reauthToken),
  });

/** `POST …/members/:memberId/{revoke,restore}` (`204`). */
export const setEventMemberStatus = (orgId: string, eventId: string, memberId: string, action: EventMemberAction) =>
  apiRequest(eventMemberActionApiPath(orgId, eventId, memberId, action), {
    schema: z.undefined(),
    init: { method: 'POST' },
  });

// ---------------------------------------------------------------------------------------------------------------
// Trang nhận lời mời
// ---------------------------------------------------------------------------------------------------------------

/**
 * Khóa TanStack Query: xem trước lời mời `token` cho tài khoản `userId` (`null` khi chưa đăng nhập). `emailMatches` của
 * kết quả phụ thuộc người đang đăng nhập, nên bản xem trước của người này không được dùng lại cho người khác.
 */
export const eventInvitationPreviewQueryKey = (token: string, userId: string | null) =>
  ['organizer', 'event-invitation-preview', token, userId] as const;

/** Token chỉ đi trong body `POST`, không bao giờ trong đường dẫn hay query. */
const tokenBody = (token: string, signal?: AbortSignal): RequestInit => ({
  method: 'POST',
  body: JSON.stringify({ token } satisfies EventInvitationTokenRequest),
  signal,
});

/** `POST /v1/event-invitations/preview` (không bắt buộc đăng nhập). Link hỏng → `404 EVENT_INVITATION_INVALID`. */
export const previewEventInvitation = (token: string, signal?: AbortSignal) =>
  apiRequest(EVENT_INVITATION_PREVIEW_API_PATH, { schema: EventInvitationPreview, init: tokenBody(token, signal) });

/** `POST /v1/event-invitations/accept` (cần đăng nhập, đúng email được mời). */
export const acceptEventInvitation = (token: string) =>
  apiRequest(EVENT_INVITATION_ACCEPT_API_PATH, { schema: AcceptedEventInvitation, init: tokenBody(token) });
