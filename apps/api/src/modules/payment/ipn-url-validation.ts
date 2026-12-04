import { TINGEE_KEY_MAX_LENGTH } from '@tickee/contracts';
import { z } from 'zod';
import type { IpnCredential } from '../organizer/index.js';
import { urlValidationToken } from '../tingee/index.js';

/*
 * Xác thực URL IPN của Tingee (tài liệu Tingee "Xác thực URL webhook"): khi BTC tạo mới hay đổi URL IPN trên portal,
 * Tingee POST tới URL đó (header `webhook-type: url-validation`, body
 * `{"event":"url-validation","plainToken":"…","timestamp":<UNIX ms>,"clientId":"…"}`) và chỉ lưu URL khi nhận 200 kèm
 * `{"plainToken","encryptedToken"}`, `encryptedToken = hex(HMAC_SHA256(secret, plainToken))`. Tickee ký bằng Secret Token
 * của credential hiện hành (`retired_at IS NULL`) của BTC sở hữu `ipnKey`: credential đã thay có thể đã lộ. Hàm thuần:
 * không đọc DB, không log; controller gọi ngay sau khi đọc body, trước bước kiểm chữ ký IPN (Tingee không ký request
 * này theo công thức IPN).
 */

/** Giá trị `webhook-type` (header) và `event` (body) của request xác thực URL. */
export const URL_VALIDATION_EVENT = 'url-validation';

/**
 * Dạng `plainToken` được ký: Tingee gửi chuỗi hex ngẫu nhiên. Endpoint công khai trả HMAC của secret BTC trên chuỗi
 * người gọi chọn, nên không ký chuỗi tùy ý (JSON, có dấu `:`…).
 */
export const PLAIN_TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,256}$/;

/** Phản hồi xác thực URL: đúng hai khóa Tingee chờ. */
export interface UrlValidationResponse {
  /** Y nguyên giá trị nhận. */
  plainToken: string;
  /** Hex thường (64 ký tự) của `HMAC_SHA256(secret, plainToken)`. */
  encryptedToken: string;
}

/** Lý do từ chối request xác thực URL (chỉ để log). */
export type UrlValidationRejection =
  | 'url_validation_invalid_body'
  | 'url_validation_no_credential'
  | 'url_validation_client_mismatch';

export type UrlValidationResult =
  | { ok: true; response: UrlValidationResponse }
  /** Body không phải JSON (`fields` rỗng) hoặc sai schema: tên trường lỗi, không có giá trị. */
  | { ok: false; reason: 'url_validation_invalid_body'; fields: string[] }
  | { ok: false; reason: 'url_validation_no_credential' | 'url_validation_client_mismatch' };

/** Body request xác thực URL: chỉ các trường dùng tới. `clientId` thiếu, `null` hay rỗng đều là không có. */
const UrlValidationBody = z.object({
  plainToken: z.string().regex(PLAIN_TOKEN_PATTERN),
  clientId: z
    .string()
    .max(TINGEE_KEY_MAX_LENGTH)
    .nullish()
    .transform((v) => (v ? v : null)),
});

const parseJson = (body: string): { ok: true; json: unknown } | { ok: false } => {
  try {
    return { ok: true, json: JSON.parse(body) };
  } catch {
    return { ok: false };
  }
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Request là xác thực URL khi header `webhook-type` (không phân biệt hoa thường) là `url-validation`, hoặc body là JSON
 * object có `event: "url-validation"` (kể cả khi header mang giá trị khác). Còn lại là IPN thường.
 */
export function isUrlValidationRequest(webhookType: string | undefined, body: string): boolean {
  if (webhookType?.trim().toLowerCase() === URL_VALIDATION_EVENT) return true;
  const parsed = parseJson(body);
  return parsed.ok && isRecord(parsed.json) && parsed.json.event === URL_VALIDATION_EVENT;
}

/**
 * Trả lời request xác thực URL bằng credential hiện hành trong `credentials`: body hỏng → `url_validation_invalid_body`;
 * BTC không có credential hiện hành → `url_validation_no_credential`; `clientId` có mà khác Client ID của credential
 * hiện hành (key đã thay, key của BTC khác, key lạ) → `url_validation_client_mismatch`; còn lại ký `plainToken` bằng
 * Secret Token của credential hiện hành (kể cả khi body không có `clientId`).
 */
export function answerUrlValidation(
  body: string,
  credentials: readonly Pick<IpnCredential, 'clientId' | 'secretToken' | 'current'>[],
): UrlValidationResult {
  const json = parseJson(body);
  if (!json.ok) return { ok: false, reason: 'url_validation_invalid_body', fields: [] };
  const parsed = UrlValidationBody.safeParse(json.json);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.') || '(body)'))];
    return { ok: false, reason: 'url_validation_invalid_body', fields };
  }
  const current = credentials.find((credential) => credential.current);
  if (!current) return { ok: false, reason: 'url_validation_no_credential' };
  const { plainToken, clientId } = parsed.data;
  if (clientId !== null && clientId !== current.clientId) return { ok: false, reason: 'url_validation_client_mismatch' };
  return { ok: true, response: { plainToken, encryptedToken: urlValidationToken(current.secretToken, plainToken) } };
}

/** Lý do từ chối request xác thực URL của endpoint dùng key Master chung (chỉ để log). */
export type SharedUrlValidationRejection =
  | 'url_validation_invalid_body'
  | 'url_validation_client_mismatch'
  | 'url_validation_stale';

export type SharedUrlValidationResult =
  | { ok: true; plainToken: string }
  | { ok: false; reason: SharedUrlValidationRejection };

/** Lệch giờ tối đa (cả hai chiều) của `timestamp` trong request xác thực URL chung, như webhook (10 phút). */
export const SHARED_URL_VALIDATION_MAX_SKEW_MS = 10 * 60 * 1000;

const SharedUrlValidationBody = z.object({
  plainToken: z.string().regex(PLAIN_TOKEN_PATTERN),
  clientId: z.string().min(1).max(TINGEE_KEY_MAX_LENGTH),
  timestamp: z.union([z.number(), z.string().regex(/^\d{1,16}$/).transform(Number)]),
});

/**
 * Xác thực URL của endpoint CHUNG ký bằng key Master (webhook bank-link, IPN chung): endpoint công khai và không có đoạn
 * đường dẫn bí mật theo BTC, nên chỉ ký `plainToken` khi request chứng minh là của nhà cung cấp cho đúng key Master: `clientId`
 * CÓ và bằng `masterClientId`, `timestamp` (UNIX ms) CÓ và lệch `now` không quá 10 phút, `plainToken` đúng dạng. Thiếu hay sai
 * bất kỳ điều nào → từ chối (người gọi trả 400, không kèm token). Hàm thuần; người gọi tự tính `encryptedToken`. Luồng IPN
 * theo BTC (`answerUrlValidation`) giữ nguyên.
 */
export function answerSharedUrlValidation(
  json: unknown,
  settings: { masterClientId: string; now: number },
): SharedUrlValidationResult {
  const parsed = SharedUrlValidationBody.safeParse(json);
  if (!parsed.success) return { ok: false, reason: 'url_validation_invalid_body' };
  const { plainToken, clientId, timestamp } = parsed.data;
  if (clientId !== settings.masterClientId) return { ok: false, reason: 'url_validation_client_mismatch' };
  if (!Number.isFinite(timestamp) || Math.abs(settings.now - timestamp) > SHARED_URL_VALIDATION_MAX_SKEW_MS) {
    return { ok: false, reason: 'url_validation_stale' };
  }
  return { ok: true, plainToken };
}
