import type { Request } from 'express';

/**
 * IP của client: `req.ip` theo `TRUST_PROXY_HOPS` (`roles/api.ts` đặt `trust proxy` đúng số hop tin cậy, không tin
 * `X-Forwarded-For` do client tự gửi); thiếu thì địa chỉ socket. Chỉ dùng làm khóa bộ đếm (dạng HMAC), không bao giờ lưu
 * hay log nguyên văn.
 */
export const clientIp = (req: Pick<Request, 'ip' | 'socket'>): string => req.ip ?? req.socket.remoteAddress ?? 'unknown';
