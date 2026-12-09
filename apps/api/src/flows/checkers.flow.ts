import { toEventIso, type CheckerList } from '@tickee/contracts';
import { scannersOf } from '../modules/event-access/index.js';
import { checkinEventOf } from '../modules/event/index.js';
import { userContacts } from '../modules/identity/index.js';
import type { AccessContext } from '../platform/access/index.js';
import type { Database } from '../platform/db/index.js';

/*
 * Danh sách CTV của Sự kiện ở tab Check-in (Story 5.6, FR-26, UX-DR39): Thành viên Sự kiện có tập quyền nằm trong bộ
 * Soát vé (`event-access.scannersOf`); thành viên có quyền khác không hiện ở đây. Ở flows vì ghép tên và email của tài
 * khoản (`identity.userContacts`) với Sự kiện của `event`.
 */

/**
 * Mọi người Soát vé đã nhận lời mời của Sự kiện `eventId` (kể cả đã bị thu hồi), theo lúc nhận tăng dần. Sự kiện đọc
 * qua `orgScope` (guard đã kiểm; biến mất giữa chừng → `404 EVENT_NOT_FOUND`). `name`: tên đã trim, rỗng → `null`; tài khoản không
 * còn → `name` và `email` đều `null`. `left`: dòng `revoked` do chính người đó tự "Rời Sự kiện" (chỉ Owner khôi phục được).
 */
export async function listCheckers(db: Database, ctx: AccessContext, eventId: string): Promise<CheckerList> {
  const event = await checkinEventOf(db.orm, ctx, eventId);
  const rows = await scannersOf(db.orm, ctx, event.id);
  const contacts = await userContacts(db.orm, rows.map((row) => row.userId));
  return {
    checkers: rows.map((row) => {
      const contact = contacts.get(row.userId);
      return {
        id: row.id,
        name: contact?.name.trim() || null,
        email: contact?.email ?? null,
        phone: contact?.phone ?? null,
        acceptedAt: toEventIso(row.acceptedAt),
        status: row.status,
        revokedAt: row.revokedAt ? toEventIso(row.revokedAt) : null,
        // Tự "Rời Sự kiện" (Story 10.5-b), cùng nghĩa `EventMember.left`: dòng `revoked` mà người thu hồi là chính họ.
        left: row.status === 'revoked' && row.revokedBy === row.userId,
      };
    }),
  };
}
