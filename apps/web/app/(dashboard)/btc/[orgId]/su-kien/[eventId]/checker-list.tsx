'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckerAction, ErrorCode, type CheckerListItem, type EventDetail } from '@tickee/contracts';
import { useId, useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/tickee/confirm-dialog';
import { StatusBadge } from '@/components/tickee/status-badge';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import {
  assignableCheckersQueryKey,
  checkersQueryKey,
  fetchCheckers,
  restoreChecker,
  revokeChecker,
} from '@/lib/checkin/api';
import {
  CHECKER_ASSIGN_ENDED,
  CHECKER_GONE_MESSAGE,
  checkerDialogView,
  checkerName,
  checkerRowView,
  isCheckerGone,
  isRestoreForbidden,
  NO_CHECKERS,
  restoreStaleMessage,
  type CheckerEventState,
} from '@/lib/checkin/checker-view';
import { eventQueryKey, eventsQueryKey } from '@/lib/event/api';
import { eventAccessPhase } from '@/lib/organizer/event-access-window';

import { isEventEnded } from '../event-status';
import { ActionWithReason } from './action-with-reason';
import { CheckerAssign } from './checker-assign';

/*
 * Khối "CTV soát vé" của tab Check-in (Story 5.6, 11.3, FR-26, UX-DR39): ô gán Tài khoản Thành viên làm người soát vé
 * (`checker-assign.tsx`) rồi mọi người soát vé của Sự kiện, theo lúc vào (hàng không đổi chỗ khi đổi trạng thái). Mỗi
 * hàng: tên hiển thị và tên đăng nhập (Tài khoản Tickee cũ: tên, email hay số điện thoại), "Gán lúc …", trạng thái và nút
 * "Thu hồi" (`destructive`) hoặc "Khôi phục" (`secondary`). Sự kiện đã kết thúc hoặc đã hủy (Story 7.1): "Khôi phục" tắt kèm lý do, "Thu hồi" vẫn bấm được. CTV tự "Rời Sự kiện" hiện "Đã rời";
 * chỉ Owner khôi phục được (người khác: nút tắt kèm lý do). Cả hai thao tác hỏi trước bằng
 * `ConfirmDialog` nêu hậu quả. Không realtime: Màn quét đang mở của CTV đổi ở lượt request kế tiếp.
 */

type Target = { checker: CheckerListItem; action: CheckerAction };

function ListSkeleton() {
  return (
    <div role="status" aria-busy="true" data-slot="checker-list-skeleton" className="flex flex-col gap-stack">
      <span className="sr-only">Đang tải danh sách CTV</span>
      <Skeleton className="h-6 w-56" />
      <Skeleton className="h-6 w-40" />
    </div>
  );
}

function CheckerRow({
  checker,
  eventState,
  owner,
  onAction,
}: {
  checker: CheckerListItem;
  eventState: CheckerEventState;
  /** Người xem là Owner của BTC. */
  owner: boolean;
  onAction: (target: Target) => void;
}) {
  const view = checkerRowView(checker, eventState, owner);
  return (
    <li className="flex items-center gap-3 py-3" data-slot="checker-row">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span data-slot="checker-name" className="text-body break-words">
          {view.label}
        </span>
        {view.username ? (
          <span data-slot="checker-username" className="font-mono text-meta break-all text-muted-foreground">
            {view.username}
          </span>
        ) : null}
        {view.contact ? (
          <span data-slot="checker-contact" className="text-meta break-all text-muted-foreground">
            {view.contact}
          </span>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <StatusBadge tone={view.badge.tone}>{view.badge.label}</StatusBadge>
          <span data-slot="checker-accepted" className="text-meta text-muted-foreground tabular-nums">
            {view.accepted}
          </span>
        </div>
      </div>
      <ActionWithReason reason={view.disabledReason} className="max-w-32 shrink-0 items-end text-right">
        {(reasonId) => (
          <Button
            type="button"
            variant={view.action === CheckerAction.REVOKE ? 'destructive' : 'secondary'}
            size="sm"
            disabled={view.disabledReason !== null}
            aria-label={`${view.actionLabel} ${view.label}`}
            aria-describedby={reasonId}
            onClick={() => onAction({ checker, action: view.action })}
          >
            {view.actionLabel}
          </Button>
        )}
      </ActionWithReason>
    </li>
  );
}

/**
 * Hộp xác nhận "Thu hồi" / "Khôi phục" (mẫu `RemoveDialog`). Xong → đóng, toast, tải lại danh sách. `404` (CTV hay Sự kiện không còn)
 * → đóng, toast, tải lại danh sách; `409 EVENT_ALREADY_ENDED` hoặc `EVENT_CANCELLED` (Story 7.1) khi khôi phục → đóng,
 * toast, tải lại Sự kiện và danh sách; `403 FORBIDDEN_ROLE` khi khôi phục (CTV vừa tự rời, chỉ Owner khôi phục được) →
 * đóng, toast câu của api, tải lại danh sách; `401` → đăng nhập; lỗi khác hiện trong `Dialog`. `target` giữ lần mở gần nhất
 * để nội dung không đổi khi đang đóng.
 */
function CheckerActionDialog({
  orgId,
  eventId,
  target,
  open,
  onClose,
}: {
  orgId: string;
  eventId: string;
  target: Target | null;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const listKey = checkersQueryKey(orgId, eventId);

  const mutation = useMutation({
    mutationFn: ({ checker, action }: Target) =>
      action === CheckerAction.REVOKE
        ? revokeChecker(orgId, eventId, checker.id)
        : restoreChecker(orgId, eventId, checker.id),
    onSuccess: (_data, { checker, action }) => {
      onClose();
      toast.success(checkerDialogView(action, checkerName(checker)).success);
      void queryClient.invalidateQueries({ queryKey: listKey });
    },
    onError: (error, { action }) => {
      const stale = restoreStaleMessage(error);
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) goToLogin();
      else if (isCheckerGone(error)) {
        onClose();
        toast.info(CHECKER_GONE_MESSAGE);
        void queryClient.invalidateQueries({ queryKey: listKey });
        void queryClient.invalidateQueries({ queryKey: assignableCheckersQueryKey(orgId, eventId) });
      } else if (stale) {
        onClose();
        toast.info(stale);
        void queryClient.invalidateQueries({ queryKey: eventQueryKey(orgId, eventId) });
        void queryClient.invalidateQueries({ queryKey: eventsQueryKey(orgId) });
        void queryClient.invalidateQueries({ queryKey: listKey });
      } else if (isRestoreForbidden(action, error)) {
        onClose();
        toast.info(messageOf(error));
        void queryClient.invalidateQueries({ queryKey: listKey });
      }
    },
  });
  const error = mutation.error;
  const failure =
    error &&
    !handledElsewhere(error) &&
    !isCheckerGone(error) &&
    !restoreStaleMessage(error) &&
    // Hành động của lần gọi đã lỗi, không phải của hộp đang mở: 403 của "Khôi phục" không hiện lại ở hộp "Thu hồi".
    !(mutation.variables && isRestoreForbidden(mutation.variables.action, error))
      ? error
      : null;
  const view = target ? checkerDialogView(target.action, checkerName(target.checker)) : null;

  return (
    <ConfirmDialog
      open={open && target !== null}
      onOpenChange={(next) => {
        if (next) return;
        mutation.reset();
        onClose();
      }}
      title={view?.title ?? ''}
      titleClassName="break-words"
      description={view?.description ?? ''}
      descriptionClassName="break-words"
      confirmLabel={view?.confirmLabel ?? ''}
      confirmVariant={view?.confirmVariant}
      onConfirm={() => target && mutation.mutate(target)}
      pending={mutation.isPending}
      failureTitle={view?.failureTitle ?? ''}
      failure={failure && messageOf(failure)}
    />
  );
}

/** Khối "CTV soát vé". `owner`: người xem là Owner của BTC (khôi phục được CTV tự rời). */
export function CheckerList({ orgId, event, owner }: { orgId: string; event: EventDetail; owner: boolean }) {
  const titleId = useId();
  const [target, setTarget] = useState<Target | null>(null);
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: checkersQueryKey(orgId, event.id),
    queryFn: ({ signal }) => fetchCheckers(orgId, event.id, signal),
  });
  const eventState: CheckerEventState = { cancelled: event.status === 'cancelled', ended: isEventEnded(event) };

  const onAction = (next: Target) => {
    setTarget(next);
    setOpen(true);
  };

  let body;
  if (query.data) {
    const { checkers } = query.data;
    body =
      checkers.length === 0 ? (
        <p data-slot="checker-list-empty" className="text-body text-muted-foreground">
          {NO_CHECKERS}
        </p>
      ) : (
        <ul className="flex min-w-0 flex-col divide-y divide-border">
          {checkers.map((checker) => (
            <CheckerRow key={checker.id} checker={checker} eventState={eventState} owner={owner} onAction={onAction} />
          ))}
        </ul>
      );
  } else if (query.isError && !handledElsewhere(query.error)) {
    body = (
      <StatusBanner
        tone="danger"
        title="Chưa tải được danh sách CTV"
        description={messageOf(query.error)}
        action={
          <Button type="button" variant="link" size="sm" loading={query.isFetching} onClick={() => void query.refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  } else {
    body = <ListSkeleton />;
  }

  return (
    <section
      aria-labelledby={titleId}
      data-slot="checker-list"
      className="flex min-w-0 flex-col gap-stack rounded-lg bg-card p-card-padding shadow-card"
    >
      <h2 id={titleId} className="text-title">
        CTV soát vé
      </h2>
      <p className="text-meta text-muted-foreground">
        Người soát vé của Sự kiện này. Thu hồi có hiệu lực từ lượt quét kế tiếp của CTV. Người có quyền khác quản lý ở
        tab Thành viên.
      </p>
      {eventAccessPhase(event) === 'open' ? (
        <CheckerAssign orgId={orgId} eventId={event.id} owner={owner} />
      ) : (
        // Story 11.4: sau mốc kết thúc (hoặc đã hủy) quyền Soát vé đã hết, không gán thêm được.
        <p data-slot="checker-assign-ended" className="text-body text-muted-foreground">
          {CHECKER_ASSIGN_ENDED}
        </p>
      )}
      {body}
      <CheckerActionDialog
        orgId={orgId}
        eventId={event.id}
        target={target}
        open={open}
        onClose={() => setOpen(false)}
      />
    </section>
  );
}
