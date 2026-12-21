'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  displayBuyerPhone,
  ErrorCode,
  EventRefundLineKind,
  ReviewAction,
  reviewQueuePath,
  type EventRefundLine,
  type EventRefundOrder,
  type EventRefundOrderLine,
  type EventRefundReviewLine,
} from '@tickee/contracts';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/tickee/confirm-dialog';
import { useEventView } from '@/components/tickee/current-organization';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/errors';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { saveBlob } from '@/lib/download';
import { newFunnelId } from '@/lib/event/funnel';
import { eventOverviewQueryKey, postReviewAction, reviewQueueQueryPrefix } from '@/lib/reporting/api';
import {
  downloadEventRefundsCsv,
  EVENT_REFUNDS_POLL_MS,
  eventRefundsQueryKey,
  eventRefundsQueryPrefix,
  EXPORT_REFUNDS_ERROR,
  EXPORT_REFUNDS_LABEL,
  fetchEventRefunds,
  isRefundBannerDismissed,
  orderRefundDescription,
  postOrderRefund,
  REFUND_DIALOG_TITLE,
  REFUND_FAILURE_TITLE,
  REFUND_MARK_LABEL,
  REFUND_OPEN_QUEUE_LINK,
  REFUND_RACE_CODES,
  REFUND_RACE_TOAST,
  refundBannerDescription,
  refundBannerOf,
  refundDoneToast,
  refundLineKey,
  refundLineText,
  REFUNDS_FIRST_PAGE,
  REFUNDS_LIST_TITLE,
  REFUNDS_LOAD_ERROR,
  REFUNDS_NEXT_PAGE,
  REFUNDS_PAGER_LABEL,
  refundsPageLabel,
  REFUNDS_PREV_PAGE,
  reviewLineRefundDescription,
  saveRefundBannerDismissed,
} from '@/lib/reporting/refunds';

/*
 * Banner và danh sách hoàn tiền của Sự kiện đã hủy trên Tổng quan (Story 7.2, FR-33, UX-DR40). Không mở stream riêng: nơi
 * gọi (`EventOverviewLive`) làm mới khóa của danh sách theo tín hiệu của stream Tổng quan (`onSignal`); stream chưa nối
 * thì polling 10 giây.
 */

/** Một dòng đang mở `Dialog` "Đã hoàn tay": Đơn và khoản (phần 1 hay phần 2). */
type RefundTarget =
  | { kind: typeof EventRefundLineKind.ORDER; order: EventRefundOrder; line: EventRefundOrderLine }
  | { kind: typeof EventRefundLineKind.REVIEW_ITEM; order: EventRefundOrder; line: EventRefundReviewLine };

const targetOf = (order: EventRefundOrder, line: EventRefundLine): RefundTarget =>
  line.kind === EventRefundLineKind.ORDER
    ? { kind: EventRefundLineKind.ORDER, order, line }
    : { kind: EventRefundLineKind.REVIEW_ITEM, order, line };

/** Định danh của dòng (mã Đơn + khoản), để biết nút nào đang quay spinner. */
const targetId = (target: Pick<RefundTarget, 'order' | 'line'>): string =>
  `${target.order.code}:${refundLineKey(target.line)}`;

/** Một lần gửi: khóa chống trùng của lần mở `Dialog` và dòng. */
type Attempt = { key: string; target: RefundTarget };

/**
 * Nút "Xuất danh sách hoàn tiền" trên banner (như "Xuất CSV" của tab Đơn): đang tải → spinner, chặn bấm lặp, tới khi
 * nhận trọn file; rồi lưu với tên file của api. 401 → đăng nhập; đồng ý, bị xóa khỏi BTC do khung xử lý; lỗi khác
 * hoặc đứt giữa chừng → toast, bấm lại được.
 */
function ExportRefundsButton({ orgId, eventId }: { orgId: string; eventId: string }) {
  const goToLogin = useGoToLogin();
  const exportCsv = useMutation({
    mutationFn: () => downloadEventRefundsCsv(orgId, eventId),
    onSuccess: ({ blob, filename }) => saveBlob(blob, filename),
    onError: (error) => {
      if (handledElsewhere(error)) {
        if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) goToLogin();
        return;
      }
      toast.error(EXPORT_REFUNDS_ERROR);
    },
  });
  return (
    <Button
      type="button"
      variant="link"
      size="sm"
      className="min-h-6"
      data-slot="refunds-export-csv"
      loading={exportCsv.isPending}
      onClick={() => exportCsv.mutate()}
    >
      <Download aria-hidden="true" />
      {EXPORT_REFUNDS_LABEL}
    </Button>
  );
}

