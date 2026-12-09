import type { Metadata } from 'next';

import { OwnershipTransferAcceptance } from './ownership-transfer-acceptance';

export const metadata: Metadata = {
  title: 'Nhận quyền Owner · Tickee',
  robots: { index: false, follow: false },
  // Token nằm sau `#` nên vốn không vào `Referer`; vẫn không gửi đường dẫn trang này cho site khác.
  referrer: 'no-referrer',
};

/** Trang nhận quyền Owner của một BTC (Story 10.5-a); link trong email mời là `/nhan-quyen-owner#token`. */
export default function OwnershipTransferPage() {
  return <OwnershipTransferAcceptance />;
}
