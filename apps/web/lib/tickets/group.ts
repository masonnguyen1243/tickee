import { formatVnDate, type MyTicketsView } from '@tickee/contracts';

/*
 * "Vé của tôi" theo Đơn (spec Vé của tôi: ngày mua và giao diện, 30/11/2026): gom Vé thành thẻ Đơn, chip "Đang diễn ra"
 * theo đồng hồ máy chủ, ô lịch theo giờ Việt Nam và tab mặc định theo dữ liệu. Hàm thuần, kiểm bằng Vitest môi trường
 * node; màn hình kiểm bằng Playwright (`e2e/my-tickets.spec.ts`).
 */

/** Vé của một Đơn trong một thẻ (ít nhất một Vé): Vé xếp theo "Vé k/N". */
export type OrderGroup<T> = { orderCode: string; tickets: [T, ...T[]] };

/**
 * Gom Vé theo mã Đơn: thẻ theo thứ tự Vé đầu tiên của Đơn xuất hiện trong danh sách API (giữ thứ tự giờ Sự kiện của máy
 * chủ), Vé trong thẻ theo `seq` tăng dần.
 */
export function groupByOrder<T extends { orderCode: string; seq: number }>(tickets: readonly T[]): OrderGroup<T>[] {
  const groups = new Map<string, [T, ...T[]]>();
  for (const ticket of tickets) {
    const group = groups.get(ticket.orderCode);
    if (group) group.push(ticket);
    else groups.set(ticket.orderCode, [ticket]);
  }
  return [...groups].map(([orderCode, group]) => ({ orderCode, tickets: group.sort((a, b) => a.seq - b.seq) }));
}

/**
 * Sự kiện đang diễn ra lúc `serverNow` (`MyTicketsView.serverNow`, đồng hồ máy chủ, không theo đồng hồ máy): từ đúng giờ
 * bắt đầu (tính là đang diễn ra) tới trước giờ kết thúc (đúng giờ kết thúc là đã hết).
 */
export function isEventLive(startsAt: string, endsAt: string, serverNow: string): boolean {
  const now = Date.parse(serverNow);
  return Date.parse(startsAt) <= now && now < Date.parse(endsAt);
}

/** Ô lịch của thẻ Đơn: ngày "25", tháng "Th 11", năm "2026". */
export type DateTile = { day: string; month: string; year: string };

/** Ô lịch của một mốc theo giờ Việt Nam (tách từ `formatVnDate`, không dùng `Intl`): 17:30Z ngày 30/11 là ngày 01/12. */
export function dateTileOf(iso: string): DateTile {
  const [day = '', month = '', year = ''] = formatVnDate(iso).split('/');
  return { day, month: `Th ${Number(month)}`, year };
}

/** Hai tab của "Vé của tôi"; khóa là giá trị `?tab=`. */
export const MY_TICKETS_TABS = [
  { key: 'upcoming', label: 'Sắp diễn ra' },
  { key: 'ended', label: 'Đã kết thúc' },
] as const;
export type MyTicketsTab = (typeof MY_TICKETS_TABS)[number]['key'];

export const isMyTicketsTab = (value: unknown): value is MyTicketsTab => MY_TICKETS_TABS.some((t) => t.key === value);

/**
 * Tab mở khi URL không chọn tab (hoặc chọn tab lạ): chỉ có lịch sử (không Vé còn hiệu lực, không Đơn đang chờ) → "Đã kết
 * thúc"; còn lại "Sắp diễn ra".
 */
export function defaultTabOf(view: Pick<MyTicketsView, 'active' | 'pending' | 'history'>): MyTicketsTab {
  return view.active.length === 0 && view.pending.length === 0 && view.history.length > 0 ? 'ended' : 'upcoming';
}