/** Khung chờ tải: banner và hai thẻ. */
function RefundsSkeleton() {
  return (
    <div role="status" aria-busy="true" data-slot="refunds-skeleton" className="flex flex-col gap-stack">
      <span className="sr-only">Đang tải danh sách hoàn tiền</span>
      <Skeleton className="h-16" />
      <Skeleton className="h-32" />
    </div>
  );
}

/**
 * Banner của Sự kiện đã hủy (theo `summary`) và khu danh sách ngay dưới:
 * - `n > 0`: banner danger không đóng được "Sự kiện đã hủy · {n} Đơn cần hoàn tiền" kèm "Xuất danh sách hoàn tiền";
 *   danh sách mỗi Đơn một thẻ (Người mua, mã Đơn, SĐT, email), mỗi khoản một dòng con có "Đã hoàn tay". Dòng phần 1 gọi
 *   `POST …/orders/:code/refund`; dòng phần 2 gọi thao tác `refund` của mục Cần xử lý, kèm link "Mở Cần xử lý".
 * - `n = 0`: banner neutral đóng được ("Đã hoàn tay mọi Đơn." / "Không còn khoản tiền nào cần hoàn."), ẩn tới hết phiên
 *   trình duyệt (khóa theo BTC + Sự kiện).
 * "Đã hoàn tay" qua `Dialog` nêu số tiền, Người mua, mã Đơn, "Không hoàn tác được."; mỗi lần mở sinh một
 * `Idempotency-Key`, giữ khi thử lại sau lỗi. Thành công → toast, danh sách và Tổng quan tải lại. Khoản vừa được xử lý ở
 * nơi khác (409) → toast info và tải lại. Lỗi khác → báo trong `Dialog`, giữ khóa. Phân trang 50 Đơn ("Trang
 * trước"/"Trang sau"): đổi trang giữ trang đang xem tới khi trang mới tới rồi đưa focus về tiêu đề khu; trang sau tải
 * lỗi → banner lỗi kèm "Trang đầu"; trang đang xem bị hoàn hết → về trang đầu. Khu danh sách mất khi focus đang ở đó →
 * focus về vùng banner (luôn có). Người chỉ có quyền Xem Đơn thấy danh sách, không có "Đã hoàn tay" và "Mở Cần xử lý".
 */
