import { describe, expect, it } from 'vitest';

import {
  bankOptions,
  filterPayoutAccounts,
  isFiltering,
  NO_FILTER,
  normalizeSearch,
  statusCounts,
} from '@/lib/organizer/payout-account-filter';

const account = (over: Partial<Parameters<typeof filterPayoutAccounts>[0][number]> & { id: string }) => ({
  bankBin: '970422',
  bankName: 'MBB',
  accountLast4: '3857',
  accountName: 'BUI NGOC CUONG',
  vaAccountNumber: 'VQR0001',
  isDefault: false,
  blocked: false,
  ...over,
});

const A = account({ id: 'a', isDefault: true, vaAccountNumber: 'VQR00099933980475' });
const B = account({ id: 'b', vaAccountNumber: 'VQR00099954088905' });
const C = account({ id: 'c', bankBin: '970416', bankName: 'ACB', accountLast4: '6583', accountName: 'CONG TY TNHH NAM NAM TEST', vaAccountNumber: '5474801884TEST' });
const D = account({ id: 'd', bankBin: '970415', bankName: 'VietinBank', accountLast4: '1111', accountName: 'TRẦN THỊ ĐÀO', blocked: true });
const ALL = [A, B, C, D];
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe('normalizeSearch', () => {
  it('bỏ dấu, chữ đ, chữ hoa và khoảng trắng thừa', () => {
    expect(normalizeSearch('  Trần   Thị ĐÀO ')).toBe('tran thi dao');
  });
});

describe('filterPayoutAccounts', () => {
  it('không lọc → nguyên danh sách, giữ thứ tự', () => {
    expect(ids(filterPayoutAccounts(ALL, NO_FILTER))).toEqual(['a', 'b', 'c', 'd']);
    expect(isFiltering(NO_FILTER)).toBe(false);
    expect(isFiltering({ ...NO_FILTER, query: '   ' })).toBe(false);
  });

  it('ô tìm khớp tên ngân hàng hiển thị, mã ngắn, 4 số cuối, chủ tài khoản không dấu, mã VA; nhiều từ đều phải có', () => {
    const find = (query: string) => ids(filterPayoutAccounts(ALL, { ...NO_FILTER, query }));
    expect(find('mb bank')).toEqual(['a', 'b']);
    expect(find('mbb')).toEqual(['a', 'b']);
    expect(find('6583')).toEqual(['c']);
    expect(find('tran thi dao')).toEqual(['d']);
    expect(find('vqr00099954')).toEqual(['b']);
    expect(find('mb 8905')).toEqual(['b']);
    expect(find('acb cuong')).toEqual([]);
  });

  it('ngân hàng theo tên hiển thị; trạng thái mặc định / khác / không nhận được tiền; các điều kiện cùng áp dụng', () => {
    expect(ids(filterPayoutAccounts(ALL, { ...NO_FILTER, bank: 'MB Bank' }))).toEqual(['a', 'b']);
    expect(ids(filterPayoutAccounts(ALL, { ...NO_FILTER, status: 'default' }))).toEqual(['a']);
    expect(ids(filterPayoutAccounts(ALL, { ...NO_FILTER, status: 'other' }))).toEqual(['b', 'c', 'd']);
    expect(ids(filterPayoutAccounts(ALL, { ...NO_FILTER, status: 'blocked' }))).toEqual(['d']);
    expect(ids(filterPayoutAccounts(ALL, { query: 'cuong', bank: 'MB Bank', status: 'other' }))).toEqual(['b']);
    expect(isFiltering({ ...NO_FILTER, bank: 'ACB' })).toBe(true);
  });
});

describe('số đếm của chip', () => {
  it('ngân hàng theo thứ tự chữ cái, đếm theo ô tìm (ngân hàng không khớp vẫn hiện với số 0)', () => {
    expect(bankOptions(ALL, '')).toEqual([
      { bank: 'ACB', count: 1 },
      { bank: 'MB Bank', count: 2 },
      { bank: 'VietinBank', count: 1 },
    ]);
    expect(bankOptions(ALL, 'cuong')).toEqual([
      { bank: 'ACB', count: 0 },
      { bank: 'MB Bank', count: 2 },
      { bank: 'VietinBank', count: 0 },
    ]);
  });

  it('trạng thái đếm theo ô tìm', () => {
    expect(statusCounts(ALL, '')).toEqual({ all: 4, default: 1, other: 3, blocked: 1 });
    expect(statusCounts(ALL, 'mb')).toEqual({ all: 2, default: 1, other: 1, blocked: 0 });
  });
});
