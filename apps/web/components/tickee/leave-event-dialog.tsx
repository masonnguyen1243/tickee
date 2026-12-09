'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { EventPermission, type EventMembership, type MembershipList } from '@tickee/contracts';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { messageOf } from '@/lib/api/message-of';
import { ORGANIZATIONS_PATH } from '@/lib/auth/return-to';
import { fetchMemberships, leaveEvent, MEMBERSHIPS_QUERY_KEY } from '@/lib/organizer/api';
import { markEventLeft, unmarkEventLeft } from '@/lib/organizer/left-events';

import { FieldError } from './field-error';

/** Câu hệ quả của `Dialog` xác nhận (Story 10.5-b). */
export const LEAVE_EVENT_CONSEQUENCE = 'Bạn sẽ không vào lại được trừ khi Owner khôi phục.';
/**
 * Câu thêm cho người có quyền Sửa Sự kiện: người cấp kết nối Google Sheets rời thì kết nối chuyển "Mất quyền", và "Khôi
 * phục" của Owner không tự nối lại.
 */
export const LEAVE_EVENT_SHEETS_NOTE =
  'Nếu bạn là người kết nối Google Sheets của Sự kiện, việc ghi Sheet sẽ dừng cho tới khi có người kết nối lại.';

const sameId = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/**
 * Sự kiện chọn sẵn khi mở `Dialog`: Sự kiện duy nhất được giao; nhiều Sự kiện thì Sự kiện đang mở trên trang (id của nó
 * nằm trong đường dẫn: `/btc/{orgId}/su-kien/{eventId}` hay Màn quét `/events/{eventId}`), không thì chưa chọn.
 */
export function preselectedLeaveEvent(events: readonly EventMembership[], pathname: string): string | null {
  if (events.length === 1) return events[0]!.eventId;
  const segments = pathname.toLowerCase().split('/');
  return events.find((event) => segments.includes(event.eventId.toLowerCase()))?.eventId ?? null;
}

/**
 * Sự kiện đang chọn trong `Dialog`: Sự kiện có id `choice` nếu còn được giao; không còn (memberships vừa tải lại) hoặc
 * chưa chọn mà chỉ còn đúng một Sự kiện thì là Sự kiện đó; còn lại `null` (phải chọn trong danh sách).
 */
export function selectedLeaveEvent(events: readonly EventMembership[], choice: string | null): EventMembership | null {
  const chosen = choice === null ? undefined : events.find((event) => sameId(event.eventId, choice));
  return chosen ?? (events.length === 1 ? events[0]! : null);
}

