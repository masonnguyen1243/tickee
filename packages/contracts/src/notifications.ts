import { JobQueue } from './jobs.js';
import { isEventPermission, Permission, type EventPermission } from './organizer.js';
import { StatusNoticeCode } from './reporting.js';

// ---------------------------------------------------------------------------------------------------------------
// Danh mục thông báo (Story 4.5-b, review kiến trúc R-18): loại, sự kiện kích hoạt, quyền nhận, kênh, khóa chống gửi lặp
// ---------------------------------------------------------------------------------------------------------------

/*
 * Mỗi thông báo gửi cho người của BTC khai báo một dòng ở đây; api đọc quyền nhận và khóa từ dòng đó (email và banner).
 * Người nhận suy từ đúng một quyền (AD-26, Story 10.5): quyền cấp Sự kiện → Owner và Thành viên Sự kiện `active` của đúng
 * Sự kiện đó có quyền ấy; quyền cấp BTC → chỉ Owner. Hiện có cảnh báo Token dưới ngưỡng (Story 4.5-b) và mất quyền Google Sheets (Story 6.6); các
 * thông báo khác (email Vé, đổi giờ/địa điểm, Cần xử lý…) thêm sau.
 */

/** Loại thông báo. */
export const NotificationKind = {
  TOKEN_BELOW_THRESHOLD: 'token_below_threshold',
  SHEETS_AUTH_REVOKED: 'sheets_auth_revoked',
} as const;
export type NotificationKind = (typeof NotificationKind)[keyof typeof NotificationKind];

/** Kênh gửi: email (job pg-boss) hoặc banner trên dashboard (`reporting.notices`, `status-banner`). */
export const NotificationChannel = {
  EMAIL: 'email',
  BANNER: 'banner',
} as const;
export type NotificationChannel = (typeof NotificationChannel)[keyof typeof NotificationChannel];

/** Một dòng của danh mục. */
export interface NotificationSpec {
  /** Sự kiện kích hoạt (mô tả cho người đọc). */
  trigger: string;
  /**
   * Quyền quyết định người nhận, tính lúc gửi: quyền cấp Sự kiện → Owner và Thành viên Sự kiện `active` của đúng Sự kiện
   * đó có quyền này; quyền cấp BTC → chỉ Owner.
   */
  permission: Permission;
  channels: readonly NotificationChannel[];
  /**
   * Khóa chống gửi lặp: mỗi bộ giá trị gửi tối đa một email, và banner đã đóng chỉ hiện lại khi bộ giá trị đổi. Phần tử
   * là tên trường của payload job / cột DB tạo nên khóa.
   */
  dedupeKey: readonly string[];
  /** Queue gửi email (kênh `email`). */
  emailQueue?: JobQueue;
  /** Mã `status-banner` (kênh `banner`). */
  noticeCode?: StatusNoticeCode;
}

export const NOTIFICATION_CATALOG = {
  token_below_threshold: {
    trigger:
      'Token khả dụng của BTC xuống dưới ngưỡng cảnh báo Owner đặt, ở lần đánh giá sau một lần đọc Token thành công ' +
      '(Owner xem trang Token, hoặc job dò mỗi giờ); về lại trên ngưỡng rồi xuống lần nữa là một lần vượt mới.',
    permission: Permission.TOKEN_VIEW,
    channels: [NotificationChannel.EMAIL, NotificationChannel.BANNER],
    // (organization, lần vượt ngưỡng) = (`organizationId`, `token_below_threshold_since`).
    dedupeKey: ['organizationId', 'token_below_threshold_since'],
    emailQueue: JobQueue.TOKEN_ALERT_EMAIL,
    noticeCode: StatusNoticeCode.TOKEN_BELOW_THRESHOLD,
  },
  sheets_auth_revoked: {
    trigger:
      'Kết nối Google Sheets của một Sự kiện chuyển "Mất quyền" (`auth_revoked`): Google trả `invalid_grant`/401/403 ' +
      'khi đẩy lần đầu hay flush, hoặc người cấp không còn là Owner (chuyển quyền Owner, job một lần của Story 11.1); kết nối ' +
      'lại rồi mất quyền lần nữa là một lần mới.',
    // Chỉ Owner (Story 11.1): kết nối Sheets do Owner cấp và quản lý (`sheets.manage`).
    permission: Permission.SHEETS_MANAGE,
    channels: [NotificationChannel.EMAIL, NotificationChannel.BANNER],
    // (kết nối, lần mất quyền) = (`connectionId`, `auth_revoked_at`).
    dedupeKey: ['connectionId', 'auth_revoked_at'],
    emailQueue: JobQueue.INTEGRATION_SHEETS_AUTH_REVOKED_EMAIL,
    noticeCode: StatusNoticeCode.SHEETS_AUTH_REVOKED,
  },
} as const satisfies Record<NotificationKind, NotificationSpec>;

/**
 * Quyền cấp Sự kiện của một loại thông báo: người nhận ngoài Owner là Thành viên Sự kiện `active` có quyền này ở đúng Sự
 * kiện của thông báo. `null`: thông báo cấp BTC, chỉ Owner nhận.
 */
export function notificationEventPermission(kind: NotificationKind): EventPermission | null {
  const { permission }: NotificationSpec = NOTIFICATION_CATALOG[kind];
  return isEventPermission(permission) ? permission : null;
}
