'use client';

import { TierSaleStatus, type PublicTicketType, type TierAvailability } from '@tickee/contracts';

import { QuantityStepper } from '@/components/tickee/quantity-stepper';
import { tierStatusText } from '@/lib/event/public-sale';
import { priceLabel } from '@/lib/event/selection';
import { cn } from '@/lib/utils';

/**
 * Tình trạng chỗ của Hạng vé (`ticket-tier-status`). Chưa có `tier` (số vé đang tải) → skeleton. Đang bán: dòng `caption`
 * muted dưới giá; sắp hết thì `brand-text` đậm. Không bán được: pill `sunken` bên phải thẻ, thay chỗ stepper. Chữ là
 * chuỗi của `tierStatusText`; "Chưa mở bán · mở {ngày giờ}" tách tại " · " đầu tiên thành hai dòng (ngày giờ cũng chứa
 * " · "), dấu ngăn giữ trong DOM dạng `sr-only` nên `textContent` và cách đọc không đổi.
 */
function TierStatus({ tier }: { tier: TierAvailability | undefined }) {
  if (!tier) {
    return <span aria-hidden="true" data-slot="skeleton" className="block h-4.5 w-24 animate-pulse rounded-full bg-muted" />;
  }
  const status = tierStatusText(tier);
  if (status.available) {
    return (
      <span
        data-slot="ticket-tier-status"
        className={cn('text-caption tabular-nums', status.lowStock ? 'font-bold text-brand-text' : 'text-muted-foreground')}
      >
        {status.text}
      </span>
    );
  }
  const split = tier.status === TierSaleStatus.NOT_STARTED ? status.text.indexOf(' · ') : -1;
  return (
    <span
      data-slot="ticket-tier-status"
      className="ml-auto shrink-0 rounded-full bg-muted px-3 py-1.5 text-center text-caption-strong whitespace-nowrap text-muted-foreground tabular-nums"
    >
      {split < 0 ? (
        status.text
      ) : (
        <>
          <span className="block">{status.text.slice(0, split)}</span>
          <span className="sr-only"> · </span>
          <span className="block font-medium">{status.text.slice(split + 3)}</span>
        </>
      )}
    </span>
  );
}

type TicketTierRowProps = {
  /** Phần tĩnh của Hạng vé: tên (`h3`), mô tả, giá. */
  ticketType: Pick<PublicTicketType, 'name' | 'description' | 'price'>;
  /** Trạng thái bán từ `/availability`; `undefined` khi số vé đang tải, lỗi hay Hạng vé chưa có trong số vé. */
  tier: TierAvailability | undefined;
  /**
   * Hiện dòng tình trạng: số vé đang tải (`tier` chưa có → skeleton) hoặc đã có `tier`. Tắt khi tải số vé lỗi, hay Hạng
   * vé chưa có trong số vé (thêm sau bản HTML đang cache): khi đó chỉ hiện giá.
   */
  showStatus: boolean;
  /** Số Vé đang chọn (stepper; > 0 thì thẻ có viền 2px). */
  quantity: number;
  /** Trần của "+" (đã tính số còn lại và giới hạn Vé/Đơn còn lại). */
  max: number;
  /** Id của dòng "Tối đa N vé mỗi Đơn", gắn vào nút "+" bằng `aria-describedby`. */
  incrementDescribedBy?: string;
  onQuantityChange: (next: number) => void;
};

/**
 * `ticket-tier-row` / `ticket-tier-row-unavailable` (DESIGN.md › Người mua): một `li` của danh sách Hạng vé; trái tên, giá,
 * tình trạng; phải stepper (chỉ khi đang bán). Khi không đủ chỗ (320px, giá dài) cột phải xuống dòng, vẫn sát phải. Đang
 * chọn: viền 2px màu chữ, vẽ bằng viền 1px + vòng trong 1px nên hộp không đổi cỡ. Không bán được: nền trong, viền đứt,
 * giá muted (gạch ngang khi Hết vé), pill tình trạng thay stepper. Từ `lg` nền `background` vì thẻ nằm trên panel `card`.
 * Dùng ở `TicketTiers` và `/ui-kit` (Story 12.15-b); `key` đặt ở nơi gọi.
 */
export function TicketTierRow({
  ticketType,
  tier,
  showStatus,
  quantity,
  max,
  incrementDescribedBy,
  onQuantityChange,
}: TicketTierRowProps) {
  const unavailable = tier ? !tierStatusText(tier).available : false;
  const onSale = tier?.status === TierSaleStatus.ON_SALE;
  const status = showStatus ? <TierStatus tier={tier} /> : null;
  return (
    <li
      data-slot={unavailable ? 'ticket-tier-row-unavailable' : 'ticket-tier-row'}
      className={cn(
        'flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border p-card-padding-sm',
        unavailable ? 'border-dashed' : 'bg-card lg:bg-background',
        onSale && quantity > 0 && 'border-foreground inset-ring inset-ring-foreground',
      )}
    >
      <div className="flex min-w-min flex-[1_1_0%] flex-col gap-0.5">
        <h3 className={cn('text-label wrap-anywhere', unavailable && 'text-muted-foreground')}>{ticketType.name}</h3>
        {ticketType.description ? (
          <p className="whitespace-pre-line text-body-sm text-muted-foreground wrap-anywhere">
            {ticketType.description}
          </p>
        ) : null}
        <p
          data-slot="ticket-tier-price"
          className={cn(
            'text-price tabular-nums',
            unavailable && 'text-muted-foreground',
            tier?.status === TierSaleStatus.SOLD_OUT && 'line-through decoration-2',
          )}
        >
          {priceLabel(ticketType.price)}
        </p>
        {unavailable ? null : status}
      </div>
      {onSale ? (
        <div className="ml-auto shrink-0">
          <QuantityStepper
            label={ticketType.name}
            value={quantity}
            max={max}
            incrementDescribedBy={incrementDescribedBy}
            onChange={onQuantityChange}
          />
        </div>
      ) : null}
      {unavailable ? status : null}
    </li>
  );
}
