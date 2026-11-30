import { ErrorCode, EventStatus, type EventDetail } from '@tickee/contracts';

import { hasErrorCode } from '@/lib/auth/api';

/*
 * "Đóng băng" Sự kiện ở dashboard BTC (Story 7.4-b; Quyết định 2 của 7.4-a): Sự kiện bị Quản trị Tingee khóa, hoặc thuộc
 * BTC bị khóa, thì mọi lệnh ghi của BTC lên Sự kiện bị api chặn (`409 EVENT_LOCKED` / `409 ORGANIZATION_LOCKED`), nên
 * mọi chỗ sửa chuyển chỉ đọc và nút tắt kèm lý do. Sự kiện đã hủy giữ giao diện và câu chữ của Story 7.1, kể cả khi
 * cũng bị khóa (api kiểm "đã hủy" trước). Lý do đọc từ `EventDetail` (`lock`, `organizationLocked`) của chính Sự kiện
 * đang xem; lý do do Quản trị Tingee nhập chỉ có trong `notices` (banner), nên dòng lý do ở nút dùng câu cố định.
 */

/** Vì sao Sự kiện không sửa được. */
export const EventFreeze = {
  CANCELLED: 'cancelled',
  EVENT_LOCKED: 'event_locked',
  ORGANIZATION_LOCKED: 'organization_locked',
} as const;
export type EventFreeze = (typeof EventFreeze)[keyof typeof EventFreeze];

/** Lý do đóng băng theo thứ tự kiểm của api: đã hủy → Sự kiện bị khóa → BTC bị khóa; `null` khi sửa được. */
export function eventFreezeOf(event: Pick<EventDetail, 'status' | 'lock' | 'organizationLocked'>): EventFreeze | null {
  if (event.status === EventStatus.CANCELLED) return EventFreeze.CANCELLED;
  if (event.lock) return EventFreeze.EVENT_LOCKED;
  if (event.organizationLocked) return EventFreeze.ORGANIZATION_LOCKED;
  return null;
}

/** Dòng lý do khi Sự kiện bị khóa. */
export const EVENT_LOCKED_REASON = 'Sự kiện đang bị Tingee khóa nên không thay đổi được.';
/** Dòng lý do khi BTC bị khóa (cả "Tạo Sự kiện" ở trang chủ BTC). */
export const ORGANIZATION_LOCKED_REASON = 'BTC đang bị Tingee khóa nên không tạo hay thay đổi được Sự kiện.';

/** Câu lý do của khóa (Sự kiện hoặc BTC); `null` khi không bị khóa hoặc Sự kiện đã hủy (giữ câu riêng của 7.1). */
export function lockReasonOf(freeze: EventFreeze | null): string | null {
  if (freeze === EventFreeze.EVENT_LOCKED) return EVENT_LOCKED_REASON;
  if (freeze === EventFreeze.ORGANIZATION_LOCKED) return ORGANIZATION_LOCKED_REASON;
  return null;
}

/** Bề mặt chỉ đọc có câu riêng khi Sự kiện đã hủy (Story 7.1). */
export type FreezeSurface = 'ticket-types' | 'order-limit' | 'purchase-form' | 'setup' | 'publish';

/** Câu chỉ đọc của Sự kiện đã hủy theo bề mặt (giữ nguyên câu của 7.1 ở tab Hạng vé, Form mua, giới hạn Đơn). */
const CANCELLED_REASON: Readonly<Record<FreezeSurface, string>> = {
  'ticket-types': 'Sự kiện đã hủy, không sửa được Hạng vé.',
  'order-limit': 'Sự kiện đã hủy',
  'purchase-form': 'Sự kiện đã hủy, không sửa được Form mua.',
  setup: 'Sự kiện đã hủy, không sửa được nữa.',
  publish: 'Sự kiện đã hủy, không mở bán được.',
};

/** Câu chỉ đọc (banner, dòng lý do dưới nút tắt) của một bề mặt theo lý do đóng băng. */
export function freezeReason(freeze: EventFreeze, surface: FreezeSurface): string {
  return lockReasonOf(freeze) ?? CANCELLED_REASON[surface];
}

/** Câu chỉ đọc của `event` ở `surface`; `null` khi Sự kiện sửa được. */
export function readOnlyReasonOf(
  event: Pick<EventDetail, 'status' | 'lock' | 'organizationLocked'>,
  surface: FreezeSurface,
): string | null {
  const freeze = eventFreezeOf(event);
  return freeze ? freezeReason(freeze, surface) : null;
}

/** Lệnh ghi bị chặn vì Sự kiện hay BTC vừa bị khóa (trang còn dữ liệu cũ). */
export const isLockError = (error: unknown): boolean =>
  hasErrorCode(error, ErrorCode.EVENT_LOCKED) || hasErrorCode(error, ErrorCode.ORGANIZATION_LOCKED);

/**
 * Lệnh ghi bị chặn vì Sự kiện vừa bị hủy hoặc khóa ở nơi khác: trang Sự kiện tải lại để chuyển sang chỉ đọc
 * (`EventGate`).
 */
export const isFrozenError = (error: unknown): boolean =>
  hasErrorCode(error, ErrorCode.EVENT_CANCELLED) || isLockError(error);
