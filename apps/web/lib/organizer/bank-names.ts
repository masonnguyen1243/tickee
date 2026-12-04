/*
 * Tên ngân hàng hiển thị theo BIN (NAPAS). Nhà cung cấp thanh toán trả tên khi thì đầy đủ khi thì mã ngắn (vd. `MBB`),
 * nên trang Tài khoản nhận tiền tra theo BIN để hiện một tên quen thuộc; BIN chưa có trong bảng thì dùng tên nhà cung cấp trả.
 */
const BANK_NAMES: Record<string, string> = {
  '970403': 'Sacombank',
  '970405': 'Agribank',
  '970407': 'Techcombank',
  '970415': 'VietinBank',
  '970416': 'ACB',
  '970418': 'BIDV',
  '970422': 'MB Bank',
  '970423': 'TPBank',
  '970426': 'MSB',
  '970432': 'VPBank',
  '970436': 'Vietcombank',
  '970437': 'HDBank',
  '970441': 'VIB',
  '970443': 'SHB',
  '970448': 'OCB',
};

export function bankDisplayName(account: { bankBin?: string; bankName: string }): string {
  return (account.bankBin && BANK_NAMES[account.bankBin]) || account.bankName;
}

/** Chữ viết tắt cho ô biểu tượng ngân hàng: tối đa 3 ký tự chữ/số đầu của tên hiển thị, in hoa. */
export function bankInitials(account: { bankBin?: string; bankName: string }): string {
  const letters = bankDisplayName(account).replace(/[^\p{L}\p{N}]/gu, '');
  return (letters.slice(0, 3) || '?').toUpperCase();
}
