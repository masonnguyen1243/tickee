import { EVENT_TIME_ZONE } from '@tickee/contracts';

const DAY_MS = 24 * 60 * 60 * 1000;

const dayKey = new Intl.DateTimeFormat('en-CA', {
  timeZone: EVENT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Số ngày lịch (giờ Việt Nam) từ `from` tới `to`: cùng ngày → 0, hôm sau → 1, hôm trước → -1. */
export function calendarDaysBetween(from: Date, to: Date): number {
  const utc = (date: Date) => {
    const [year, month, day] = dayKey.format(date).split('-').map(Number);
    return Date.UTC(year!, month! - 1, day!);
  };
  return Math.round((utc(to) - utc(from)) / DAY_MS);
}

/**
 * Nhãn đếm ngược trên thẻ Sự kiện (danh sách Sự kiện của BTC, 14/12/2026), tính theo ngày lịch giờ Việt Nam: đã bắt
 * đầu mà chưa qua mốc kết thúc → "Đang diễn ra"; cùng ngày → "Hôm nay"; hôm sau → "Ngày mai"; xa hơn → "Còn N ngày".
 * Đã kết thúc → `null`.
 */
export function eventCountdown(
  event: { startsAt: string; effectiveEndAt: string },
  now: number = Date.now(),
): string | null {
  const start = new Date(event.startsAt).getTime();
  if (new Date(event.effectiveEndAt).getTime() <= now) return null;
  if (start <= now) return 'Đang diễn ra';
  const days = calendarDaysBetween(new Date(now), new Date(start));
  if (days <= 0) return 'Hôm nay';
  if (days === 1) return 'Ngày mai';
  return `Còn ${days} ngày`;
}
