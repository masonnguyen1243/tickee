'use client';

import { useMutation } from '@tanstack/react-query';
import { ErrorCode, type EventCancelPreview, type EventDetail } from '@tickee/contracts';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/tickee/confirm-dialog';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { cancelEvent, fetchEventCancelPreview } from '@/lib/event/api';
import { isLockError } from '@/lib/event/lock';

import { EVENT_STATUS_STALE_MESSAGE } from '../event-status';
import { useEventSaved } from './use-event-saved';

/*
 * Khu "Hủy Sự kiện" cuối tab Cài đặt (Story 7.1, FR-33, UX-DR41): chỉ khi Sự kiện `published`/`hidden`, kể cả đã quá
 * giờ kết thúc (nơi gọi quyết). Bấm "Hủy Sự kiện" thì lấy số liệu `cancel-preview` trước (nút có spinner, chặn bấm
 * lặp), rồi mở `Dialog` nêu hậu quả bằng số liệu đó; nút xác nhận chỉ bật khi ô gõ khớp đúng tên Sự kiện (so sau
 * `trim()` và `normalize('NFC')`, phân biệt hoa thường; bộ gõ tiếng Việt có thể ra NFD). Esc / "Quay lại" đóng `Dialog`,
 * không gọi API.
 *
 * Kết quả: thành công → cache Sự kiện nhận bản `cancelled` (mọi tab đọc lại, khu này biến mất), toast. `409
 * EVENT_STATUS_CONFLICT` (người khác vừa hủy, Sự kiện vừa đổi trạng thái) → đóng `Dialog`, toast, tải lại Sự kiện. 401
 * → đăng nhập. Lỗi khác → banner trong `Dialog`. Lấy số liệu lỗi → banner tại khu, không mở `Dialog`. Sau thành công
 * hoặc 409, khu này (cùng `Dialog`) có thể bị gỡ: focus chuyển tới `focusTargetId` (tiêu đề "Trạng thái bán"), không
 * rơi về `body`.
 *
 * Story 7.4-b: Sự kiện hoặc BTC bị khóa (`disabledReason`) → "Hủy Sự kiện" tắt, lý do dưới nút (nối bằng
 * `aria-describedby`). `409 EVENT_LOCKED`/`ORGANIZATION_LOCKED` (trang còn dữ liệu cũ) → đóng `Dialog`, toast câu của api,
 * tải lại Sự kiện.
 */

const CANCEL_HINT =
  'Hủy khi Sự kiện không thể tổ chức: ngừng bán ngay, mọi Vé bị vô hiệu và Người mua nhận email báo hủy. Không hoàn tác được.';
const CANCEL_DONE = 'Đã hủy Sự kiện. Email đang được gửi tới Người mua.';
const FAILURE_TITLE = 'Chưa hủy được Sự kiện';
/** Lấy số liệu `cancel-preview` lỗi: chưa hủy gì, `Dialog` chưa mở. */
const PREVIEW_FAILURE_TITLE = 'Chưa tải được số liệu hủy';

const count = (n: number) => n.toLocaleString('vi-VN');

/**
 * Hậu quả của lệnh hủy theo số liệu `cancel-preview` (mẫu UX-DR41). Số 0 thì đổi sang câu "chưa có": không có Vé nào để
 * vô hiệu, không có Người mua nào nhận email.
 */
function cancelEventConsequences({ validTickets, emailBuyers }: EventCancelPreview): string[] {
  return [
    'Ngừng bán ngay.',
    validTickets > 0
      ? `Mọi Vé (${count(validTickets)}) sẽ bị vô hiệu, kể cả Vé đã check-in.`
      : 'Chưa có Vé nào được phát.',
    emailBuyers > 0 ? `Email gửi tới ${count(emailBuyers)} Người mua.` : 'Chưa có Người mua nào cần báo qua email.',
    'Bạn tự hoàn tiền ngoài Tickee.',
    'Không hoàn tác được.',
  ];
}

/** Tên gõ vào khớp tên Sự kiện: so sau `trim()` và `normalize('NFC')`, phân biệt hoa thường. */
const sameName = (typed: string, name: string) => typed.trim().normalize('NFC') === name.trim().normalize('NFC');

