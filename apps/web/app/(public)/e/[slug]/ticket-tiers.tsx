'use client';

import {
  checkoutPath,
  FUNNEL_ID_PARAM,
  FunnelEventType,
  serializeSelection,
  SELECTION_PARAM,
  TierSaleStatus,
  type EventAvailability,
  type PublicTicketType,
} from '@tickee/contracts';
import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useId, useState, useTransition } from 'react';

import { PurchaseBar } from '@/components/tickee/purchase-bar';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { newFunnelId, sendFunnelEvent } from '@/lib/event/funnel';
import { availabilityQueryKey, fetchAvailability } from '@/lib/event/public-api';
import { REFUND_POLICY_ANCHOR, saleBanner } from '@/lib/event/public-sale';
import {
  clampSelection,
  EMPTY_SELECTION,
  isFreeEvent,
  plusCeiling,
  priceLabel,
  purchaseBarState,
  sameSelection,
  selectionFromItems,
  selectionItems,
  setQuantity,
  type PurchaseBarState,
  type Selection,
} from '@/lib/event/selection';

import { TicketTierRow } from './ticket-tier-row';

/**
 * Trạng thái bán + số vé còn, tải ở trình duyệt lúc mở trang và mỗi lần tab hiện lại (`visibilitychange`, qua focus
 * manager của TanStack Query). Banner và danh sách Hạng vé dùng chung một query.
 */
function useAvailability(slug: string) {
  return useQuery({
    queryKey: availabilityQueryKey(slug),
    queryFn: ({ signal }) => fetchAvailability(slug, signal),
    // Mặc định toàn app `staleTime` 30 giây: ở đây số vé phải mới mỗi lần quay lại tab (API đã cache tối đa 2 giây).
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  });
}

/** Banner trạng thái cấp Sự kiện (không đóng được). Chưa có dữ liệu hoặc lỗi → không hiện gì. */
export function SaleStatusBanner({ slug }: { slug: string }) {
  const { data } = useAvailability(slug);
  const banner = data ? saleBanner(data) : null;
  if (!banner) return null;
  return <StatusBanner tone={banner.tone} title={banner.title} />;
}

/**
 * "Mua"/"Đăng ký": ghi `buy_clicked` (không chờ), rồi tới URL Checkout kèm lựa chọn và luôn kèm `f=<funnelId>` (Checkout
 * giữ `funnelId` để gửi kèm Đơn, ghi `order_created`; Story 3.2): luôn đi thẳng Checkout, không cần đăng nhập. Spinner trong nút từ lúc bấm tới khi điều hướng xong (`useTransition`), kể cả khi Checkout redirect về
 * lại trang Sự kiện (lựa chọn hết hợp lệ): nút không bao giờ kẹt.
 */
function useBuy(slug: string) {
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();
  const pending = navigating;

  const buy = (items: string) => {
    if (pending) return;
    const funnelId = newFunnelId();
    // Mua vé không cần đăng nhập: lần "Mua" nào cũng đi thẳng Checkout.
    sendFunnelEvent(slug, { type: FunnelEventType.BUY_CLICKED, funnelId, loginRequired: false });
    // Back từ màn đăng nhập hay Checkout về lại đúng lựa chọn: URL là nguồn duy nhất của lựa chọn (AD-19). Chỉ đặt
    // `items`, giữ tham số khác (utm_*) và hash.
    const here = new URL(window.location.href);
    here.searchParams.set(SELECTION_PARAM, items);
    window.history.replaceState(window.history.state, '', `${here.pathname}${here.search}${here.hash}`);
    const checkout = `${checkoutPath(slug)}?${SELECTION_PARAM}=${items}&${FUNNEL_ID_PARAM}=${funnelId}`;
    // `navigating` giữ spinner tới khi trang đích (hoặc trang redirect về) render xong.
    startNavigation(() => {
      router.push(checkout);
    });
  };

  return { buy, pending };
}

/** Dòng chữ của `purchase-bar`: "Hết vé" thay cả thanh; chưa chọn → lời nhắc cạnh nút tắt; đã chọn → "Tổng · N vé". */
function barCaption(bar: Exclude<PurchaseBarState, { kind: 'hidden' }>): string {
  if (bar.kind === 'sold-out') return 'Hết vé';
  if (bar.kind === 'empty') return 'Chọn vé để tiếp tục';
  return `Tổng · ${bar.count} vé`;
}

type TicketTiersProps = {
  slug: string;
  ticketTypes: PublicTicketType[];
  /** Giới hạn Vé/Đơn của Sự kiện: trần tổng số Vé chọn được. */
  maxTicketsPerOrder: number;
  /** Trang có khối "Chính sách hoàn vé" (`REFUND_POLICY_ANCHOR`). */
  hasRefundPolicy: boolean;
};

/**
 * Danh sách Hạng vé + `quantity-stepper` cho Hạng vé đang bán + `purchase-bar`. Lựa chọn điền sẵn từ `?items=` (vd.
 * "Sửa lựa chọn" ở Checkout): đọc `useSearchParams` nên bọc `Suspense` (trang dựng tĩnh; bản dựng sẵn chưa có lựa
 * chọn).
 */
export function TicketTiers(props: TicketTiersProps) {
  return (
    <Suspense fallback={<TicketPicker {...props} initialItems={null} />}>
      <TicketPickerFromUrl {...props} />
    </Suspense>
  );
}

function TicketPickerFromUrl(props: TicketTiersProps) {
  const items = useSearchParams().get(SELECTION_PARAM);
  return <TicketPicker {...props} initialItems={items} />;
}

