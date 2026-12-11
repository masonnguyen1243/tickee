import type { StreamSubscriber } from './realtime-hub.js';

/** Request sau `SessionGuard` (kiểu tối thiểu: `platform` không import kiểu của `identity`). */
interface RequestWithSessionId {
  session?: { session: { id: string } } | null;
}

/**
 * Người đăng ký stream của một route có phiên (Story 11.1, AD-17): `userId`, BTC (và Sự kiện) từ ctx của `PermissionGuard`,
 * `sessionId` từ phiên đã tra. `validUntil`: mốc hết sớm nhất của quyền bộ lọc cần (`null` khi không có).
 */
export function streamSubscriberOf(
  req: unknown,
  scope: { userId: string; organizationId: string; eventId?: string },
  validUntil: Date | null = null,
): StreamSubscriber {
  const sessionId = (req as RequestWithSessionId).session?.session.id;
  if (!sessionId) throw new Error('streamSubscriberOf: route SSE có quyền phải có phiên (SessionGuard)');
  return { ...scope, sessionId, validUntil };
}
