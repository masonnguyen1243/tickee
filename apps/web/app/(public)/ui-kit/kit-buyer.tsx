'use client';

import { formatVnd } from '@tickee/contracts';
import { useState } from 'react';

import { PurchaseBar } from '@/components/tickee/purchase-bar';
import { QrPlate } from '@/components/tickee/qr-plate';
import { QuantityStepper } from '@/components/tickee/quantity-stepper';
import { ReassuranceLine } from '@/components/tickee/reassurance-line';
import { RecipientTrustBlock } from '@/components/tickee/recipient-trust-block';
import { SiteHeader } from '@/components/tickee/site-header';
import { TicketCard, TicketCardStatus } from '@/components/tickee/ticket-card';
import { Button } from '@/components/ui/button';
import { plusCeiling } from '@/lib/event/selection';

import { OrderPayment } from '../../(buyer)/orders/[code]/order-payment';
import { OrderSuccess } from '../../(buyer)/orders/[code]/order-success';
import { OrderSummary } from '../../(buyer)/orders/[code]/order-view';
import { EventCard } from '../../(dashboard)/btc/[orgId]/organization-home';
import { EventHero } from '../../(buyer)/e/[slug]/event-hero';
import { TicketTierRow } from '../../(buyer)/e/[slug]/ticket-tier-row';
import {
  ENDS_AT,
  EVENT_NAME,
  ORG_ID,
  SAMPLE_EVENTS,
  SAMPLE_IMAGE,
  SAMPLE_MAX_TICKETS_PER_ORDER,
  SAMPLE_ORDER,
  SAMPLE_PAID_ORDER,
  SAMPLE_TICKET,
  SAMPLE_TICKETS,
  SAMPLE_TIER_ROWS_ON_SALE,
  SAMPLE_TIER_ROWS_UNAVAILABLE,
  STARTS_AT,
  VENUE,
  type SampleTierRow,
} from './kit-data';
import { KitCard, KitGroup, KitInert, KitItem, KitSample } from './kit-frame';

const PAYMENT = SAMPLE_ORDER.payment!;

/** Stepper mẫu giữ số đã chọn trong trang. */
function StepperDemo({ label, initial, max }: { label: string; initial: number; max: number }) {
  const [value, setValue] = useState(initial);
  return <QuantityStepper label={label} value={value} max={max} onChange={setValue} />;
}

/**
 * Một ô Hạng vé mẫu trong `ul` trên thẻ `card` (như panel `lg:bg-card` của trang Sự kiện, nên từ `lg` ô có nền
 * `background`). Stepper đổi số tại chỗ; trần "+" tính bằng `plusCeiling` như `TicketPicker` (lựa chọn chỉ có ô này,
 * giới hạn Vé/Đơn mẫu).
 */
function TierRowDemo({ row }: { row: SampleTierRow }) {
  const [quantity, setQuantity] = useState(row.quantity);
  return (
    <KitCard>
      <ul className="flex flex-col gap-stack">
        <TicketTierRow
          ticketType={row.ticketType}
          tier={row.tier}
          showStatus
          quantity={quantity}
          max={plusCeiling(row.id, new Map([[row.id, quantity]]), row.tier, SAMPLE_MAX_TICKETS_PER_ORDER)}
          onQuantityChange={setQuantity}
        />
      </ul>
    </KitCard>
  );
}

/** Nút "Mua" của `purchase-bar` như trang Sự kiện (`button-primary`, rộng 140, co được). */
function BuyButton({ disabled = false }: { disabled?: boolean }) {
  return (
    <Button type="button" variant="primary" disabled={disabled} className="w-35 shrink">
      Mua
    </Button>
  );
}

