import { cn } from '@/lib/utils';

/**
 * Tên Sự kiện trộn đậm–mảnh (DESIGN.md › Typography): phần sau " — " đầu tiên ở nét `display-light`, giữ cỡ của token đi
 * cùng. Mặc định phần mảnh xuống dòng (tiêu đề `event-hero`, cuống `ticket-card`); `inline` giữ phần mảnh cùng dòng
 * (`h1` của `page-heading`, Story 12.8, như mock `key-event-wizard`). `textContent` vẫn là tên gốc ("trước — sau"), nên
 * tên truy cập của tiêu đề không đổi. Không có " — " thì trả nguyên chuỗi (một nét).
 */
export function SplitTitle({ text, inline = false }: { text: string; inline?: boolean }) {
  const at = text.indexOf(' — ');
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}{' '}
      <span className={cn('text-display-light', !inline && 'block')}>— {text.slice(at + 3)}</span>
    </>
  );
}
