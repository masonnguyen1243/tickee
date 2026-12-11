import {
  EventMember,
  EventMemberAction,
  eventMemberActionApiPath,
  eventMemberApiPath,
  EventMemberList,
  eventMembersApiPath,
  type AssignEventMemberRequest,
  type UpdateEventMemberRequest,
} from '@tickee/contracts';
import { z } from 'zod';

import { apiRequest } from '@/lib/api/client';

/*
 * Thành viên Sự kiện (Story 10.2, 11.3): tab "Thành viên" của Owner (danh sách, gán Tài khoản Thành viên, sửa quyền, thu
 * hồi, khôi phục). Lời mời email đã gỡ ở Story 11.5. Đường dẫn và schema lấy từ contracts.
 */

/** Khóa TanStack Query: thành viên của một Sự kiện. */
export const eventMembersQueryKey = (orgId: string, eventId: string) =>
  ['organizer', 'event-members', orgId, eventId] as const;

/** `GET …/members`: mọi thành viên (kể cả đã thu hồi). */
export const fetchEventMembers = (orgId: string, eventId: string, signal?: AbortSignal) =>
  apiRequest(eventMembersApiPath(orgId, eventId), { schema: EventMemberList, init: { signal } });

/**
 * `POST …/members` (`201` gán mới, `200` khôi phục dòng đã thu hồi với tập mới hoặc đã gán đúng tập này): gán Tài khoản
 * Thành viên `username` (không cần xác nhận lại). Dòng `active` khác tập → `409 EVENT_MEMBER_ASSIGNED` (`details.memberId`).
 */
export const assignEventMember = (orgId: string, eventId: string, body: AssignEventMemberRequest) =>
  apiRequest(eventMembersApiPath(orgId, eventId), {
    schema: EventMember,
    init: { method: 'POST', body: JSON.stringify(body) },
  });

/**
 * `PATCH …/members/:memberId` (`204`): thay cả tập quyền; có hiệu lực ở request kế tiếp của người đó (không cần xác
 * nhận lại).
 */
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
