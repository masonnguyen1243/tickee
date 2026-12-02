import { ErrorCode, type MerchantConflictItem } from '@tickee/contracts';
import { asc, eq } from 'drizzle-orm';
import type { PlatformAdminContext, PlatformAdminReader } from '../../platform/access/index.js';
import { audit } from '../../platform/audit/index.js';
import { uniqueViolation, type Database } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { assertPhoneFree, contactPhoneInUse, READY_PHONE_KEY } from './contact-phone.js';
import { lockOrganizationById } from './organization-lock.js';
import { organizations } from './schema.js';

/*
 * Quản trị nền tảng xử lý BTC `conflict` (SĐT của BTC đã gắn với tài khoản nhận tiền có sẵn): xem danh sách và duyệt
 * sau khi đã xác minh bên ngoài rằng người nhập số đúng là chủ tài khoản đó.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const organizationNotFound = () => new AppError(ErrorCode.NOT_FOUND, 'Không tìm thấy BTC.');

/** BTC `conflict`, chờ lâu nhất trước. Đọc chéo mọi BTC nên chỉ nhận `tx` đã qua `platformAdminScope` (đã có audit). */
export async function listMerchantConflicts(reader: PlatformAdminReader): Promise<MerchantConflictItem[]> {
  const rows = await reader
    .select({
      organizationId: organizations.id,
      name: organizations.name,
      contactPhone: organizations.contactPhone,
      since: organizations.tingeeMerchantConflictSince,
    })
    .from(organizations)
    .where(eq(organizations.tingeeMerchantState, 'conflict'))
    .orderBy(asc(organizations.tingeeMerchantConflictSince), asc(organizations.id));
  return rows.flatMap((row) =>
    row.contactPhone && row.since
      ? [
          {
            organizationId: row.organizationId,
            name: row.name,
            contactPhone: row.contactPhone,
            since: row.since.toISOString(),
          },
        ]
      : [],
  );
}

/**
 * Quản trị duyệt BTC `conflict` → `ready`. Id lạ hoặc sai dạng → 404; BTC không ở `conflict` → 409
 * `MERCHANT_NOT_IN_CONFLICT`; `conflict` vì merchant đã thuộc BTC khác (không có id để duyệt) → 409 `MERCHANT_ID_TAKEN`;
 * SĐT đang do BTC `ready` khác giữ → 409 `CONTACT_PHONE_IN_USE`. Một transaction có khóa BTC, kèm audit.
 */
export async function acceptMerchantConflict(
  db: Database,
  ctx: PlatformAdminContext,
  organizationId: string,
): Promise<void> {
  if (!UUID.test(organizationId)) throw organizationNotFound();
  const id = organizationId.toLowerCase();
  try {
    await db.transaction(async (tx) => {
      if (!(await lockOrganizationById(tx, id))) throw organizationNotFound();
      const [row] = await tx
        .select({
          state: organizations.tingeeMerchantState,
          merchantId: organizations.tingeeMerchantId,
          phone: organizations.contactPhone,
        })
        .from(organizations)
        .where(eq(organizations.id, id));
      if (!row) throw organizationNotFound();
      if (row.state !== 'conflict' || !row.phone) {
        throw new AppError(ErrorCode.MERCHANT_NOT_IN_CONFLICT, 'BTC này không có tài khoản nhận tiền nào đang chờ duyệt.');
      }
      if (row.merchantId === null) {
        throw new AppError(
          ErrorCode.MERCHANT_ID_TAKEN,
          'Tài khoản nhận tiền này đã gắn với một BTC khác nên không thể duyệt.',
        );
      }
      await assertPhoneFree(tx, { phone: row.phone, exceptOrganizationId: id });
      await tx
        .update(organizations)
        .set({ tingeeMerchantState: 'ready', tingeeMerchantConflictSince: null })
        .where(eq(organizations.id, id));
      await audit.record(tx, {
        actorUserId: ctx.userId,
        organizationId: id,
        action: 'organization.merchant_accepted',
        target: { type: 'organization', id },
        changedFields: ['tingee_merchant_state'],
      });
    });
  } catch (err) {
    if (uniqueViolation(err) === READY_PHONE_KEY) throw contactPhoneInUse();
    throw err;
  }
}
