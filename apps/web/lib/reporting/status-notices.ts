import {
  eventSheetsReconnectPath,
  organizationSectionPath,
  SHEETS_KEPT_CHANGES_NOTE,
  type OrganizationSection,
  type StatusNotice,
  type StatusNoticeCode,
} from '@tickee/contracts';
import { z } from 'zod';

import { eventViewFor, type OrganizationAccess, type Viewer } from '@/lib/organizer/viewer';

/*
 * Nội dung `status-banner` theo mã thông báo trạng thái (AD-34). Web chỉ ánh xạ `code` → nội dung (có thể khác theo
 * người xem: Owner hay Thành viên Sự kiện); mức độ, đóng được hay không và thứ tự do api trả. Khác `lib/notices.ts` (toast một lần qua `?notice=`).
 */

/** Hành động dạng link tới một mục của BTC (vd. "Liên kết ngay" → Tài khoản nhận tiền). */
export type SectionNoticeAction = { label: string; section: OrganizationSection };

/**
 * Hành động dạng liên kết ngoài (tab mới, `noopener noreferrer`): URL lấy từ `notice.data[urlKey]` do api trả (vd. portal
 * Tingee của môi trường đang dùng); thiếu hoặc không phải URL http(s) thì banner không có hành động.
 */
export type ExternalNoticeAction = { label: string; urlKey: 'tingeePortalUrl' };

/**
 * Hành động dạng link tới tab Cài đặt của một Sự kiện kèm cờ tự bắt đầu "Kết nối lại" Google Sheets (Story 6.6, E6-4):
 * id Sự kiện lấy từ `notice.data[sheetsReconnect]` do api trả; thiếu hoặc không phải UUID thì banner không có hành động.
 */
export type SheetsReconnectNoticeAction = { label: string; sheetsReconnect: 'eventId' };

/** Tối đa một hành động mỗi banner. */
export type StatusNoticeAction = SectionNoticeAction | ExternalNoticeAction | SheetsReconnectNoticeAction;

export type StatusNoticeContent = { title: string; description?: string; action?: StatusNoticeAction };

/** Nội dung riêng cho từng người xem (vd. Owner có nút, Thành viên Sự kiện chỉ được nhắc nhờ Owner). */
export type StatusNoticeContentByRole = Readonly<Record<Viewer, StatusNoticeContent>>;

/** Nội dung tính từ `notice.data` (vd. tên Sự kiện trong mô tả, Story 6.6), có thể khác theo người xem. */
export type StatusNoticeContentOf = (data: StatusNotice['data'], viewer: Viewer) => StatusNoticeContent;

const NOT_LINKED_TITLE = 'Chưa liên kết tài khoản nhận tiền';
/** Hậu quả chung của năm mã dịch vụ thanh toán bị ngắt (Story 4.2). */
const PAID_EVENTS_PAUSED = 'Mọi Sự kiện có phí đang Tạm ngừng bán.';
const PAYOUT_ACCOUNT: OrganizationSection = 'payout-account';

/**
 * Năm mã dịch vụ thanh toán bị ngắt (Story 4.2-b, câu Mason chốt 13/11/2026; mã VA chốt 14/11/2026, Story 4.2-d): tiêu
 * đề giữ của 4.2-a, mô tả nêu hậu quả hoặc nguyên nhân. Owner có một hành động ("Mua thêm Token" mở portal Tingee ở tab
 * mới; còn lại tới trang Tài khoản nhận tiền, nơi có khối "Dịch vụ thanh toán"); `member` chỉ được nhắc nhờ Owner.
 */
