import { ErrorCode } from '@tickee/contracts';
import { and, eq, ne } from 'drizzle-orm';
import type { Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { organizations } from './schema.js';

/** Tên unique index một phần "mỗi SĐT một BTC `ready`"; vi phạm cũng là `CONTACT_PHONE_IN_USE`. */
export const READY_PHONE_KEY = 'organizations_ready_contact_phone_key';

export function contactPhoneInUse(): AppError {
  return new AppError(ErrorCode.CONTACT_PHONE_IN_USE, 'Số điện thoại này đã được một BTC khác dùng.');
}

/**
 * Ném `CONTACT_PHONE_IN_USE` khi một BTC khác ở trạng thái merchant `ready` đang dùng `phone` (đã chuẩn hóa `0xxxxxxxxx`).
 * BTC `none` hoặc `conflict` không giữ số. Unique index một phần là lưới an toàn cuối cùng cho cuộc đua.
 */
export async function assertPhoneFree(
  tx: Tx,
  input: { phone: string; exceptOrganizationId?: string },
): Promise<void> {
  const [holder] = await tx
    .select({ id: organizations.id })
    .from(organizations)
    .where(
      and(
        eq(organizations.contactPhone, input.phone),
        eq(organizations.tingeeMerchantState, 'ready'),
        input.exceptOrganizationId ? ne(organizations.id, input.exceptOrganizationId) : undefined,
      ),
    )
    .limit(1);
  if (holder) throw contactPhoneInUse();
}
