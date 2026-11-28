import { z } from 'zod';

// ---------------------------------------------------------------------------------------------------------------
// Token của BTC (Story 4.5-a): số dư và hạn mức đọc thẳng từ Tingee bằng key của BTC, không lưu
// ---------------------------------------------------------------------------------------------------------------

/**
 * Kết quả một lần đọc Token của BTC (`TokenReading.status`):
 * - `ok`: Tingee trả số dư và hạn mức;
 * - `unavailable`: chưa đọc được (Tingee quá 3 giây, lỗi, phản hồi sai dạng, từ chối key; không giải mã được key);
 * - `no_payout_account`: BTC chưa có tài khoản nhận tiền mặc định (không có key để đọc), api không gọi Tingee.
 */
export const TokenReadingStatus = {
  OK: 'ok',
  UNAVAILABLE: 'unavailable',
  NO_PAYOUT_ACCOUNT: 'no_payout_account',
} as const;
export type TokenReadingStatus = (typeof TokenReadingStatus)[keyof typeof TokenReadingStatus];

/**
 * Token của BTC đọc được từ Tingee: `balance` số dư (số nguyên, âm khi đã dùng vào hạn mức), `creditLimit` hạn mức trả
 * sau (số nguyên ≥ 0), `available` Token khả dụng = `balance + creditLimit` (api tính), `readAt` giờ của lần đọc thật
 * từ Tingee (đồng hồ server), kể cả khi api dùng lại kết quả của lần đọc đó (`TokenOverview`). Không lưu ở DB, Redis,
 * audit hay log.
 */
export const TokenBalanceReading = z
  .object({
    status: z.literal(TokenReadingStatus.OK),
    balance: z.number().int(),
    creditLimit: z.number().int().nonnegative(),
    available: z.number().int(),
    readAt: z.iso.datetime(),
  })
  .refine((reading) => reading.available === reading.balance + reading.creditLimit, {
    message: 'available = balance + creditLimit',
    path: ['available'],
  });
export type TokenBalanceReading = z.infer<typeof TokenBalanceReading>;

/** Kết quả đọc Token (`TokenReadingStatus`): số đọc được, hoặc lý do không có số. */
export const TokenReading = z.discriminatedUnion('status', [
  TokenBalanceReading,
  z.object({ status: z.literal(TokenReadingStatus.UNAVAILABLE) }),
  z.object({ status: z.literal(TokenReadingStatus.NO_PAYOUT_ACCOUNT) }),
]);
export type TokenReading = z.infer<typeof TokenReading>;

// ---------------------------------------------------------------------------------------------------------------
// Cảnh báo Token (Story 4.5-b): Owner đặt ngưỡng; Token khả dụng xuống dưới ngưỡng thì email + banner cho Owner
// ---------------------------------------------------------------------------------------------------------------

/** Ngưỡng cảnh báo Token nhỏ nhất và lớn nhất (số Token nguyên; CHECK của DB cùng khoảng này). */
export const TOKEN_ALERT_THRESHOLD_MIN = 1;
export const TOKEN_ALERT_THRESHOLD_MAX = 1_000_000_000_000;

/** Ngưỡng cảnh báo Token: số nguyên từ `TOKEN_ALERT_THRESHOLD_MIN` tới `TOKEN_ALERT_THRESHOLD_MAX`. */
export const TokenAlertThreshold = z.number().int().min(TOKEN_ALERT_THRESHOLD_MIN).max(TOKEN_ALERT_THRESHOLD_MAX);

/**
 * `PUT /v1/orgs/:orgId/token/alert-threshold` (chỉ Owner, `token_alert.manage`): đặt ngưỡng, hoặc `null` để tắt cảnh
 * báo. Trường bắt buộc (thiếu → 400); số lẻ, chuỗi, ngoài khoảng → 400. Trả `TokenAlert` sau khi lưu.
 */
export const TokenAlertThresholdInput = z.object({ threshold: TokenAlertThreshold.nullable() });
export type TokenAlertThresholdInput = z.infer<typeof TokenAlertThresholdInput>;

/**
 * Trạng thái cảnh báo Token của BTC: `threshold` ngưỡng Owner đặt (`null`: chưa đặt / đã tắt), `belowThresholdSince`
 * lúc Token khả dụng xuống dưới ngưỡng lần gần nhất (đồng hồ DB; `null`: không dưới ngưỡng). Mỗi lần vượt ngưỡng là một
 * mốc mới: khóa chống gửi lặp email và `version` của banner. `belowThresholdSince` chỉ khác `null` khi có ngưỡng.
 */
export const TokenAlert = z
  .object({
    threshold: TokenAlertThreshold.nullable(),
    belowThresholdSince: z.iso.datetime().nullable(),
  })
  .refine((alert) => alert.belowThresholdSince === null || alert.threshold !== null, {
    message: 'belowThresholdSince chỉ có khi đã đặt ngưỡng',
    path: ['belowThresholdSince'],
  });
export type TokenAlert = z.infer<typeof TokenAlert>;

/**
 * Lịch job dò Token của vai worker (cron, UTC): đầu mỗi giờ, tuần tự qua các BTC có ngưỡng và dịch vụ thanh toán
 * `active`; mỗi BTC đọc Token như `GET …/token` rồi đánh giá ngưỡng.
 */
export const TOKEN_ALERT_SCAN_CRON = '0 * * * *';

/**
 * `GET /v1/orgs/:orgId/token` (Owner và Admin, `token.view`): một lần đọc Token bằng key của tài khoản nhận tiền mặc
 * định (timeout 3 giây, không retry, không lưu); các lần xem cùng BTC, cùng credential dùng chung lời gọi Tingee đang
 * chạy và kết quả của nó (kể cả `unavailable`) thêm 5 giây sau khi lời gọi xong, chỉ trong bộ nhớ tiến trình api.
 * `tingeePortalUrl` (portal Tingee nơi mua Token, ứng với môi trường Tingee mà api đang gọi) chỉ có khi người gọi có
 * `token.purchase` (Owner); Tickee không bán Token. `alert` (Story 4.5-b): trạng thái cảnh báo sau lần đánh giá ngưỡng
 * của chính request này (đọc `ok` mới đánh giá; đọc không được thì giữ nguyên trạng thái đã lưu).
 */
export const TokenOverview = z.object({
  reading: TokenReading,
  tingeePortalUrl: z.string().optional(),
  alert: TokenAlert,
});
export type TokenOverview = z.infer<typeof TokenOverview>;

/** Đường API (sau `/v1`) của Token của BTC (GET): trả `TokenOverview`. */
export const tokenApiPath = (organizationId: string): string => `/orgs/${encodeURIComponent(organizationId)}/token`;

/** Đường API (sau `/v1`) của ngưỡng cảnh báo Token (PUT, chỉ Owner): nhận `TokenAlertThresholdInput`, trả `TokenAlert`. */
export const tokenAlertThresholdApiPath = (organizationId: string): string =>
  `${tokenApiPath(organizationId)}/alert-threshold`;
