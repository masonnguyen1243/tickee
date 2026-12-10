import { normalizeSearch } from '@/lib/organizer/payout-account-filter';

/*
 * Bộ lọc của `Combobox` (Story 11.3): tìm không phân biệt dấu tiếng Việt và chữ hoa ("lan" khớp "Lân", "duc" khớp "Đức")
 * trên giá trị và các từ tìm thêm (tên hiển thị, tên đăng nhập). Trả điểm theo quy ước `filter` của cmdk: `1` khớp, `0` ẩn.
 */
export function comboboxFilter(value: string, search: string, keywords: readonly string[] = []): number {
  const needle = normalizeSearch(search);
  if (!needle) return 1;
  return [value, ...keywords].some((text) => normalizeSearch(text).includes(needle)) ? 1 : 0;
}
