import { Role } from '@tickee/contracts';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { orgScope } from '../../platform/access/index.js';
import type { Database } from '../../platform/db/index.js';
import type { PayoutAccountLabel } from './payout-default-email.js';
import { members, payoutAccounts } from './schema.js';

/*
 * Phần dùng chung của hai email cảnh báo tài khoản nhận tiền (`payout-default-jobs.ts`: tài khoản mặc định của BTC;
 * `event-payout-jobs.ts`: tài khoản của một Sự kiện): đọc nhãn hai tài khoản và danh sách người nhận. Đổi ai nhận cảnh
 * báo hay cách đọc nhãn thì sửa ở đây, cho cả hai.
 */

/**
 * Ngân hàng + 4 số cuối của tài khoản cũ và mới (kể cả dòng đã hủy liên kết), chỉ trong BTC `organizationId`. Id `null`
 * cho nhãn `null` (không có tài khoản ở phía đó). Id không còn hoặc của BTC khác → `undefined` (cả cặp).
 */
export async function payoutAccountLabels(
  db: Database,
  organizationId: string,
  previousAccountId: string | null,
  nextAccountId: string | null,
): Promise<{ previous: PayoutAccountLabel | null; next: PayoutAccountLabel | null } | undefined> {
  const accountIds = [previousAccountId, nextAccountId].filter((id): id is string => id !== null);
  const accounts =
    accountIds.length === 0
      ? []
      : await db.orm
          .select({ id: payoutAccounts.id, bankName: payoutAccounts.bankName, accountLast4: payoutAccounts.accountLast4 })
          .from(payoutAccounts)
          .where(and(orgScope({ organizationId })(payoutAccounts), inArray(payoutAccounts.id, accountIds)));
  // `undefined`: id có trong payload nhưng không còn (hoặc của BTC khác); `null`: không có tài khoản ở phía đó.
  const accountOf = (id: string | null) => (id === null ? null : accounts.find((a) => a.id === id));
  const previous = accountOf(previousAccountId);
  const next = accountOf(nextAccountId);
  if (previous === undefined || next === undefined) return undefined;
  return { previous, next };
}

/** Người nhận cảnh báo: Owner của BTC lúc xử lý (tài khoản nhận tiền là việc cấp BTC, chỉ Owner). */
export async function payoutAlertRecipients(db: Database, organizationId: string): Promise<string[]> {
  const recipients = await db.orm
    .select({ userId: members.userId })
    .from(members)
    .where(and(orgScope({ organizationId })(members), eq(members.role, Role.OWNER)))
    .orderBy(asc(members.createdAt), asc(members.id));
  return recipients.map((r) => r.userId);
}
