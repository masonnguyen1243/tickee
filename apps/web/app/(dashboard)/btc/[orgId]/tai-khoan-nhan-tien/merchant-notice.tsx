'use client';

import type { MerchantState } from '@tickee/contracts';

import { Button } from '@/components/ui/button';

import { PhoneForm } from './phone-form';
import { cardClass } from './shared';

const NOTICE: Record<Exclude<MerchantState, 'ready'>, string> = {
  phone_required: 'Nhập số điện thoại của BTC để mở tài khoản nhận tiền.',
  pending: 'Chưa mở được tài khoản nhận tiền. Thử lại sau ít phút.',
  conflict:
    'Số điện thoại này cần được Tickee kiểm tra. Bạn có thể đổi số điện thoại khác của BTC, hoặc chờ Tickee xác nhận.',
};

/**
 * Khi BTC chưa liên kết được ngân hàng vì merchant chưa sẵn sàng: `phone_required` và `conflict` có form số điện thoại
 * (`conflict` là đổi số), `pending` có "Thử lại" (đọc lại tổng quan: api thử mở merchant lần nữa).
 */
export function MerchantNotice({
  orgId,
  merchant,
  retrying,
  onRetry,
}: {
  orgId: string;
  merchant: Exclude<MerchantState, 'ready'>;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <section className={cardClass} data-slot="merchant-notice" data-merchant={merchant}>
      <p className="text-body">{NOTICE[merchant]}</p>
      {merchant === 'pending' ? (
        <Button type="button" variant="secondary" className="self-start" loading={retrying} onClick={onRetry}>
          Thử lại
        </Button>
      ) : (
        <PhoneForm orgId={orgId} label={merchant === 'conflict' ? 'Đổi số điện thoại' : 'Số điện thoại'} />
      )}
    </section>
  );
}
