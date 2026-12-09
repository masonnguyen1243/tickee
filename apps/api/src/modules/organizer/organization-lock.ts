import { ErrorCode } from '@tickee/contracts';
import { eq } from 'drizzle-orm';
import { orgScope, type AccessContext } from '../../platform/access/index.js';
import type { Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { organizations } from './schema.js';

/**
 * Khóa dòng `organizations` của BTC tới hết transaction (`FOR UPDATE`): các lần ghi cần chạy lần lượt trong một BTC
 * (tài khoản nhận tiền, chuyển quyền Owner) gọi hàm này đầu tiên. BTC không còn → `NOT_A_MEMBER`. `flows` cũng
 * dùng (mời chuyển quyền Owner, Story 10.5-a).
 */
export async function lockOrganization(tx: Tx, ctx: AccessContext): Promise<void> {
  const [org] = await tx
    .select({ id: organizations.id })
    .from(organizations)
    .where(orgScope(ctx)({ organizationId: organizations.id }))
    .for('update');
  if (!org) throw new AppError(ErrorCode.NOT_A_MEMBER, 'Bạn không phải thành viên của BTC này.');
}

/**
 * Như `lockOrganization` nhưng theo id BTC, cho luồng không có `AccessContext` (job nền, Quản trị nền tảng): khóa dòng
 * `FOR UPDATE` tới hết transaction. Trả `false` khi BTC không còn. `flows` cũng dùng (nhận quyền Owner, Story 10.5-a).
 */
export async function lockOrganizationById(tx: Tx, organizationId: string): Promise<boolean> {
  const [org] = await tx
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .for('update');
  return org !== undefined;
}
