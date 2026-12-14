import { EVENT_TIME_ZONE } from '@tickee/contracts';

const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

const partsFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: EVENT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  weekday: 'short',
});

const WEEKDAY_INDEX: Readonly<Record<string, number>> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function vn(iso: string) {
  const parts = Object.fromEntries(partsFormat.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return {
    weekday: WEEKDAY_SHORT[WEEKDAY_INDEX[parts.weekday!]!]!,
    day: parts.day!,
    month: parts.month!,
    year: parts.year!,
    time: `${parts.hour}:${parts.minute}`,
  };
}

/**
 * Ngày giờ ngắn trên thẻ Sự kiện (danh sách Sự kiện của BTC, 14/12/2026), giờ Việt Nam, thứ viết tắt. Cùng ngày:
 * `{ start: "T2 14/12/2026 08:20 – 17:00", end: null }`. Khác ngày: `start` "T2 14/12 08:20" (thêm năm khi khác năm với
 * mốc kết thúc), `end` "T5 31/12/2026 08:20"; nơi hiện nối bằng "→" và chỉ xuống dòng giữa hai cụm.
 */
export function eventCardDate(startsAt: string, endsAt: string): { start: string; end: string | null } {
  const s = vn(startsAt);
  const e = vn(endsAt);
  if (s.year === e.year && s.month === e.month && s.day === e.day) {
    return { start: `${s.weekday} ${s.day}/${s.month}/${s.year} ${s.time} – ${e.time}`, end: null };
  }
  const startYear = s.year === e.year ? '' : `/${s.year}`;
  return {
    start: `${s.weekday} ${s.day}/${s.month}${startYear} ${s.time}`,
    end: `${e.weekday} ${e.day}/${e.month}/${e.year} ${e.time}`,
  };
}