export function BuyerGroup() {
  return (
    <KitGroup title="Người mua">
      <KitItem k="site-header" wide note="SiteHeader của trang công khai (bản thật nằm đầu trang này); mẫu trong khung inert.">
        <KitInert className="rounded-xl border border-border bg-background px-gutter-mobile">
          <SiteHeader />
        </KitInert>
      </KitItem>

      <KitItem k="event-hero" wide note="EventHero của trang Sự kiện (h1, link bản đồ, Chia sẻ): khung inert.">
        <KitInert>
          <EventHero
            name={EVENT_NAME}
            startsAt={STARTS_AT}
            endsAt={ENDS_AT}
            venue={VENUE}
            imageUrl={SAMPLE_IMAGE}
            organizationName="CLB Pickleball Quận 3"
          />
        </KitInert>
      </KitItem>

      <KitItem k="event-card" note="EventCard của trang chủ BTC: đang mở bán (ảnh, số liệu bán) và nháp.">
        <ul className="grid min-w-0 gap-stack sm:grid-cols-2">
          {SAMPLE_EVENTS.map(({ event, sale, sales }) => (
            <EventCard key={event.id} orgId={ORG_ID} event={event} sale={sale} sales={sales} />
          ))}
        </ul>
      </KitItem>

      <KitItem k="ticket-tier-row" note="TicketTierRow của trang Sự kiện, Hạng vé đang bán; stepper đổi số tại chỗ.">
        <KitSample label="Chưa chọn" stack>
          <TierRowDemo row={SAMPLE_TIER_ROWS_ON_SALE.idle} />
        </KitSample>
        <KitSample label="Đang chọn (viền 2px)" stack>
          <TierRowDemo row={SAMPLE_TIER_ROWS_ON_SALE.selected} />
        </KitSample>
        <KitSample label="Sắp hết" stack>
          <TierRowDemo row={SAMPLE_TIER_ROWS_ON_SALE.lowStock} />
        </KitSample>
      </KitItem>

      <KitItem k="ticket-tier-row-unavailable" note="Không bán được: viền đứt, nền trong, pill tình trạng thay stepper.">
        <KitSample label="Hết vé (giá gạch)" stack>
          <TierRowDemo row={SAMPLE_TIER_ROWS_UNAVAILABLE.soldOut} />
        </KitSample>
        <KitSample label="Chưa mở bán (hai dòng, giá không gạch)" stack>
          <TierRowDemo row={SAMPLE_TIER_ROWS_UNAVAILABLE.notStarted} />
        </KitSample>
        <KitSample label="Đã đóng bán" stack>
          <TierRowDemo row={SAMPLE_TIER_ROWS_UNAVAILABLE.closed} />
        </KitSample>
      </KitItem>

      <KitItem k="quantity-stepper">
        <KitSample label="0/4 (không giảm được)">
          <StepperDemo label="Vé VIP" initial={0} max={4} />
        </KitSample>
        <KitSample label="2/4">
          <StepperDemo label="Vé đơn" initial={2} max={4} />
        </KitSample>
        <KitSample label="4/4 (không tăng được)">
          <StepperDemo label="Vé đôi" initial={4} max={4} />
        </KitSample>
      </KitItem>

      <KitItem k="purchase-bar" note="Ở trang thật thanh dính đáy dưới lg; kit đặt tĩnh (className static).">
        <KitSample label="Có tổng" stack>
          <PurchaseBar className="static" caption="Tổng · 2 vé" total={formatVnd(300000)} action={<BuyButton />} />
        </KitSample>
        <KitSample label="Chưa chọn vé (không tổng)" stack>
          <PurchaseBar className="static" caption="Chọn vé để tiếp tục" action={<BuyButton disabled />} />
        </KitSample>
        <KitSample label="Hết vé (không nút)" stack>
          <PurchaseBar className="static" caption="Hết vé" />
        </KitSample>
      </KitItem>

      <KitItem k="checkout-summary" note="OrderSummary của Trang Đơn, cùng hình thẻ sáng “Vé đã chọn” của Checkout.">
        <OrderSummary order={SAMPLE_ORDER} />
      </KitItem>
    </KitGroup>
  );
}

