import { EVENT_PERMISSION_PRESETS, type EventPermission } from '@tickee/contracts';
import type { Harness } from '../identity/harness.js';
import { signUpMemberAccount, type MemberAccount } from './member-accounts.js';

/*
 * Thành viên Sự kiện cho test (Story 10.1): chèn thẳng dòng `event_members` bằng SQL (kết nối role `tickee_app`, như mã
 * thật), nhanh hơn đi qua lời mời email. Từ Story 11.1 chỉ dòng của Tài khoản Thành viên (`signUpMember`,
 * `signUpEventMember`) cho quyền; dòng của tài khoản Tickee như không có. Mọi test cần "người không phải Owner" dùng helper này thay cho dòng `members`
 * vai `admin` cũ. Luồng mời và nhận thật (Story 10.2) có helper ở `event-invitations.ts`.
 */

/** Bộ quyền dựng sẵn, dạng mảng mới (truyền thẳng vào `permissions`). */
export const MANAGER: EventPermission[] = [...EVENT_PERMISSION_PRESETS.manager];
export const SCANNER: EventPermission[] = [...EVENT_PERMISSION_PRESETS.scanner];

export interface AddEventMemberInput {
  eventId: string;
  userId: string;
  /** Mặc định bộ `manager` (mọi quyền cấp Sự kiện). */
  permissions?: readonly EventPermission[];
  /** Mặc định `active`. `revoked` cần `revokedBy` (mặc định chính `userId`). */
  status?: 'active' | 'revoked';
  revokedBy?: string;
  invitedVia?: 'email' | 'link';
}

/**
 * Chèn một dòng `event_members` cho `userId` ở Sự kiện `eventId` (BTC lấy từ Sự kiện). Trả id dòng. Trùng `(event_id,
 * user_id)` → lỗi unique của DB (test tự quyết dùng `setEventMemberPermissions` hay `revokeEventMember`).
 */
export async function addEventMember(h: Harness, input: AddEventMemberInput): Promise<string> {
  const status = input.status ?? 'active';
  const revokedBy = status === 'revoked' ? (input.revokedBy ?? input.userId) : null;
  const { rows } = await h.db.pool.query<{ id: string }>(
    `INSERT INTO event_members (organization_id, event_id, user_id, permissions, status, invited_via, revoked_by, revoked_at)
     SELECT e.organization_id, e.id, $2, $3::text[], $4, $5, $6, CASE WHEN $4 = 'revoked' THEN now() END
     FROM events e WHERE e.id = $1
     RETURNING id`,
    [input.eventId, input.userId, [...(input.permissions ?? MANAGER)], status, input.invitedVia ?? 'email', revokedBy],
  );
  if (!rows[0]) throw new Error('addEventMember: Sự kiện không tồn tại');
  return rows[0].id;
}

/**
 * Tạo một Tài khoản Thành viên (Story 11.1: chỉ `member_account` có quyền qua `event_members`) của BTC sở hữu `eventId`,
 * đăng nhập, rồi thêm làm Thành viên Sự kiện (mặc định bộ `manager`) của `eventId`.
 */
export async function signUpEventMember(
  h: Harness,
  eventId: string,
  permissions: readonly EventPermission[] = MANAGER,
): Promise<MemberAccount & { cookie: string; memberId: string }> {
  const user = await signUpMemberAccount(h, await organizationOfEvent(h, eventId));
  const memberId = await addEventMember(h, { eventId, userId: user.userId, permissions });
  return { ...user, memberId };
}

/** BTC sở hữu Sự kiện `eventId`. */
export async function organizationOfEvent(h: Harness, eventId: string): Promise<string> {
  const { rows } = await h.db.pool.query<{ organization_id: string }>(
    'SELECT organization_id FROM events WHERE id = $1',
    [eventId],
  );
  if (!rows[0]) throw new Error('organizationOfEvent: Sự kiện không tồn tại');
  return rows[0].organization_id;
}

/** Tài khoản Thành viên đã đăng nhập của BTC `organizationId` (chưa gán Sự kiện nào). */
export const signUpMember = (h: Harness, organizationId: string) => signUpMemberAccount(h, organizationId);

/** Đổi tập quyền của một dòng (sửa quyền có ở Story 10.2; test của 10.1 ghi thẳng DB). */
export async function setEventMemberPermissions(
  h: Harness,
  input: { eventId: string; userId: string; permissions: readonly EventPermission[] },
): Promise<void> {
  await h.db.pool.query('UPDATE event_members SET permissions = $3::text[] WHERE event_id = $1 AND user_id = $2', [
    input.eventId,
    input.userId,
    [...input.permissions],
  ]);
}

/** Thu hồi dòng của `userId` ở `eventId` (người thu hồi mặc định là chính họ). */
export async function revokeEventMember(
  h: Harness,
  input: { eventId: string; userId: string; revokedBy?: string },
): Promise<void> {
  await h.db.pool.query(
    `UPDATE event_members SET status = 'revoked', revoked_by = $3, revoked_at = now() WHERE event_id = $1 AND user_id = $2`,
    [input.eventId, input.userId, input.revokedBy ?? input.userId],
  );
}
