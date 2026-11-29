import pg from 'pg';

/**
 * Tên ràng buộc unique bị vi phạm (lỗi pg `23505`, ở chính lỗi hoặc một tầng `cause` của Drizzle), hoặc `null` khi không
 * phải lỗi unique. Nơi gọi so tên với ràng buộc mình chờ: `uniqueViolation(err) === 'orders_code_key'`.
 */
export function uniqueViolation(err: unknown): string | null {
  let current: unknown = err;
  for (let depth = 0; depth < 8 && typeof current === 'object' && current !== null; depth++) {
    if (current instanceof pg.DatabaseError && current.code === '23505') return current.constraint ?? null;
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}