const PAYMENT_SERVICE_CONTENT = {
  PAYMENT_SERVICE_SUSPENDED_TOKEN: {
    owner: {
      title: 'Mọi Sự kiện có phí đang Tạm ngừng bán',
      description: 'Tingee báo đã hết Token (gói dịch vụ hết hạn).',
      action: { label: 'Mua thêm Token', urlKey: 'tingeePortalUrl' },
    },
    member: {
      title: 'Mọi Sự kiện có phí đang Tạm ngừng bán',
      description: 'Tingee báo đã hết Token. Nhờ Owner mua thêm Token.',
    },
  },
  PAYMENT_SERVICE_SUSPENDED_TINGEE_DISABLED: {
    owner: {
      title: 'Tingee đang tạm ngừng dịch vụ thanh toán của BTC',
      description: PAID_EVENTS_PAUSED,
      action: { label: 'Xem chi tiết', section: PAYOUT_ACCOUNT },
    },
    member: {
      title: 'Tingee đang tạm ngừng dịch vụ thanh toán của BTC',
      description: `${PAID_EVENTS_PAUSED} Nhờ Owner liên hệ Tingee.`,
    },
  },
  PAYMENT_SERVICE_SUSPENDED_CREDENTIAL_INVALID: {
    owner: {
      title: 'Key Tingee không còn dùng được',
      description: PAID_EVENTS_PAUSED,
      action: { label: 'Nhập lại key', section: PAYOUT_ACCOUNT },
    },
    member: {
      title: 'Key Tingee không còn dùng được',
      description: `${PAID_EVENTS_PAUSED} Nhờ Owner cập nhật key Tingee.`,
    },
  },
  PAYMENT_SERVICE_SUSPENDED_GATEWAY_PERMISSION_MISSING: {
    owner: {
      title: 'Key Tingee chưa được cấp quyền Cổng thanh toán',
      description: PAID_EVENTS_PAUSED,
      action: { label: 'Xem cách xử lý', section: PAYOUT_ACCOUNT },
    },
    member: {
      title: 'Key Tingee chưa được cấp quyền Cổng thanh toán',
      description: `${PAID_EVENTS_PAUSED} Nhờ Owner cấp quyền Cổng thanh toán cho key Tingee.`,
    },
  },
  PAYMENT_SERVICE_SUSPENDED_PAYOUT_ACCOUNT_NOT_ALLOWED: {
    owner: {
      title: 'Tài khoản nhận tiền chưa dùng được với Cổng thanh toán',
      description: PAID_EVENTS_PAUSED,
      action: { label: 'Xem cách xử lý', section: PAYOUT_ACCOUNT },
    },
    member: {
      title: 'Tài khoản nhận tiền chưa dùng được với Cổng thanh toán',
      description: `${PAID_EVENTS_PAUSED} Nhờ Owner cho phép tài khoản trên Cổng thanh toán Tingee hoặc chọn tài khoản nhận tiền khác.`,
    },
  },
} satisfies Partial<Record<StatusNoticeCode, StatusNoticeContentByRole>>;

/** Tiêu đề banner mất quyền Google Sheets (Story 6.6). */
export const SHEETS_AUTH_REVOKED_TITLE = 'Mất quyền ghi Google Sheets';

/**
 * Story 6.6: mỗi kết nối `auth_revoked` một banner (warning, đóng được; Owner và thành viên có quyền Sửa Sự kiện ở Sự
 * kiện đó, api lọc; nút chỉ hiện khi người xem có khối `sheets` của Sự kiện, `statusNoticeLinkFor`), mô tả nêu tên Sự kiện
 * (`data.eventName`) kèm câu giữ dòng bẩn, "Kết nối lại" tới tab Cài đặt của `data.eventId` kèm cờ tự bắt đầu OAuth
 * (E6-4: một lần bấm là sang trang ủy quyền Google).
 */
function sheetsAuthRevokedContent(data: StatusNotice['data']): StatusNoticeContent {
  const name = typeof data.eventName === 'string' ? data.eventName.trim() : '';
  return {
    title: SHEETS_AUTH_REVOKED_TITLE,
    description: name
      ? `Google Sheet của Sự kiện “${name}” đang dừng đồng bộ. ${SHEETS_KEPT_CHANGES_NOTE}`
      : `Google Sheet của một Sự kiện đang dừng đồng bộ. ${SHEETS_KEPT_CHANGES_NOTE}`,
    action: { label: 'Kết nối lại', sheetsReconnect: 'eventId' },
  };
}

/** Tiêu đề banner BTC bị khóa (Story 7.4, câu của UX). */
export const ORGANIZATION_LOCKED_TITLE = 'BTC đang bị khóa — mọi Sự kiện ngừng nhận Đơn.';
/** Tiêu đề banner Sự kiện bị khóa (Story 7.4, câu của UX). */
export const EVENT_LOCKED_TITLE = 'Sự kiện bị khóa — ngừng nhận Đơn.';
/** Chữ "Liên hệ Tingee" của banner khóa: chưa có kênh liên hệ nên không phải link (PRD Câu hỏi mở #7). */
export const CONTACT_TINGEE = 'Liên hệ Tingee.';
/** Câu của banner BTC bị khóa cho Thành viên Sự kiện (Story 10.5): việc liên hệ Tingee là của Owner. */
export const ASK_OWNER_CONTACT_TINGEE = 'Nhờ Owner liên hệ Tingee.';

