import { describe, expect, it } from 'vitest';

import {
  FIRST_PAGE,
  formatCount,
  pageCountOf,
  pageItems,
  pageRangeLabel,
  pagingFromParams,
  writePagingParams,
} from '@/lib/reporting/pagination';

/* Phân trang theo số trang của danh sách Đơn (01/12/2026): URL, số trang, dãy nút và nhãn "Hiển thị …". */

const params = (query: string) => new URLSearchParams(query);

describe('trang trên URL', () => {
  it('mặc định trang 1, 20 Đơn; đọc trang và moiTrang hợp lệ', () => {
    expect(FIRST_PAGE).toEqual({ page: 1, pageSize: 20 });
    expect(pagingFromParams(params(''))).toEqual(FIRST_PAGE);
    expect(pagingFromParams(params('trang=3&moiTrang=50'))).toEqual({ page: 3, pageSize: 50 });
    expect(pagingFromParams(params('trang=10000&moiTrang=10'))).toEqual({ page: 10_000, pageSize: 10 });
  });

  it('giá trị lạ → mặc định: trang 0, âm, thập phân, chữ, quá 10.000; cỡ trang không có trong 10/20/50', () => {
    for (const query of ['trang=0', 'trang=-1', 'trang=1.5', 'trang=abc', 'trang=', 'trang=10001', 'trang=2e1']) {
      expect(pagingFromParams(params(query)).page, query).toBe(1);
    }
    for (const query of ['moiTrang=15', 'moiTrang=100', 'moiTrang=abc', 'moiTrang=']) {
      expect(pagingFromParams(params(query)).pageSize, query).toBe(20);
    }
  });

  it('ghi trang, moiTrang khi khác mặc định', () => {
    const write = (page: number, pageSize: 10 | 20 | 50) => {
      const out = new URLSearchParams({ tab: 'don' });
      writePagingParams(out, { page, pageSize });
      return out.toString();
    };
    expect(write(1, 20)).toBe('tab=don');
    expect(write(2, 20)).toBe('tab=don&trang=2');
    expect(write(1, 50)).toBe('tab=don&moiTrang=50');
  });
});

describe('số trang và dãy nút', () => {
  it('số trang: ít nhất 1, làm tròn lên', () => {
    expect(pageCountOf(0, 20)).toBe(1);
    expect(pageCountOf(20, 20)).toBe(1);
    expect(pageCountOf(21, 20)).toBe(2);
    expect(pageCountOf(128, 20)).toBe(7);
  });

  it('≤ 7 trang: đủ cả; nhiều hơn: luôn 7 ô gồm trang đầu, trang cuối, trang đang xem ± 1 và "…"', () => {
    expect(pageItems(1, 1)).toEqual([1]);
    expect(pageItems(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(pageItems(1, 20)).toEqual([1, 2, 3, 4, 5, 'gap', 20]);
    expect(pageItems(4, 20)).toEqual([1, 2, 3, 4, 5, 'gap', 20]);
    expect(pageItems(5, 20)).toEqual([1, 'gap', 4, 5, 6, 'gap', 20]);
    expect(pageItems(16, 20)).toEqual([1, 'gap', 15, 16, 17, 'gap', 20]);
    expect(pageItems(17, 20)).toEqual([1, 'gap', 16, 17, 18, 19, 20]);
    expect(pageItems(20, 20)).toEqual([1, 'gap', 16, 17, 18, 19, 20]);
    for (let current = 1; current <= 20; current += 1) {
      const items = pageItems(current, 20);
      expect(items, String(current)).toHaveLength(7);
      expect(items, String(current)).toContain(current);
    }
  });
});

describe('nhãn', () => {
  it('"Hiển thị a–b trong N Đơn"; số kiểu Việt Nam; một Đơn; không Đơn', () => {
    expect(pageRangeLabel(1, 20, 9)).toBe('Hiển thị 1–9 trong 9 Đơn');
    expect(pageRangeLabel(2, 20, 128)).toBe('Hiển thị 21–40 trong 128 Đơn');
    expect(pageRangeLabel(7, 20, 128)).toBe('Hiển thị 121–128 trong 128 Đơn');
    expect(pageRangeLabel(3, 20, 41)).toBe('Hiển thị 41 trong 41 Đơn');
    expect(pageRangeLabel(1, 50, 1234)).toBe('Hiển thị 1–50 trong 1.234 Đơn');
    expect(pageRangeLabel(1, 20, 0)).toBe('0 Đơn');
    expect(formatCount(12_345)).toBe('12.345');
  });
});
