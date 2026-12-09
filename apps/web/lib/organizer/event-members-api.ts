import {
  AcceptedEventInvitation,
  EVENT_INVITATION_ACCEPT_API_PATH,
  EVENT_INVITATION_PREVIEW_API_PATH,
  EventInvitation,
  EventInvitationPreview,
  eventInvitationResendApiPath,
  eventInvitationRevokeApiPath,
  eventInvitationsApiPath,
  EventMemberAction,
  eventMemberActionApiPath,
  eventMemberApiPath,
  EventMemberList,
  eventMembersApiPath,
  type EventInvitationTokenRequest,
  type InviteEventMemberRequest,
  type UpdateEventMemberRequest,
} from '@tickee/contracts';
import { z } from 'zod';

import { apiRequest } from '@/lib/api/client';

/*
 * Thành viên Sự kiện (Story 10.2): tab "Thành viên" của Owner (danh sách, mời, sửa quyền, thu hồi, khôi phục, thu hồi lời
 * mời) và trang nhận lời mời `/loi-moi-su-kien`. Đường dẫn và schema lấy từ contracts.
 */

/** Khóa TanStack Query: thành viên và lời mời đang chờ của một Sự kiện. */
export const eventMembersQueryKey = (orgId: string, eventId: string) =>
  ['organizer', 'event-members', orgId, eventId] as const;

/** `GET …/members`: mọi thành viên (kể cả đã thu hồi) và lời mời đang chờ. */
export const fetchEventMembers = (orgId: string, eventId: string, signal?: AbortSignal) =>
  apiRequest(eventMembersApiPath(orgId, eventId), { schema: EventMemberList, init: { signal } });

/** `POST …/invitations` (`201`): mời một email với tập quyền; lời mời đang chờ của cùng email bị thay. */
export const inviteEventMember = (orgId: string, eventId: string, body: InviteEventMemberRequest) =>
  apiRequest(eventInvitationsApiPath(orgId, eventId), {
    schema: EventInvitation,
    init: { method: 'POST', body: JSON.stringify(body) },
  });

/** `POST …/invitations/:invitationId/revoke` (`204`): link trong email hết dùng. */
export const revokeEventInvitation = (orgId: string, eventId: string, invitationId: string) =>
  apiRequest(eventInvitationRevokeApiPath(orgId, eventId, invitationId), {
    schema: z.undefined(),
    init: { method: 'POST' },
  });

/**
 * `POST …/invitations/:invitationId/resend` (`204`, Story 10.5-c): xếp lại job gửi email của lời mời đang chờ khi email
 * chưa gửi được. Email đã gửi → `409 INVITATION_EMAIL_ALREADY_SENT`; lời mời không còn chờ → `404 NOT_FOUND`.
 */
export const resendEventInvitation = (orgId: string, eventId: string, invitationId: string) =>
  apiRequest(eventInvitationResendApiPath(orgId, eventId, invitationId), {
    schema: z.undefined(),
    init: { method: 'POST' },
  });

/** `PATCH …/members/:memberId` (`204`): thay cả tập quyền; có hiệu lực ở request kế tiếp của người đó. */
export const updateEventMember = (orgId: string, eventId: string, memberId: string, body: UpdateEventMemberRequest) =>
  apiRequest(eventMemberApiPath(orgId, eventId, memberId), {
    schema: z.undefined(),
    init: { method: 'PATCH', body: JSON.stringify(body) },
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