export function CancelEventSection({
  orgId,
  event,
  focusTargetId,
  disabledReason = null,
}: {
  orgId: string;
  event: EventDetail;
  /** Phần tử còn lại trong tab (focus được) nhận focus khi `Dialog` đóng vì hủy xong hoặc 409. */
  focusTargetId: string;
  /** Lý do "Hủy Sự kiện" tắt (Sự kiện hoặc BTC bị khóa, Story 7.4-b); `null` khi bấm được. */
  disabledReason?: string | null;
}) {
  const ids = useId();
  const titleId = `${ids}-title`;
  const inputId = `${ids}-name`;
  const hintId = `${ids}-name-hint`;
  const disabledId = `${ids}-disabled`;
  const goToLogin = useGoToLogin();
  const cache = useEventSaved(orgId);
  /** `Dialog` đang mở, kèm số liệu lấy ngay trước khi mở. */
  const [preview, setPreview] = useState<EventCancelPreview | null>(null);
  const [typed, setTyped] = useState('');
  /** `Dialog` đóng vì hủy xong hoặc 409: khu này có thể bị gỡ ngay, nên không trả focus về nút "Hủy Sự kiện". */
  const leaving = useRef(false);

  const load = useMutation({
    mutationFn: () => fetchEventCancelPreview(orgId, event.id),
    onSuccess: (next) => {
      setTyped('');
      setPreview(next);
    },
    onError: (error) => {
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) goToLogin();
    },
  });

  const cancel = useMutation({
    mutationFn: () => cancelEvent(orgId, event.id),
    onSuccess: (saved) => {
      leaving.current = true;
      setPreview(null);
      setTyped('');
      toast.success(CANCEL_DONE);
      // Sự kiện thành `cancelled`: `EventSettings` gỡ khu này, các tab đọc lại trạng thái mới.
      cache.saved(saved);
    },
    onError: (error) => {
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) goToLogin();
      else if (hasErrorCode(error, ErrorCode.EVENT_STATUS_CONFLICT)) {
        leaving.current = true;
        setPreview(null);
        setTyped('');
        toast.info(EVENT_STATUS_STALE_MESSAGE);
        cache.reload(event.id);
      } else if (isLockError(error)) {
        // Sự kiện hay BTC vừa bị khóa: câu của api, nút chuyển tắt khi Sự kiện tải lại.
        leaving.current = true;
        setPreview(null);
        setTyped('');
        toast.info(messageOf(error));
        cache.reload(event.id);
      }
    },
  });

  const loadFailure = load.error && !handledElsewhere(load.error) ? load.error : null;
  const cancelFailure =
    cancel.error &&
    !handledElsewhere(cancel.error) &&
    !hasErrorCode(cancel.error, ErrorCode.EVENT_STATUS_CONFLICT) &&
    !isLockError(cancel.error)
      ? cancel.error
      : null;
  const matches = sameName(typed, event.name);

  const close = () => {
    if (cancel.isPending) return;
    cancel.reset();
    setTyped('');
    setPreview(null);
  };

  return (
    <section
      aria-labelledby={titleId}
      data-slot="cancel-event"
      className="flex min-w-0 flex-col gap-stack rounded-xl bg-card p-card-padding shadow-card"
    >
      <h2 id={titleId} className="text-title">
        Hủy Sự kiện
      </h2>
      <p className="text-body">{CANCEL_HINT}</p>
      {loadFailure && !preview ? (
        <StatusBanner tone="danger" title={PREVIEW_FAILURE_TITLE} description={messageOf(loadFailure)} />
      ) : null}
      <div className="flex min-w-0 flex-col items-start gap-1">
        <Button
          type="button"
          variant="destructive"
          loading={load.isPending}
          disabled={disabledReason !== null}
          aria-describedby={disabledReason ? disabledId : undefined}
          onClick={() => {
            if (load.isPending || cancel.isPending || disabledReason) return;
            cancel.reset();
            load.mutate();
          }}
        >
          Hủy Sự kiện
        </Button>
        {disabledReason ? (
          <p id={disabledId} data-slot="cancel-event-disabled" className="text-body-sm text-muted-foreground">
            {disabledReason}
          </p>
        ) : null}
      </div>

      <ConfirmDialog
        open={preview !== null}
        onOpenChange={(open) => !open && close()}
        title="Hủy Sự kiện?"
        titleClassName="wrap-break-word"
        descriptionAsChild
        description={
          <div className="flex flex-col gap-2 wrap-break-word" data-slot="cancel-event-consequences">
            <p>{preview ? cancelEventConsequences(preview).join(' ') : null}</p>
          </div>
        }
        asForm
        confirmLabel="Hủy Sự kiện"
        cancelLabel="Quay lại"
        confirmDisabled={!matches}
        confirmDescribedBy={matches ? undefined : hintId}
        onConfirm={() => {
          if (!cancel.isPending) cancel.mutate();
        }}
        pending={cancel.isPending}
        failureTitle={FAILURE_TITLE}
        failure={cancelFailure && messageOf(cancelFailure)}
        onCloseAutoFocus={(e) => {
          if (!leaving.current) return;
          leaving.current = false;
          e.preventDefault();
          document.getElementById(focusTargetId)?.focus();
        }}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor={inputId}>Gõ tên Sự kiện để xác nhận</Label>
          <Input
            id={inputId}
            name="eventName"
            autoComplete="off"
            spellCheck={false}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            aria-describedby={hintId}
          />
          <p id={hintId} data-slot="cancel-event-name-hint" className="text-body-sm text-muted-foreground wrap-break-word">
            {matches ? 'Tên Sự kiện đã khớp.' : `Gõ đúng "${event.name}" để bật nút Hủy Sự kiện.`}
          </p>
        </div>
      </ConfirmDialog>
    </section>
  );
}
