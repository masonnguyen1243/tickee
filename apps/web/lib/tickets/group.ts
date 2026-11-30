import { formatVnDate, formatVnTime, isSameVnDay, type MyTicketsView } from '@tickee/contracts';

/*
 * "Vé của tôi" theo Sự kiện (spec Vé của tôi: thẻ theo Sự kiện, ô lịch là ngày mua, 30/11/2026): gom Vé thành thẻ Sự
 * kiện, mỗi Đơn một khối bên trong; dòng giờ gọn, chip "Đang diễn ra" theo đồng hồ máy chủ, ô lịch (ngày mua) theo giờ
 * Việt Nam và tab mặc định theo dữ liệu. Hàm thuần, kiểm bằng Vitest môi trường node; màn hình kiểm bằng Playwright
 * (`e2e/my-tickets.spec.ts`).
 */

/** Vé của một Đơn trong thẻ Sự kiện (ít nhất một Vé): Vé xếp theo "Vé k/N". */
export type OrderGroup<T> = { orderCode: string; tickets: [T, ...T[]] };

/** Một thẻ Sự kiện: các Đơn của Sự kiện (ít nhất một), theo thứ tự xuất hiện trong danh sách API. */
export type EventGroup<T> = { eventId: string; orders: [OrderGroup<T>, ...OrderGroup<T>[]] };

/**
 * Gom Vé hai cấp: theo Sự kiện (`eventId`), rồi theo Đơn (`orderCode`). Thẻ theo thứ tự Vé đầu tiên của Sự kiện xuất hiện
 * trong danh sách API, khối Đơn trong thẻ theo thứ tự Vé đầu tiên của Đơn (máy chủ đã xếp giờ Sự kiện → giờ mua → mã Đơn
 * → "Vé k/N"), Vé trong khối theo `seq` tăng dần. Không đổi mảng đầu vào.
 */
export function groupByEvent<T extends { eventId: string; orderCode: string; seq: number }>(
  tickets: readonly T[],
): EventGroup<T>[] {
  const events = new Map<string, Map<string, [T, ...T[]]>>();
  for (const ticket of tickets) {
    let orders = events.get(ticket.eventId);
    if (!orders) {
      orders = new Map();
      events.set(ticket.eventId, orders);
    }
    const order = orders.get(ticket.orderCode);
    if (order) order.push(ticket);
    else orders.set(ticket.orderCode, [ticket]);
  }
  return [...events].map(([eventId, orders]) => {
    const groups = [...orders].map(
      ([orderCode, group]): OrderGroup<T> => ({ orderCode, tickets: group.sort((a, b) => a.seq - b.seq) }),
    );
    // Mỗi Sự kiện trong Map có ít nhất một Đơn (tạo cùng Vé đầu tiên).
    return { eventId, orders: groups as [OrderGroup<T>, ...OrderGroup<T>[]] };
  });
}

/**
 * Dòng giờ gọn của Sự kiện theo giờ Việt Nam, một dòng, không có thứ:
 * - cùng ngày: "07:00 – 11:30 15/11/2099";
 * - khác ngày, cùng năm: "09:48 25/11 → 09:48 02/12/2026" (năm ghi một lần, ở đầu cuối);
 * - khác năm: "20:00 31/12/2026 → 02:00 01/01/2027".
 * Ngày và năm so theo giờ Việt Nam (23:00 → 01:00 hôm sau là hai ngày khác nhau).
 */
export function formatEventSpan(startsAt: string, endsAt: string): string {
  const [startTime, endTime] = [formatVnTime(startsAt), formatVnTime(endsAt)];
  const [startDate, endDate] = [formatVnDate(startsAt), formatVnDate(endsAt)];
  if (isSameVnDay(startsAt, endsAt)) return `${startTime} – ${endTime} ${startDate}`;
  // `dd/MM/yyyy`: năm là 4 ký tự cuối, "dd/MM" là 5 ký tự đầu.
  const sameYear = startDate.slice(-4) === endDate.slice(-4);
  return `${startTime} ${sameYear ? startDate.slice(0, 5) : startDate} → ${endTime} ${endDate}`;
}

/**
 * Sự kiện đang diễn ra lúc `serverNow` (`MyTicketsView.serverNow`, đồng hồ máy chủ, không theo đồng hồ máy): từ đúng giờ
 * bắt đầu (tính là đang diễn ra) tới trước giờ kết thúc (đúng giờ kết thúc là đã hết).
 */
export function isEventLive(startsAt: string, endsAt: string, serverNow: string): boolean {
  const now = Date.parse(serverNow);
  return Date.parse(startsAt) <= now && now < Date.parse(endsAt);
}

/** Ô lịch của khối Đơn (ngày mua): ngày "30", tháng "Th 11", năm "2026". */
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
