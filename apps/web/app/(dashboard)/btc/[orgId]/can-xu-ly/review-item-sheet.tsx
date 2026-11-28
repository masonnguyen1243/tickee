'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorCode, type ReviewQueueItem } from '@tickee/contracts';
import { useEffect, useRef, type ReactNode } from 'react';

import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { fetchReviewItem, reviewItemQueryKey } from '@/lib/reporting/api';
import { REVIEW_TYPE_LABEL } from '@/lib/reporting/overview';
import { UNMATCHED_ORDER_LABEL } from '@/lib/reporting/review-queue';

import { ReviewActions } from './review-actions';
import { ItemDetail } from './review-item-detail';
import { PAGE_TITLE } from './review-queue-shared';

/**
 * `Sheet` chi tiết của mục `item`: tải `GET …/review-items/:itemId` khi mở (mọi trạng thái của mục), footer thao tác
 * (Story 4.4) dưới chi tiết.
 */
export function ItemSheet({
  orgId,
  item,
  open,
  onOpenChange,
  onLeft,
  returnFocus,
}: {
  orgId: string;
  item: ReviewQueueItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Mục vừa rời hàng sau một thao tác của chính người xem. */
  onLeft: (itemId: string) => void;
  returnFocus: () => void;
}) {
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const detail = useQuery({
    queryKey: reviewItemQueryKey(orgId, item?.id ?? ''),
    queryFn: ({ signal }) => fetchReviewItem(orgId, item!.id, signal),
    enabled: open && item !== null,
  });

  // 401 khi tải chi tiết (lỗi `handledElsewhere`: không báo trong `Sheet`) → đăng nhập, một lần.
  const unauthenticated = hasErrorCode(detail.error, ErrorCode.UNAUTHENTICATED);
  const goToLoginRef = useRef(goToLogin);
  goToLoginRef.current = goToLogin;
  const redirected = useRef(false);
  useEffect(() => {
    if (!unauthenticated || redirected.current) return;
    redirected.current = true;
    queryClient.removeQueries({ queryKey: reviewItemQueryKey(orgId, item?.id ?? '') });
    goToLoginRef.current();
  }, [unauthenticated, queryClient, orgId, item?.id]);
  const description = item
    ? [item.order?.code ?? UNMATCHED_ORDER_LABEL, item.event?.name].filter(Boolean).join(' · ')
    : '';

  let body: ReactNode;
  if (detail.data) {
    const current = detail.data;
    body = (
      <>
        <ItemDetail detail={current} />
        <ReviewActions key={current.id} orgId={orgId} detail={current} onLeft={() => onLeft(current.id)} />
      </>
    );
  } else if (detail.isError && !handledElsewhere(detail.error)) {
    const notFound = hasErrorCode(detail.error, ErrorCode.REVIEW_ITEM_NOT_FOUND);
    body = (
      <StatusBanner
        tone="danger"
        title={notFound ? 'Không tìm thấy mục này.' : 'Chưa tải được chi tiết mục'}
        description={notFound ? undefined : messageOf(detail.error)}
        action={
          notFound ? undefined : (
            <Button type="button" variant="link" size="sm" loading={detail.isFetching} onClick={() => void detail.refetch()}>
              Thử lại
            </Button>
          )
        }
      />
    );
  } else {
    body = (
      <div role="status" aria-busy="true" className="flex flex-col gap-stack">
        <span className="sr-only">Đang tải chi tiết mục</span>
        <Skeleton className="h-28" />
        <Skeleton className="h-36" />
      </div>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        data-slot="review-item-sheet"
        className="w-full max-w-md"
        onCloseAutoFocus={(event) => {
          // Không có `SheetTrigger`: tự trả focus về hàng đã mở `Sheet`.
          event.preventDefault();
          returnFocus();
        }}
      >
        <SheetHeader>
          <SheetTitle>{item ? REVIEW_TYPE_LABEL[item.type] : PAGE_TITLE}</SheetTitle>
          <SheetDescription className="wrap-break-word">{description}</SheetDescription>
        </SheetHeader>
        {body}
      </SheetContent>
    </Sheet>
  );
}