/** Chuỗi `data[key]` đã bỏ khoảng trắng hai đầu; thiếu hay không phải chuỗi → `''`. */
const textOf = (data: StatusNotice['data'], key: string): string => {
  const value = data[key];
  return typeof value === 'string' ? value.trim() : '';
};

/** "Lý do: <lý do>." (không lặp dấu chấm khi lý do đã kết thúc bằng dấu câu); không có lý do → `''`. */
const reasonSentence = (reason: string): string => (reason ? `Lý do: ${reason}${/[.!?…]$/.test(reason) ? '' : '.'}` : '');

/**
 * Story 7.4: BTC bị Quản trị Tingee khóa (danger, không đóng được; mọi người xem): tiêu đề của UX, mô tả nêu lý do khóa
 * (`data.reason`, chỉ người của BTC thấy) và "Liên hệ Tingee" (không link). Thành viên Sự kiện (Story 10.5) thấy "Nhờ
 * Owner liên hệ Tingee." thay cho câu đó.
 */
function organizationLockedContent(data: StatusNotice['data'], viewer: Viewer): StatusNoticeContent {
  const reason = reasonSentence(textOf(data, 'reason'));
  const contact = viewer === 'owner' ? CONTACT_TINGEE : ASK_OWNER_CONTACT_TINGEE;
  return { title: ORGANIZATION_LOCKED_TITLE, description: [reason, contact].filter(Boolean).join(' ') };
}

/**
 * Story 7.4: một Sự kiện bị Quản trị Tingee khóa (mỗi Sự kiện một banner): tiêu đề của UX, mô tả nêu tên Sự kiện
 * (`data.eventName`), lý do khóa (`data.reason`) và "Liên hệ Tingee" (không link).
 */
function eventLockedContent(data: StatusNotice['data']): StatusNoticeContent {
  const name = textOf(data, 'eventName');
  const reason = reasonSentence(textOf(data, 'reason'));
  return {
    title: EVENT_LOCKED_TITLE,
    description: [name ? `Sự kiện “${name}”.` : '', reason, CONTACT_TINGEE].filter(Boolean).join(' '),
  };
}

/** Mỗi mã trong `StatusNoticeCode` bắt buộc có nội dung (thiếu thì lỗi typecheck). */
export const STATUS_NOTICE_CONTENT: Readonly<
  Record<StatusNoticeCode, StatusNoticeContent | StatusNoticeContentByRole | StatusNoticeContentOf>
> = {
  ORGANIZATION_LOCKED: organizationLockedContent,
  EVENT_LOCKED: eventLockedContent,
  ...PAYMENT_SERVICE_CONTENT,
  PAYOUT_ACCOUNT_NOT_LINKED: {
    owner: {
      title: NOT_LINKED_TITLE,
      description: 'Liên kết tài khoản nhận tiền để bán Vé có phí.',
      action: { label: 'Liên kết ngay', section: PAYOUT_ACCOUNT },
    },
    member: { title: NOT_LINKED_TITLE, description: 'Nhờ Owner liên kết tài khoản nhận tiền.' },
  },
  // Story 4.5-b: chỉ Owner thấy (api lọc theo danh mục thông báo); warning, đóng được.
  token_below_threshold: {
    title: 'Token khả dụng dưới ngưỡng cảnh báo.',
    description: 'Mua thêm Token trước khi Sự kiện có phí bị Tạm ngừng bán.',
    action: { label: 'Mua thêm Token', urlKey: 'tingeePortalUrl' },
  },
  SHEETS_AUTH_REVOKED: sheetsAuthRevokedContent,
};

/** Nội dung của một mã cho người xem (Owner hay Thành viên Sự kiện); mã có nội dung theo dữ liệu đọc `data` (`notice.data` do api trả). */
export function statusNoticeContent(
  code: StatusNoticeCode,
  viewer: Viewer,
  data: StatusNotice['data'] = {},
): StatusNoticeContent {
  const content = STATUS_NOTICE_CONTENT[code];
  if (typeof content === 'function') return content(data, viewer);
  return 'title' in content ? content : content[viewer];
}

/** Hành động đã có đích: `external` → mở tab mới (`noopener noreferrer`), không thì điều hướng trong app. */
export type StatusNoticeLink = { label: string; href: string; external: boolean };

