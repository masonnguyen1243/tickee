import { createHmac, hkdfSync } from 'node:crypto';
import { and, desc, gt, sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { dbNow, type Tx } from '../db/index.js';

/*
 * Lõi chung của các bộ giới hạn tốc độ cửa sổ trượt đếm trong Postgres (AD-31, E5-5): mỗi lần được tính là một dòng có
 * `created_at` trong bảng của bộ đếm. Mỗi bộ đếm vẫn tự giữ bảng, thứ tự khóa, cách dọn, mã lỗi và câu chữ của mình; ở
 * đây chỉ có khóa advisory, phép "tìm lần thứ N trong cửa sổ" và khóa HMAC.
 */

/**
 * Khóa advisory theo transaction (`pg_advisory_xact_lock`) trên một khóa chữ, nhả khi `tx` kết thúc. Request song song
 * cùng khóa xếp hàng nên không cùng lọt quá trần. Nhiều khóa trong một `tx` phải luôn lấy theo cùng một thứ tự.
 */
export async function advisoryLock(tx: Tx, key: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

/**
 * Khóa HMAC 32 byte tách miền bằng HKDF-SHA256 từ khóa gốc (vd. `BETTER_AUTH_SECRET`), salt `tickee`, nhãn `label`
 * riêng cho từng bộ đếm: cùng gốc nhưng không bộ nào suy ra được khóa của bộ khác (hay khóa ký session).
 */
export function hmacKeyOf(secret: string, label: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, 'tickee', label, 32));
}

/** HMAC-SHA256 hex của `value` bằng khóa của `hmacKeyOf`. Bộ đếm chỉ lưu giá trị này, không lưu IP/email thô. */
export function hmacHex(key: Buffer, value: string): string {
  return createHmac('sha256', key).update(value).digest('hex');
}

/** Một giới hạn: tối đa `limit` dòng khớp `match` trong cửa sổ trượt `windowSeconds` giây tính tới `now()`. */
export interface RateLimitRule {
  match: SQL;
  limit: number;
  windowSeconds: number;
}

/**
 * Số giây phải chờ theo giới hạn chặn lâu nhất (tối thiểu 1), hoặc `null` nếu chưa chạm giới hạn nào. Mỗi giới hạn chỉ
 * đọc đúng một dòng của bảng chứa cột `createdAt`: dòng thứ `limit` tính từ mới nhất trong cửa sổ (`OFFSET limit - 1
 * LIMIT 1`). Có dòng đó → đã chạm giới hạn, và mốc được thử lại là `created_at` của nó cộng `windowSeconds`. Cửa sổ và
 * "bây giờ" đều là `now()` của `tx` (giờ bắt đầu transaction, cùng mốc với `created_at` mặc định của dòng sắp ghi).
 * Không ghi gì: bộ đếm tự ghi dòng của lần được tính sau khi hàm trả `null`, trong cùng `tx`.
 */
export async function retryAfterSeconds(
  tx: Tx,
  input: { createdAt: PgColumn; rules: readonly RateLimitRule[] },
): Promise<number | null> {
  const { createdAt, rules } = input;
  // Thời điểm (ms) sớm nhất được thử lại theo từng giới hạn đang chạm.
  const allowedAt: number[] = [];
  for (const { match, limit, windowSeconds } of rules) {
    const [row] = await tx
      .select({ createdAt })
      .from(createdAt.table)
      .where(and(match, gt(createdAt, sql`now() - make_interval(secs => ${windowSeconds})`)))
      .orderBy(desc(createdAt))
      .offset(limit - 1)
      .limit(1);
    if (row) allowedAt.push((row.createdAt as Date).getTime() + windowSeconds * 1000);
  }
  if (allowedAt.length === 0) return null;
  const now = (await dbNow(tx)).getTime();
  return Math.max(1, Math.ceil((Math.max(...allowedAt) - now) / 1000));
}