/** `order-success-head`: chỉ gắn khi bấm (màn Thành công tự focus `h1` lúc gắn). */
function OrderSuccessDemo() {
  const [shown, setShown] = useState(false);
  return (
    <>
      <Button variant="secondary" className="w-full" aria-expanded={shown} onClick={() => setShown((value) => !value)}>
        {shown ? 'Ẩn mẫu màn Thành công' : 'Mở mẫu màn Thành công'}
      </Button>
      {shown ? <OrderSuccess order={SAMPLE_PAID_ORDER} tickets={SAMPLE_PAID_ORDER.tickets} celebrate={false} /> : null}
    </>
  );
}

export function PaymentGroup() {
  // Giờ máy lúc "nhận" Đơn mẫu: đồng hồ đếm từ 15:00 như vừa tải Trang Đơn.
  const [receivedAt] = useState(() => Date.now());
  return (
    <KitGroup title="Thanh toán & Vé">
      <KitItem k="payment-summary" note="OrderPayment của Trang Đơn chờ thanh toán (h1, nút Thanh toán chuyển trang): khung inert.">
        <KitInert>
          <OrderPayment order={SAMPLE_ORDER} payment={PAYMENT} receivedAt={receivedAt} longWait={false} offline={false} />
        </KitInert>
      </KitItem>

      <KitItem k="recipient-trust-block">
        <RecipientTrustBlock recipient={PAYMENT.recipient} />
      </KitItem>

      <KitItem k="reassurance-line">
        <ReassuranceLine />
      </KitItem>

      <KitItem k="order-success-head" note="OrderSuccess (celebrate tắt): khối mực đầu màn, Vé đầu đè lên mép dưới.">
        <OrderSuccessDemo />
      </KitItem>

      <KitItem k="ticket-card" note="Hợp lệ và đã hủy; bản đã check-in (kèm tem) ở mục ticket-stamp.">
        <KitSample label="Hợp lệ" stack>
          <TicketCard
            eventName={EVENT_NAME}
            ticketTypeName={SAMPLE_TICKET.ticketTypeName}
            seq={SAMPLE_TICKET.seq}
            count={SAMPLE_TICKET.count}
            holderName={SAMPLE_TICKET.holderName}
            startsAt={STARTS_AT}
            venue={VENUE}
            status={TicketCardStatus.VALID}
            qr={SAMPLE_TICKET.qr}
          />
        </KitSample>
        <KitSample label="Đã hủy (không Mã QR vé)" stack>
          <TicketCard
            eventName={EVENT_NAME}
            ticketTypeName={SAMPLE_TICKETS[2]!.ticketTypeName}
            seq={SAMPLE_TICKETS[2]!.seq}
            count={SAMPLE_TICKETS[2]!.count}
            startsAt={STARTS_AT}
            venue={VENUE}
            status={TicketCardStatus.CANCELLED}
            qr={null}
          />
        </KitSample>
      </KitItem>

      <KitItem k="qr-plate" note="QR đen trên tấm trắng ở mọi chế độ.">
        <QrPlate value={SAMPLE_TICKET.qr} label="Mã QR vé mẫu" />
      </KitItem>

      <KitItem k="ticket-stamp" note="Tem “Đã check-in” trên ticket-card đã check-in (cuống nhạt màu, QR mờ).">
        <div className="flex min-w-0 flex-col gap-2">
          <TicketCard
            eventName={EVENT_NAME}
            ticketTypeName={SAMPLE_TICKETS[1]!.ticketTypeName}
            seq={SAMPLE_TICKETS[1]!.seq}
            count={SAMPLE_TICKETS[1]!.count}
            startsAt={STARTS_AT}
            venue={VENUE}
            status={TicketCardStatus.CHECKED_IN}
            qr={SAMPLE_TICKETS[1]!.qr}
          />
        </div>
      </KitItem>
    </KitGroup>
  );
}