export function RefundSection({
  orgId,
  eventId,
  connected,
  cancelledByPlatform = false,
}: {
  orgId: string;
  eventId: string;
  connected: boolean;
  /** Quản trị Tingee đã hủy Sự kiện (Story 7.5): banner thêm "Tingee đã hủy Sự kiện này.". */
  cancelledByPlatform?: boolean;
}) {
  const ids = useId();
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  // Xem Đơn thấy danh sách hoàn tiền; "Đã hoàn tay" và "Mở Cần xử lý" cần quyền xử lý (khối `review-handle`, Story 10.4).
  const canHandleReview = useEventView(eventId)?.view.blocks['review-handle'] ?? false;
  /** Cursor của các trang sau trang đầu đã mở, theo thứ tự; trang đang xem dùng phần tử cuối. */
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1) ?? null;
  const query = useQuery({
    queryKey: eventRefundsQueryKey(orgId, eventId, cursor),
    queryFn: ({ signal }) => fetchEventRefunds(orgId, eventId, cursor, signal),
    // Stream Tổng quan đang nối thì nơi gọi làm mới theo tín hiệu; chưa nối thì polling như Tổng quan.
    refetchInterval: connected ? false : EVENT_REFUNDS_POLL_MS,
    refetchOnWindowFocus: false,
    // Đổi trang: giữ trang đang xem (và banner) tới khi trang mới tới, không thay cả khu bằng khung chờ tải.
    placeholderData: keepPreviousData,
  });
  const [dismissed, setDismissed] = useState(false);
  const [target, setTarget] = useState<RefundTarget | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  /** Khóa của lần mở `Dialog` đang dở (giữ khi thử lại); `null` sau khi có kết quả dứt khoát. */
  const attempt = useRef<{ id: string; key: string } | null>(null);
  /** Dòng vừa rời danh sách: `Dialog` không trả focus về nút đã mất, focus về tiêu đề khu danh sách. */
  const leaving = useRef(false);
  const listHeading = useRef<HTMLHeadingElement>(null);
  /** Vùng banner: luôn có trong DOM khi đã có dữ liệu, nhận focus khi khu danh sách vừa mất (khoản cuối đã xử lý). */
  const bannerRegion = useRef<HTMLDivElement>(null);
  /** Focus đang theo khu danh sách (vừa đóng `Dialog` hay vừa đổi trang): khu mất thì chuyển sang vùng banner. */
  const followFocus = useRef(false);
  /** Vừa đổi trang: khi trang mới tới thì đưa focus về tiêu đề khu danh sách (nút vừa bấm có thể đã mất). */
  const pageChanged = useRef(false);

  const data = query.data;
  const showingPage = data !== undefined && !query.isPlaceholderData;
  // Trang đang xem không còn Đơn nào (khoản vừa được hoàn hết): về trang đầu.
  useEffect(() => {
    if (showingPage && data.orders.length === 0 && cursors.length > 0) setCursors([]);
  }, [showingPage, data, cursors.length]);
  useEffect(() => {
    if (!showingPage) return;
    if (pageChanged.current && data.orders.length > 0) {
      pageChanged.current = false;
      listHeading.current?.focus();
      return;
    }
    // Khu danh sách vừa mất khi focus đang theo nó (focus rơi về `<body>`): chuyển sang vùng banner.
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (followFocus.current && data.orders.length === 0 && lost) {
      followFocus.current = false;
      bannerRegion.current?.focus();
    }
  }, [showingPage, data]);
  const goTo = (next: string[]) => {
    pageChanged.current = true;
    followFocus.current = true;
    setCursors(next);
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: eventRefundsQueryPrefix(orgId, eventId) });
    void queryClient.invalidateQueries({ queryKey: eventOverviewQueryKey(orgId, eventId) });
    void queryClient.invalidateQueries({ queryKey: reviewQueueQueryPrefix(orgId) });
  };
  const closeDialog = () => {
    setTarget(null);
    setFailure(null);
  };

  const run = useMutation({
    mutationFn: async ({ key, target: t }: Attempt): Promise<void> => {
      if (t.kind === EventRefundLineKind.ORDER) await postOrderRefund(orgId, eventId, t.order.code, key);
      else await postReviewAction(orgId, t.line.itemId, key, { action: ReviewAction.REFUND });
    },
    onSuccess: (_result, { target: t }) => {
      attempt.current = null;
      leaving.current = true;
      toast.success(refundDoneToast(t.line.amount));
      closeDialog();
      refresh();
    },
    onError: (error) => {
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) {
        goToLogin();
        return;
      }
      if (handledElsewhere(error)) return;
      if (error instanceof ApiError && REFUND_RACE_CODES.includes(error.code)) {
        // Thành viên khác vừa xử lý khoản này (hoặc Đơn vừa đổi): lần bấm sau là lần gửi mới.
        attempt.current = null;
        leaving.current = true;
        closeDialog();
        toast.info(REFUND_RACE_TOAST);
        refresh();
        return;
      }
      // Lỗi khác (mạng, máy chủ): giữ khóa để "thử lại" là cùng một lần gửi.
      setFailure(messageOf(error));
    },
  });
  const pendingId = run.isPending ? targetId(run.variables.target) : null;

  const openDialog = (next: RefundTarget) => {
    // Mỗi lần mở là một lần thao tác mới: khóa mới.
    attempt.current = { id: targetId(next), key: newFunnelId() };
    leaving.current = false;
    setFailure(null);
    setTarget(next);
  };
  const confirm = () => {
    if (!target) return;
    if (attempt.current?.id !== targetId(target)) attempt.current = { id: targetId(target), key: newFunnelId() };
    setFailure(null);
    run.mutate({ key: attempt.current.key, target });
  };
  const requestClose = () => {
    if (run.isPending) return;
    attempt.current = null;
    closeDialog();
  };
  const focusAfterClose = (event: Event) => {
    if (!leaving.current) return;
    event.preventDefault();
    leaving.current = false;
    followFocus.current = true;
    (listHeading.current ?? bannerRegion.current)?.focus();
  };

  if (!data) {
    if (!query.isError || handledElsewhere(query.error)) return <RefundsSkeleton />;
    // Trang sau trang đầu tải lỗi: về trang đầu (cũng là thử lại); trang đầu lỗi: thử lại.
    const action =
      cursors.length > 0 ? (
        <Button type="button" variant="link" size="sm" className="min-h-6" onClick={() => setCursors([])}>
          {REFUNDS_FIRST_PAGE}
        </Button>
      ) : (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="min-h-6"
          loading={query.isFetching}
          onClick={() => void query.refetch()}
        >
          Thử lại
        </Button>
      );
    return (
      <div data-slot="refunds-error">
        <StatusBanner tone="danger" title={REFUNDS_LOAD_ERROR} description={messageOf(query.error)} action={action} />
      </div>
    );
  }

  const banner = refundBannerOf(data.summary);
  const hidden = banner.dismissible && (dismissed || isRefundBannerDismissed(orgId, eventId));
  const dismiss = () => {
    saveRefundBannerDismissed(orgId, eventId);
    setDismissed(true);
    // Nút "Đóng thông báo" mất cùng banner: giữ focus trong khu này.
    bannerRegion.current?.focus();
  };
  const now = Date.now();
  const headingId = `${ids}-heading`;

  return (
    <div data-slot="refund-section" className="flex min-w-0 flex-col gap-stack">
      <div
        ref={bannerRegion}
        tabIndex={-1}
        aria-live="polite"
        data-slot="refunds-banner-region"
        className="outline-none"
      >
        {hidden ? null : (
          <StatusBanner
            tone={banner.tone}
            title={banner.title}
            description={refundBannerDescription(data.summary, cancelledByPlatform)}
            action={data.summary.orders > 0 ? <ExportRefundsButton orgId={orgId} eventId={eventId} /> : undefined}
            onDismiss={banner.dismissible ? dismiss : undefined}
          />
        )}
      </div>
      {data.orders.length > 0 ? (
        <section
          aria-labelledby={headingId}
          aria-busy={query.isPlaceholderData || undefined}
          data-slot="refunds-list"
          className="flex min-w-0 flex-col gap-stack rounded-xl bg-card p-card-padding shadow-card"
        >
          <h2 id={headingId} ref={listHeading} tabIndex={-1} className="text-title outline-none">
            {REFUNDS_LIST_TITLE}
          </h2>
          <ul className="flex flex-col divide-y divide-border">
            {data.orders.map((order) => (
              <li
                key={order.code}
                data-slot="refund-order"
                data-order-code={order.code}
                className="flex min-w-0 flex-col gap-2 py-stack first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="text-label wrap-break-word">{order.buyerName}</p>
                  <p className="text-body-sm text-muted-foreground tabular-nums">
                    <span className="font-mono">{order.code}</span> · {displayBuyerPhone(order.buyerPhone)}
                  </p>
                  <p className="text-body-sm break-all text-muted-foreground">{order.buyerEmail}</p>
                </div>
                <ul className="flex flex-col gap-2">
                  {order.lines.map((line) => {
                    const lineTarget = targetOf(order, line);
                    const id = targetId(lineTarget);
                    const lineId = `${ids}-${id}`;
                    return (
                      <li
                        key={refundLineKey(line)}
                        data-slot="refund-line"
                        data-line-kind={line.kind}
                        className="flex flex-wrap items-center justify-between gap-x-stack gap-y-2 rounded-lg bg-muted p-3"
                      >
                        <p id={lineId} className="min-w-0 text-body wrap-break-word tabular-nums">
                          {refundLineText(line, now)}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-stack gap-y-2">
                          {canHandleReview && line.kind === EventRefundLineKind.REVIEW_ITEM ? (
                            <Link
                              href={reviewQueuePath(orgId, eventId)}
                              data-slot="refund-open-queue"
                              className="text-label font-bold text-brand-text underline-offset-4 hover:underline"
                            >
                              {REFUND_OPEN_QUEUE_LINK}
                            </Link>
                          ) : null}
                          {canHandleReview ? (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              data-slot="refund-mark"
                              aria-describedby={lineId}
                              loading={pendingId === id}
                              disabled={pendingId !== null && pendingId !== id}
                              onClick={() => openDialog(lineTarget)}
                            >
                              {REFUND_MARK_LABEL}
                            </Button>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
          {cursors.length > 0 || data.nextCursor !== null ? (
            <nav aria-label={REFUNDS_PAGER_LABEL} data-slot="refunds-pager" className="flex flex-wrap items-center gap-2">
              {cursors.length > 0 ? (
                <Button type="button" variant="secondary" onClick={() => goTo(cursors.slice(0, -1))}>
                  {REFUNDS_PREV_PAGE}
                </Button>
              ) : null}
              <span className="text-body-sm text-muted-foreground tabular-nums">{refundsPageLabel(cursors.length + 1)}</span>
              {data.nextCursor !== null ? (
                <Button type="button" variant="secondary" onClick={() => goTo([...cursors, data.nextCursor!])}>
                  {REFUNDS_NEXT_PAGE}
                </Button>
              ) : null}
            </nav>
          ) : null}
        </section>
      ) : null}

      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => !open && requestClose()}
        title={REFUND_DIALOG_TITLE}
        descriptionClassName="wrap-break-word"
        description={
          target === null
            ? ''
            : target.kind === EventRefundLineKind.ORDER
              ? orderRefundDescription(target.order, target.line)
              : reviewLineRefundDescription(target.order, target.line)
        }
        confirmLabel={REFUND_MARK_LABEL}
        onConfirm={confirm}
        pending={run.isPending}
        failureTitle={REFUND_FAILURE_TITLE}
        failure={target !== null && failure}
        onCloseAutoFocus={focusAfterClose}
      />
    </div>
  );
}
