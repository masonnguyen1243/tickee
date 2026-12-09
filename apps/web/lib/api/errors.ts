import { ErrorCode } from '@tickee/contracts';

/** Lỗi duy nhất mà API client ném ra. `code` lấy từ `ErrorCode` của `@tickee/contracts`. */
export class ApiError extends Error {
  override readonly name = 'ApiError';
  readonly code: ErrorCode;
  readonly details: unknown;
  /** HTTP status; `null` khi không nhận được phản hồi (lỗi mạng). */
  readonly status: number | null;

  constructor(code: ErrorCode, message: string, details: unknown = null, status: number | null = null) {
    super(message);
    this.code = code;
    this.details = details;
    this.status = status;
  }
}

/** Request của một Sự kiện trong dashboard: `/orgs/:orgId/events/:eventId[/…]` (không gồm danh sách `/orgs/:orgId/events`). */
const EVENT_SCOPED_PATH = /^\/orgs\/[^/?#]+\/events\/[^/?#]+/;

/**
 * Mã lỗi web dùng cho response lỗi của `path`. Từ Story 10.1 guard của api trả `403 NOT_A_MEMBER` cho mọi request
 * `/orgs/:orgId/events/:eventId/…` khi Sự kiện không tồn tại, id sai dạng hoặc không thuộc BTC (trước là `404
 * EVENT_NOT_FOUND`), kể cả với Owner. Với web hai trường hợp là một ("không tìm thấy Sự kiện"), nên đổi về
 * `EVENT_NOT_FOUND` ngay tại API client: màn Sự kiện giữ `empty-state` cũ và `DashboardShell` không nhầm thành "bị xóa
 * khỏi BTC" (`NOT_A_MEMBER` của request cấp BTC giữ nguyên).
 */
export function errorCodeFor(path: string, code: ErrorCode): ErrorCode {
  return code === ErrorCode.NOT_A_MEMBER && EVENT_SCOPED_PATH.test(path) ? ErrorCode.EVENT_NOT_FOUND : code;
}

export function serviceUnavailableError(cause: unknown): ApiError {
  const error = new ApiError(
    ErrorCode.SERVICE_UNAVAILABLE,
    'Không kết nối được máy chủ. Vui lòng thử lại.',
    null,
    null,
  );
  error.cause = cause;
  return error;
}

export function invalidResponseError(status: number, details: unknown = null): ApiError {
  return new ApiError(ErrorCode.INTERNAL_ERROR, 'Máy chủ trả về dữ liệu không hợp lệ.', details, status);
}

/** Lỗi mạng (không nhận được phản hồi nào từ api): `serviceUnavailableError` của API client. */
export function isNetworkError(error: unknown): boolean {
  return error instanceof ApiError && error.status === null && error.code === ErrorCode.SERVICE_UNAVAILABLE;
}