function LeaveEventForm({
  events,
  initialEventId,
  onClose,
  onBusyChange,
}: {
  events: readonly EventMembership[];
  initialEventId: string | null;
  onClose: () => void;
  /** Lệnh rời đang chạy (hoặc đã xong, đang chuyển trang): `Dialog` không đóng được trong lúc này. */
  onBusyChange: (busy: boolean) => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const ids = useId();
  const errorId = `${ids}-error`;
  const [choice, setChoice] = useState<string | null>(initialEventId);
  const selected = selectedLeaveEvent(events, choice);

  const leave = useMutation({
    mutationFn: async (event: EventMembership) => {
      // Đánh dấu trước khi gửi: request khác của trang có thể nhận `403 EVENT_ACCESS_REVOKED` trước khi lệnh này trả về, và
      // khung dashboard không được coi đó là "Owner đã thu hồi quyền".
      markEventLeft(event.eventId);
      try {
        await leaveEvent(event.eventId);
      } catch (error) {
        // Lệnh có thể đã ghi ở server mà response không về (mất mạng giữa chừng): hỏi lại memberships. Sự kiện không còn
        // được giao → coi như đã rời. Còn được giao → lệnh chưa ghi: gỡ dấu, báo lỗi. Không hỏi lại được → chưa biết: giữ
        // dấu (khung gỡ khi memberships lại có Sự kiện), báo lỗi để người dùng thử lại.
        let current: MembershipList;
        try {
          current = await queryClient.fetchQuery({
            queryKey: MEMBERSHIPS_QUERY_KEY,
            queryFn: ({ signal }) => fetchMemberships(signal),
            staleTime: 0,
          });
        } catch {
          throw error;
        }
        if (current.events.some((e) => sameId(e.eventId, event.eventId))) {
          unmarkEventLeft(event.eventId);
          throw error;
        }
      }
    },
    onSuccess: (_result, event) => {
      toast.success(`Đã rời Sự kiện ${event.eventName}.`);
      // Bỏ Sự kiện khỏi memberships trong cache ngay (trang đích `/btc` đọc cache này để chọn nơi tới), rồi tải lại.
      queryClient.setQueryData<MembershipList>(MEMBERSHIPS_QUERY_KEY, (current) =>
        current ? { ...current, events: current.events.filter((e) => !sameId(e.eventId, event.eventId)) } : current,
      );
      void queryClient.invalidateQueries({ queryKey: MEMBERSHIPS_QUERY_KEY });
      onBusyChange(false);
      onClose();
      router.replace(ORGANIZATIONS_PATH);
    },
  });
  const busy = leave.isPending || leave.isSuccess;
  useEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);

  // Không còn Sự kiện nào để rời (memberships vừa tải lại: bị thu hồi hết, hoặc vừa thành Owner): đóng `Dialog`.
  const nothingToLeave = events.length === 0 && !busy;
  useEffect(() => {
    if (nothingToLeave) onClose();
  }, [nothingToLeave, onClose]);

  const confirm = () => {
    if (!selected || busy) return;
    leave.mutate(selected);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="break-words">
          {selected ? `Rời Sự kiện ${selected.eventName}?` : 'Rời Sự kiện'}
        </DialogTitle>
        <DialogDescription>{selected ? LEAVE_EVENT_CONSEQUENCE : 'Chọn Sự kiện bạn muốn rời.'}</DialogDescription>
      </DialogHeader>
      {selected && events.length === 1 ? (
        <p data-slot="leave-event-organization" className="text-meta wrap-break-word text-muted-foreground">
          BTC: {selected.organizationName}
        </p>
      ) : null}
      {selected?.permissions.includes(EventPermission.EVENT_EDIT) ? (
        <p data-slot="leave-event-sheets-note" className="text-meta text-muted-foreground">
          {LEAVE_EVENT_SHEETS_NOTE}
        </p>
      ) : null}
      {events.length > 1 ? (
        <div
          role="radiogroup"
          aria-label="Sự kiện muốn rời"
          data-slot="leave-event-options"
          className="flex max-h-[40vh] min-w-0 flex-col divide-y divide-border overflow-y-auto"
        >
          {events.map((event) => (
            <label key={event.eventId} className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 py-3">
              <input
                type="radio"
                name={`${ids}-event`}
                checked={selected?.eventId === event.eventId}
                disabled={busy}
                onChange={() => {
                  leave.reset();
                  setChoice(event.eventId);
                }}
                className="size-5 shrink-0 cursor-pointer accent-btn-on-light disabled:cursor-not-allowed"
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-body wrap-break-word">{event.eventName}</span>
                <span className="text-meta wrap-break-word text-muted-foreground">{event.organizationName}</span>
              </span>
            </label>
          ))}
        </div>
      ) : null}
      <FieldError id={errorId} message={leave.isError ? messageOf(leave.error) : null} />
      <DialogFooter>
        <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
          Hủy
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={selected === null}
          loading={busy}
          aria-describedby={leave.isError ? errorId : undefined}
          onClick={confirm}
        >
          Rời Sự kiện
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * `Dialog` "Rời Sự kiện" ở menu tài khoản (Story 10.5-b, FR-4): một Sự kiện được giao thì hỏi thẳng "Rời Sự kiện {tên}?
 * Bạn sẽ không vào lại được trừ khi Owner khôi phục." kèm tên BTC; nhiều Sự kiện thì chọn một trong danh sách (tên Sự
 * kiện, tên BTC) rồi mới xác nhận. Người có quyền Sửa Sự kiện thấy thêm câu về Google Sheets. Xong: toast "Đã rời Sự kiện
 * {tên}.", memberships tải lại, về trang đích `/btc`. Lỗi hiện tại chỗ, `Dialog` giữ mở. Trong lúc lệnh đang chạy `Dialog`
 * không đóng được (Esc, bấm ngoài, nút đóng): mở lại sẽ gửi lệnh lần hai. Nội dung chỉ mount khi mở nên lần mở sau bắt
 * đầu lại từ đầu.
 */
export function LeaveEventDialog({
  open,
  onOpenChange,
  events,
  initialEventId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  events: readonly EventMembership[];
  initialEventId: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const close = useCallback(() => onOpenChange(false), [onOpenChange]);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && busy) return;
        onOpenChange(next);
      }}
    >
      <DialogContent data-slot="leave-event-dialog" showCloseButton={!busy}>
        <LeaveEventForm
          events={events}
          initialEventId={initialEventId}
          onClose={close}
          onBusyChange={setBusy}
        />
      </DialogContent>
    </Dialog>
  );
}
