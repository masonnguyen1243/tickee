'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorCode, reviewQueuePath, type ReviewQueue, type ReviewQueueItem } from '@tickee/contracts';
import { CircleCheck, SearchX } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import { useCurrentOrganization } from '@/components/tickee/current-organization';
import { EmptyState } from '@/components/tickee/empty-state';
import { useOrganizationLiveConnected } from '@/components/tickee/organization-live';
import { PageHeading } from '@/components/tickee/page-heading';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { organizationCrumbs } from '@/lib/organizer/breadcrumb';
import { isNetworkError } from '@/lib/api/errors';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import {
  fetchReviewQueue,
  REVIEW_QUEUE_POLL_MS,
  reviewQueueQueryKey,
  reviewQueueQueryPrefix,
} from '@/lib/reporting/api';
import { updatedAtLabel } from '@/lib/reporting/overview';
import {
  nextFocusItemId,
  REVIEW_QUEUE_EMPTY,
  REVIEW_QUEUE_OFFLINE_TOAST,
  REVIEW_QUEUE_OFFLINE_TOAST_ID,
} from '@/lib/reporting/review-queue';

import { EventFilterChip } from './event-filter-chip';
import { ItemSheet } from './review-item-sheet';
import { QueueSkeleton, ReviewList, ReviewTable } from './review-queue-list';
import { PAGE_TITLE, type OpenItem } from './review-queue-shared';
import { useBrowserOnline } from './use-browser-online';

/**
 * Trang Cần xử lý (Story 4.3, FR-21, EXPERIENCE › needs-action-row): mục `open` của BTC gộp mọi Sự kiện, cũ nhất trước;
 * từ `md` là bảng, dưới `md` là danh sách thẻ; mở một mục → `Sheet` chi tiết. `eventId` (`?suKien=`) lọc theo Sự kiện,
 * kèm chip "Bỏ lọc". Tự cập nhật theo tín hiệu `org_review_items_changed` của stream cấp BTC mà khung dashboard giữ
 * (`StatusBannerStack` invalidate khóa của trang này); stream chưa kết nối thì polling 10 giây. Mất mạng → một toast
 * mỗi lần mất mạng, hàng giữ dữ liệu cũ kèm "Cập nhật lúc HH:MM". Tải lần đầu lỗi → banner kèm "Thử lại"; Sự kiện lọc
 * không tồn tại → `empty-state` kèm "Xem mọi mục"; `401` → đăng nhập. Thao tác xử lý mục (Story 4.4) ở footer của
 * `Sheet` (`ReviewActions`): mục rời hàng thì `Sheet` đóng, focus về hàng kế tiếp, hết hàng thì về tiêu đề trang.
 */