/**
 * Tên, mô tả, giá (từ phần tĩnh) + trạng thái bán (từ `/availability`). Đang tải → skeleton; lỗi → "Chưa tải được số
 * vé." + "Thử lại", giá vẫn hiện, không có stepper hay thanh mua. Mỗi lần có số vé mới, lựa chọn bị kẹp xuống theo số
 * còn lại và giới hạn Vé/Đơn (không bao giờ vượt).
 */
function TicketPicker({
  slug,
  ticketTypes,
  maxTicketsPerOrder,
  hasRefundPolicy,
  initialItems,
}: TicketTiersProps & { initialItems: string | null }) {
  const availability = useAvailability(slug);
  const loading = !availability.data && !availability.isError;
  // Lần tải lại (vd. quay lại tab) lỗi sau một lần thành công cũng tính là lỗi: không để "Còn N vé" cũ trên màn hình.
  const failed = availability.isError;
  const known = failed ? undefined : availability.data;

  const [selection, setSelection] = useState<Selection>(
    () => selectionFromItems(initialItems, { ticketTypes, maxTicketsPerOrder }) ?? EMPTY_SELECTION,
  );
  // Kẹp ngay trong lúc render mỗi khi số vé đổi (TanStack Query giữ nguyên tham chiếu khi dữ liệu không đổi).
  const [clampedFor, setClampedFor] = useState<EventAvailability | undefined>(undefined);
  if (known && known !== clampedFor) {
    setClampedFor(known);
    const clamped = clampSelection(selection, ticketTypes, known, maxTicketsPerOrder);
    if (!sameSelection(clamped, selection)) setSelection(clamped);
  }

  const { buy, pending } = useBuy(slug);
  const free = isFreeEvent(ticketTypes);
  const bar = purchaseBarState(ticketTypes, known, selection);
  const tierOf = (id: string) => known?.tiers.find((t) => t.ticketTypeId === id);
  const anyOnSale = ticketTypes.some((t) => tierOf(t.id)?.status === TierSaleStatus.ON_SALE);
  const actionLabel = free ? 'Đăng ký' : 'Mua';
  // Dòng "Tối đa N vé mỗi Đơn": lý do nút "+" tắt, đọc kèm nút qua `aria-describedby`.
  const orderLimitNoteId = useId();

  return (
    // Panel trắng chỉ từ `lg` (cột phải dính khi cuộn): đệm đặt ở khung bọc cả danh sách lẫn thanh mua, để thanh thẳng
    // mép danh sách. Dưới `lg` không có panel: thẻ Hạng vé nằm trên nền trang, thanh mua nổi ở đáy.
    <div className="flex flex-col gap-stack lg:rounded-xl lg:bg-card lg:p-card-padding lg:text-card-foreground lg:shadow-card">
      <section aria-labelledby="ticket-tiers-heading" aria-busy={loading} className="flex flex-col gap-stack">
        <h2 id="ticket-tiers-heading" className="text-h2">
          Hạng vé
        </h2>
        {loading ? <span className="sr-only">Đang tải số vé</span> : null}
        {failed ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-body-sm text-muted-foreground">Chưa tải được số vé.</p>
            <Button
              type="button"
              variant="link"
              size="sm"
              loading={availability.isFetching}
              onClick={() => {
                void availability.refetch();
              }}
            >
              Thử lại
            </Button>
          </div>
        ) : null}
        {ticketTypes.length === 0 ? <p className="text-body-sm text-muted-foreground">Chưa có Hạng vé.</p> : null}
        <ul className="flex flex-col gap-stack">
          {ticketTypes.map((ticketType) => {
            const tier = tierOf(ticketType.id);
            return (
              <TicketTierRow
                key={ticketType.id}
                ticketType={ticketType}
                tier={tier}
                // Đang tải: skeleton; lỗi hoặc Hạng vé chưa có trong số vé (thêm sau bản HTML đang cache): chỉ hiện giá.
                showStatus={!failed && (!known || tier !== undefined)}
                quantity={selection.get(ticketType.id) ?? 0}
                max={plusCeiling(ticketType.id, selection, tier, maxTicketsPerOrder)}
                incrementDescribedBy={orderLimitNoteId}
                onQuantityChange={(next) => setSelection(setQuantity(selection, ticketType.id, next))}
              />
            );
          })}
        </ul>
        {anyOnSale ? (
          <p id={orderLimitNoteId} data-slot="order-limit-note" className="text-body-sm text-muted-foreground">
            Tối đa {maxTicketsPerOrder} vé mỗi Đơn
            {hasRefundPolicy ? (
              <>
                {' · '}
                <a
                  href={`#${REFUND_POLICY_ANCHOR}`}
                  className="font-bold text-brand-text underline-offset-4 hover:underline"
                >
                  Chính sách hoàn vé
                </a>
              </>
            ) : null}
          </p>
        ) : null}
      </section>
      {bar.kind === 'hidden' ? null : (
        <PurchaseBar
          caption={barCaption(bar)}
          total={bar.kind === 'ready' ? priceLabel(bar.amount) : undefined}
          action={
            bar.kind === 'sold-out' ? undefined : (
              <Button
                type="button"
                variant="primary"
                disabled={bar.kind === 'empty'}
                loading={pending}
                className="w-35 shrink"
                onClick={() => {
                  void buy(serializeSelection(selectionItems(selection, ticketTypes)));
                }}
              >
                {actionLabel}
              </Button>
            )
          }
        />
      )}
    </div>
  );
}
