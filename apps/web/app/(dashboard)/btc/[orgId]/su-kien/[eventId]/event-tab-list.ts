import { EVENT_TAB_KEYS, type EventTabKey } from '@tickee/contracts';

/*
 * Tab cấp Sự kiện (UX: Tổng quan · Đơn · Hạng vé · Form mua · Check-in · Thành viên · Cài đặt), chọn bằng `?tab=`. Khóa,
 * thứ tự và quyền của từng tab khai báo ở contracts (`EVENT_TAB_KEYS`, `EVENT_TAB_PERMISSIONS`, Story 10.4); ở đây chỉ có
 * nhãn. Tab nào hiện với người xem do `eventViewOf` quyết (xem `event-tabs.tsx`).
 */
export const EVENT_TAB_LABELS: Readonly<Record<EventTabKey, string>> = {
  'tong-quan': 'Tổng quan',
  don: 'Đơn',
  'hang-ve': 'Hạng vé',
  'form-mua': 'Form mua',
  'check-in': 'Check-in',
  'thanh-vien': 'Thành viên',
  'cai-dat': 'Cài đặt',
};

export const EVENT_TABS: readonly { key: EventTabKey; label: string }[] = EVENT_TAB_KEYS.map((key) => ({
  key,
  label: EVENT_TAB_LABELS[key],
}));
export type EventTab = EventTabKey;
/** Tab mặc định của Owner (URL không có `?tab=`); với thành viên là tab đầu tiên có quyền. */
export const DEFAULT_EVENT_TAB: EventTab = 'tong-quan';

export const isEventTab = (value: unknown): value is EventTab => EVENT_TABS.some((t) => t.key === value);
