import { bankDisplayName } from './bank-names';

/*
 * Lọc danh sách tài khoản nhận tiền ngay trên trình duyệt (danh sách ngắn, đã tải đủ): ô tìm, ngân hàng, trạng thái.
 * Ba điều kiện cùng áp dụng. Số đếm của chip ngân hàng và chip trạng thái tính theo ô tìm, không theo chip đang chọn.
 */

export type PayoutAccountStatusFilter = 'default' | 'other' | 'blocked';

export interface PayoutAccountFilter {
  query: string;
  /** Tên hiển thị của ngân hàng (`bankDisplayName`); `null` = mọi ngân hàng. */
  bank: string | null;
  status: PayoutAccountStatusFilter | null;
}

export const NO_FILTER: PayoutAccountFilter = { query: '', bank: null, status: null };

type Filterable = {
  bankBin?: string;
  bankName: string;
  accountLast4: string;
  accountName: string;
  vaAccountNumber: string;
  isDefault: boolean;
  blocked: boolean;
};

/** Bỏ dấu tiếng Việt, khoảng trắng thừa và chữ hoa: "Bùi Ngọc" khớp "BUI NGOC". */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const matchesQuery = (account: Filterable, query: string): boolean => {
  const needle = normalizeSearch(query);
  if (!needle) return true;
  const haystack = [bankDisplayName(account), account.bankName, account.accountLast4, account.accountName, account.vaAccountNumber]
    .map(normalizeSearch)
    .join('\n');
  // Mỗi từ gõ vào phải có mặt (không cần liền nhau): "mb 3857" khớp "MB Bank •••• 3857".
  return needle.split(' ').every((word) => haystack.includes(word));
};

const matchesStatus = (account: Filterable, status: PayoutAccountStatusFilter | null): boolean => {
  if (status === 'default') return account.isDefault;
  if (status === 'other') return !account.isDefault;
  if (status === 'blocked') return account.blocked;
  return true;
};

export const isFiltering = (filter: PayoutAccountFilter): boolean =>
  normalizeSearch(filter.query) !== '' || filter.bank !== null || filter.status !== null;

export function filterPayoutAccounts<T extends Filterable>(accounts: readonly T[], filter: PayoutAccountFilter): T[] {
  return accounts.filter(
    (account) =>
      matchesQuery(account, filter.query) &&
      (filter.bank === null || bankDisplayName(account) === filter.bank) &&
      matchesStatus(account, filter.status),
  );
}

/** Các ngân hàng có trong danh sách (theo tên hiển thị, thứ tự chữ cái) kèm số tài khoản khớp ô tìm. */
export function bankOptions(accounts: readonly Filterable[], query: string): { bank: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const account of accounts) {
    const bank = bankDisplayName(account);
    counts.set(bank, (counts.get(bank) ?? 0) + (matchesQuery(account, query) ? 1 : 0));
  }
  return [...counts].map(([bank, count]) => ({ bank, count })).sort((a, b) => a.bank.localeCompare(b.bank, 'vi'));
}

/** Số tài khoản của từng trạng thái, theo ô tìm. */
export function statusCounts(accounts: readonly Filterable[], query: string): Record<PayoutAccountStatusFilter | 'all', number> {
  const found = accounts.filter((account) => matchesQuery(account, query));
  return {
    all: found.length,
    default: found.filter((a) => a.isDefault).length,
    other: found.filter((a) => !a.isDefault).length,
    blocked: found.filter((a) => a.blocked).length,
  };
}