/** URL tuyệt đối http(s), không thì `null` (không bao giờ đặt `javascript:`… vào `href`). */
function httpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? value : null;
  } catch {
    return null;
  }
}

const uuid = z.uuid();

/** `data.eventId` khi là UUID (không bao giờ đặt chuỗi tùy ý vào đường dẫn), không thì `null`. */
function eventIdOf(data: StatusNotice['data'] | undefined): string | null {
  const value = data?.eventId;
  return typeof value === 'string' && uuid.safeParse(value).success ? value : null;
}

/**
 * Đích của hành động: mục của BTC `orgId`, tab Cài đặt của Sự kiện `data.eventId` kèm cờ "Kết nối lại" (Story 6.6, E6-4),
 * hoặc URL ngoài đọc từ `notice.data`. Id Sự kiện hay URL ngoài thiếu hoặc sai dạng → `null` (banner hiện không có hành
 * động thay vì một nút hỏng).
 */
export function statusNoticeLink(
  action: StatusNoticeAction,
  notice: Pick<StatusNotice, 'data'>,
  orgId: string,
): StatusNoticeLink | null {
  if ('section' in action) {
    return { label: action.label, href: organizationSectionPath(orgId, action.section), external: false };
  }
  if ('sheetsReconnect' in action) {
    const eventId = eventIdOf(notice.data);
    return eventId ? { label: action.label, href: eventSheetsReconnectPath(orgId, eventId), external: false } : null;
  }
  const href = httpUrl(notice.data[action.urlKey]);
  return href ? { label: action.label, href, external: true } : null;
}

/**
 * Đích của hành động cho người xem `access` (Story 10.5): như `statusNoticeLink`, nhưng "Kết nối lại" Google Sheets chỉ
 * có khi người xem có khối `sheets` của đúng Sự kiện đó (`eventViewOf` của contracts: Owner, hoặc thành viên có quyền Sửa
 * Sự kiện ở Sự kiện ấy). Không có khối → `null` (banner hiện không nút thay vì một nút dẫn tới màn thiếu quyền).
 */
export function statusNoticeLinkFor(
  action: StatusNoticeAction,
  notice: Pick<StatusNotice, 'data'>,
  access: OrganizationAccess,
): StatusNoticeLink | null {
  if ('sheetsReconnect' in action) {
    const eventId = eventIdOf(notice.data);
    if (!eventId || eventViewFor(access, eventId)?.blocks.sheets !== true) return null;
  }
  return statusNoticeLink(action, notice, access.id);
}

const DISMISSED_PREFIX = 'tickee:thong-bao-da-dong:';

type DismissibleNotice = Pick<StatusNotice, 'code' | 'version'> & { data?: StatusNotice['data'] };

/**
 * Khóa `sessionStorage` của một banner đã đóng: theo BTC `orgId` + `code` + `version`, nên trạng thái đổi thì banner hiện
 * lại, và đóng banner của BTC này không ẩn banner cùng mã, cùng `version` của BTC khác (Story 4.5-b). Thông báo theo Sự
 * kiện (`data.eventId`, Story 6.6) thêm id Sự kiện vào khóa: hai kết nối mất quyền trong cùng một transaction (xóa người
 * cấp) có cùng `version` nhưng mỗi banner vẫn đóng riêng (khóa cũng là `key` React của banner).
 */
export function statusNoticeDismissKey(orgId: string, notice: DismissibleNotice): string {
  const eventId = eventIdOf(notice.data);
  return eventId
    ? `${DISMISSED_PREFIX}${orgId}:${notice.code}:${eventId}:${notice.version}`
    : `${DISMISSED_PREFIX}${orgId}:${notice.code}:${notice.version}`;
}

/** Đã đóng trong phiên trình duyệt này chưa; storage bị chặn thì coi như chưa (banner vẫn hiện). */
export function isStatusNoticeDismissed(orgId: string, notice: DismissibleNotice): boolean {
  try {
    return window.sessionStorage.getItem(statusNoticeDismissKey(orgId, notice)) === '1';
  } catch {
    return false;
  }
}

export function saveStatusNoticeDismissed(orgId: string, notice: DismissibleNotice): void {
  try {
    window.sessionStorage.setItem(statusNoticeDismissKey(orgId, notice), '1');
  } catch {
    // Không lưu được: banner chỉ ẩn tới khi tải lại trang.
  }
}
