import { ErrorCode } from '@tickee/contracts';
import type { AccessContext } from '../../platform/access/index.js';
import type { DbExecutor } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { organizationLocked } from './sale-rules.js';
import type { events } from './schema.js';

/*
 * "Đóng băng" lệnh ghi của BTC lên Sự kiện (Story 7.1, Story 7.4 Quyết định 2). Mọi lệnh ghi (sửa thông tin, Hạng vé, form
 * mua, giới hạn Đơn, mở bán, Ẩn, Hiện lại, Kết thúc, Hủy) gọi các hàm dưới đây ngay sau khi đã khóa dòng Sự kiện, trước
 * mọi kiểm khác: Sự kiện đã hủy kiểm trước khóa và giữ mã cũ (sửa thông tin, Hạng vé, form, giới hạn Đơn →
 * `EVENT_CANCELLED` qua `assertEventWritable`; Ẩn, Hiện lại, Kết thúc, Hủy → `EVENT_STATUS_CONFLICT`; Mở bán →
 * `EVENT_NOT_DRAFT`), rồi `EVENT_LOCKED`, rồi `ORGANIZATION_LOCKED`. Khóa BTC đọc không khóa dòng
 * `organizations` (Design Notes 7.4: lệnh ghi xen ngay trước lúc khóa commit cho kết quả như xảy ra trước khi khóa).
 * Check-in, tra tay, mời/thu hồi CTV, xem và xuất Đơn không gọi các hàm này.
 */

type EventRow = typeof events.$inferSelect;

/** Sửa Sự kiện đã hủy (thông tin, Hạng vé, form mua, giới hạn Vé/Đơn, khôi phục CTV): `409 EVENT_CANCELLED`. */
export const eventCancelled = () => new AppError(ErrorCode.EVENT_CANCELLED, 'Sự kiện đã hủy, không sửa được.');

/** Lệnh ghi của BTC lên Sự kiện đang bị Quản trị Tingee khóa: `409 EVENT_LOCKED`. */
export const eventLocked = () =>
  new AppError(ErrorCode.EVENT_LOCKED, 'Sự kiện đang bị Tingee khóa, không thay đổi được. Liên hệ Tingee.');

/** Lệnh ghi của BTC lên Sự kiện (kể cả tạo Sự kiện mới) khi BTC đang bị Quản trị Tingee khóa: `409 ORGANIZATION_LOCKED`. */
export const organizationIsLocked = () =>
  new AppError(ErrorCode.ORGANIZATION_LOCKED, 'BTC đang bị Tingee khóa, không tạo hay thay đổi được Sự kiện. Liên hệ Tingee.');

/** BTC đang bị khóa → `409 ORGANIZATION_LOCKED` (tạo Sự kiện mới, và bước cuối của `assertEventUnlocked`). */
export async function assertOrganizationUnlocked(
  db: DbExecutor,
  scope: Pick<AccessContext, 'organizationId'>,
): Promise<void> {
  if (await organizationLocked(db, scope)) throw organizationIsLocked();
}

/** Sự kiện bị khóa → `409 EVENT_LOCKED`; BTC của Sự kiện bị khóa → `409 ORGANIZATION_LOCKED`. */
export async function assertEventUnlocked(
  db: DbExecutor,
  event: Pick<EventRow, 'lockedAt' | 'organizationId'>,
): Promise<void> {
  if (event.lockedAt !== null) throw eventLocked();
  await assertOrganizationUnlocked(db, { organizationId: event.organizationId });
}

/**
 * Đủ thứ tự của lệnh ghi: Sự kiện đã hủy → `409 EVENT_CANCELLED`, rồi `assertEventUnlocked`. Lệnh mà Sự kiện đã hủy có
 * mã riêng (Ẩn/Hiện lại/Kết thúc/Hủy → `409 EVENT_STATUS_CONFLICT`, mở bán → `409 EVENT_NOT_DRAFT`) giữ mã đó rồi gọi
 * thẳng `assertEventUnlocked`.
 */
export async function assertEventWritable(
  db: DbExecutor,
  event: Pick<EventRow, 'status' | 'lockedAt' | 'organizationId'>,
): Promise<void> {
  if (event.status === 'cancelled') throw eventCancelled();
  await assertEventUnlocked(db, event);
}