export function ReviewQueueView({ orgId, eventId }: { orgId: string; eventId: string | null }) {
  const organization = useCurrentOrganization();
  const live = useOrganizationLiveConnected();
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const online = useBrowserOnline();
  const query = useQuery({
    queryKey: reviewQueueQueryKey(orgId, eventId),
    queryFn: ({ signal }) => fetchReviewQueue(orgId, eventId, signal),
    refetchInterval: live ? false : REVIEW_QUEUE_POLL_MS,
  });

  const [selected, setSelected] = useState<ReviewQueueItem | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  /** Nơi nhận focus khi `Sheet` đóng: hàng đã mở `Sheet`, hoặc (mục vừa rời hàng) hàng kế tiếp / tiêu đề trang. */
  const focusOnClose = useRef<{ kind: 'opener' } | { kind: 'item'; id: string } | { kind: 'title' }>({ kind: 'opener' });
  const openItem: OpenItem = (item, element) => {
    opener.current = element;
    focusOnClose.current = { kind: 'opener' };
    setSelected(item);
    setSheetOpen(true);
  };

  /**
   * Mục `itemId` rời hàng sau thao tác của chính người xem (4.3 triage #22): gỡ ngay khỏi mọi hàng đã tải (không chờ tải
   * lại), đóng `Sheet`, focus về hàng kế tiếp (không có thì hàng trước), hết hàng thì về tiêu đề trang.
   */
  const leaveItem = (itemId: string) => {
    const next = nextFocusItemId(query.data?.items.map((i) => i.id) ?? [], itemId);
    focusOnClose.current = next ? { kind: 'item', id: next } : { kind: 'title' };
    queryClient.setQueriesData<ReviewQueue>({ queryKey: [...reviewQueueQueryPrefix(orgId), 'list'] }, (old) =>
      old ? { ...old, items: old.items.filter((i) => i.id !== itemId) } : old,
    );
    setSheetOpen(false);
  };

  /** Focus vào hàng của mục `itemId` đang hiện (bảng từ `md`, thẻ dưới `md`); không thấy → `false`. */
  const focusRow = (itemId: string): boolean => {
    const rows = document.querySelectorAll<HTMLElement>(`[data-review-item-id="${CSS.escape(itemId)}"]`);
    const visible = Array.from(rows).find((el) => el.getClientRects().length > 0);
    visible?.focus();
    return visible !== undefined;
  };

  const returnFocus = () => {
    const target = focusOnClose.current;
    focusOnClose.current = { kind: 'opener' };
    if (target.kind === 'item' && focusRow(target.id)) return;
    // Hàng đã mở `Sheet` không còn (thành viên khác vừa xử lý mục, hàng tải lại) → tiêu đề trang.
    if (target.kind === 'opener' && opener.current?.isConnected) {
      opener.current.focus();
      return;
    }
    titleRef.current?.focus();
  };

  const unauthenticated = hasErrorCode(query.error, ErrorCode.UNAUTHENTICATED);
  const goToLoginRef = useRef(goToLogin);
  goToLoginRef.current = goToLogin;
  const redirected = useRef(false);
  useEffect(() => {
    if (!unauthenticated || redirected.current) return;
    redirected.current = true;
    // Bỏ khỏi cache: quay lại sau đăng nhập không mang theo lỗi 401 cũ.
    queryClient.removeQueries({ queryKey: reviewQueueQueryKey(orgId, eventId) });
    goToLoginRef.current();
  }, [unauthenticated, queryClient, orgId, eventId]);

  const offline = !online || isNetworkError(query.failureReason);
  const wasOffline = useRef(false);
  useEffect(() => {
    if (offline && !wasOffline.current) toast.warning(REVIEW_QUEUE_OFFLINE_TOAST, { id: REVIEW_QUEUE_OFFLINE_TOAST_ID });
    if (!offline && wasOffline.current) toast.dismiss(REVIEW_QUEUE_OFFLINE_TOAST_ID);
    wasOffline.current = offline;
  }, [offline]);
  useEffect(() => () => void toast.dismiss(REVIEW_QUEUE_OFFLINE_TOAST_ID), []);

  const data = query.data;
  const stale = offline || (query.isError && data !== undefined && !handledElsewhere(query.error));

  let content: ReactNode;
  if (!data) {
    if (!query.isError || handledElsewhere(query.error)) {
      content = <QueueSkeleton />;
    } else if (
      hasErrorCode(query.error, ErrorCode.EVENT_NOT_FOUND) ||
      // `?suKien=` quá dài hay sai dạng mà api từ chối bằng 400: thử lại cũng không được, coi như Sự kiện không có.
      (eventId !== null && hasErrorCode(query.error, ErrorCode.VALIDATION_FAILED))
    ) {
      content = (
        <EmptyState
          icon={SearchX}
          title="Không tìm thấy Sự kiện này."
          description="Sự kiện không tồn tại hoặc không thuộc BTC này."
          className="rounded-xl bg-card px-card-padding shadow-card"
          action={
            <Button asChild variant="secondary">
              <Link href={reviewQueuePath(orgId)}>Xem mọi mục Cần xử lý</Link>
            </Button>
          }
        />
      );
    } else {
      content = (
        <div data-slot="review-queue-error">
          <StatusBanner
            tone="danger"
            title="Chưa tải được hàng Cần xử lý"
            description={messageOf(query.error)}
            action={
              <Button type="button" variant="link" size="sm" loading={query.isFetching} onClick={() => void query.refetch()}>
                Thử lại
              </Button>
            }
          />
        </div>
      );
    }
  } else if (data.items.length === 0) {
    content = (
      <EmptyState
        icon={CircleCheck}
        title={REVIEW_QUEUE_EMPTY}
        className="rounded-xl bg-card px-card-padding shadow-card"
      />
    );
  } else {
    content = (
      <section
        aria-label={PAGE_TITLE}
        data-slot="review-queue"
        className="flex min-w-0 flex-col rounded-xl bg-card px-card-padding py-2 shadow-card"
      >
        <ReviewTable items={data.items} onOpen={openItem} />
        <ReviewList items={data.items} onOpen={openItem} />
      </section>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-section pt-2">
      <PageHeading
        breadcrumb={organizationCrumbs(organization, [{ label: PAGE_TITLE }])}
        title={PAGE_TITLE}
        titleRef={titleRef}
      />
      {eventId && data?.event ? <EventFilterChip orgId={orgId} name={data.event.name} /> : null}
      <div className="flex min-w-0 flex-col">
        {/* Vùng live luôn có trong DOM (rỗng thì không chiếm chỗ): nhãn hiện ra được đọc cho trình đọc màn hình. */}
        <div aria-live="polite" className="[&:not(:empty)]:mb-2">
          {stale && data ? (
            <p data-slot="review-queue-updated-at" className="text-body-sm text-muted-foreground tabular-nums">
              {updatedAtLabel(query.dataUpdatedAt)}
            </p>
          ) : null}
        </div>
        {content}
      </div>
      <ItemSheet
        orgId={orgId}
        item={selected}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        onLeft={leaveItem}
        returnFocus={returnFocus}
      />
    </div>
  );
}
