import { describe, expect, it } from 'vitest';

import { comboboxFilter, normalizeSearch } from '@/lib/combobox-filter';

describe('comboboxFilter (ô chọn tài khoản, Story 11.3)', () => {
  it('không phân biệt dấu tiếng Việt, đ và chữ hoa; tìm trên tên hiển thị và tên đăng nhập', () => {
    expect(comboboxFilter('clbcovua.lan', 'lan', ['Lân Trần'])).toBe(1);
    expect(comboboxFilter('clbcovua.x', 'lan', ['Lân Trần'])).toBe(1);
    expect(comboboxFilter('clbcovua.duc', 'ĐỨC', ['Đức Phạm'])).toBe(1);
    expect(comboboxFilter('clbcovua.duc', 'duc pham', ['Đức Phạm'])).toBe(1);
    expect(comboboxFilter('clbcovua.an', 'COVUA.A', ['An Nguyễn'])).toBe(1);
    expect(comboboxFilter('clbcovua.an', 'lân', ['An Nguyễn'])).toBe(0);
    expect(comboboxFilter('clbcovua.an', '  ', ['An Nguyễn'])).toBe(1);
  });
});

describe('normalizeSearch', () => {
  it('bỏ dấu, chữ đ, chữ hoa và khoảng trắng thừa', () => {
    expect(normalizeSearch('  Trần   Thị ĐÀO ')).toBe('tran thi dao');
  });
});
