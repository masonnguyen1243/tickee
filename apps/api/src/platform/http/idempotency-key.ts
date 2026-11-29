import { ErrorCode, IDEMPOTENCY_KEY_HEADER, IdempotencyKey } from '@tickee/contracts';
import { AppError } from './app-error.js';

/**
 * Header `Idempotency-Key` (AD-31) đọc bằng `@Headers(IDEMPOTENCY_KEY_HEADER)`: uuid thì trả nguyên văn; thiếu hoặc không
 * phải uuid → `400 VALIDATION_FAILED`, cùng dạng với `parseRequest` (issue `headers.idempotency-key`, mã `invalid_type`
 * khi thiếu, `invalid_format` khi sai dạng; không lặp lại giá trị). Nơi lưu khóa tự chuẩn hóa (vd. chữ thường).
 */
export function idempotencyKeyOf(raw: unknown): string {
  const parsed = IdempotencyKey.safeParse(raw);
  if (parsed.success) return parsed.data;
  const issue = { path: `headers.${IDEMPOTENCY_KEY_HEADER}`, code: raw === undefined ? 'invalid_type' : 'invalid_format' };
  throw new AppError(ErrorCode.VALIDATION_FAILED, 'Yêu cầu không hợp lệ.', { details: { issues: [issue] } });
}
