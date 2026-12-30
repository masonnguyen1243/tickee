'use client';

import { useMutation } from '@tanstack/react-query';
import {
  EventDraftInput,
  ErrorCode,
  eventPath,
  formatEventDateTime,
  notifiesBuyers,
  PAYMENT_LINK_MINUTES,
  type EventDetail,
  type EventView,
} from '@tickee/contracts';
import Link from 'next/link';
import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/tickee/confirm-dialog';
import { useCurrentOrganization } from '@/components/tickee/current-organization';
import { EventImagePicker } from '@/components/tickee/event-image-picker';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { GOOGLE_SHEETS_SECTION_VISIBLE } from '@/lib/integration/google-sheets';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import {
  endEvent,
  fetchEventBuyerCount,
  fetchEventPendingPaymentCount,
  hideEvent,
  unhideEvent,
  updateEvent,
} from '@/lib/event/api';
import { EventFreeze, eventFreezeOf, freezeReason, isLockError, lockReasonOf } from '@/lib/event/lock';
import { useEventImage } from '@/lib/event/use-event-image';
import { isTimeLocked, TIME_LOCKED_HINT } from '@/lib/organizer/event-access-window';

import {
  EventInfoFields,
  fieldErrorsOf,
  inputOf,
  serverFieldErrors,
  valuesOf,
  type EventInfoErrors,
  type EventInfoField,
  type EventInfoValues,
} from '../event-info-form';
import { EVENT_STATUS_STALE_MESSAGE, isEventEnded } from '../event-status';
import { PublishPanel } from '../publish-panel';
import { ActionWithReason } from './action-with-reason';
import { CancelEventSection } from './cancel-event-section';
import { EventPayoutAccount } from './event-payout-account';
import { GoogleSheetsSection } from './google-sheets-section';
import { useEventSaved } from './use-event-saved';

/*
 * Tab "Cài đặt" của Sự kiện (Story 2.12): form thông tin (dùng chung với wizard bước 1) và hai hành động trạng thái:
 * Ẩn / Hiện lại (không hỏi xác nhận) và "Kết thúc" (qua `Dialog` nêu hậu quả, không hoàn tác). Sự kiện đã hủy: form chỉ
 * đọc kèm lý do. Đã kết thúc: không còn nút nào (Ẩn, Hiện lại, Kết thúc — "Đã kết thúc" thắng "Ẩn" ở `sellability`),
 * hiện "Đã kết thúc lúc …". Chưa bắt đầu: nút "Kết thúc" tắt kèm lý do. Trạng thái đổi giữa chừng (người khác vừa bấm)
 * → toast và tải lại Sự kiện.
 *
 * Story 3.10: lưu lệnh đổi giờ hoặc địa điểm của Sự kiện đã mở bán, theo đồng hồ máy chưa kết thúc sau khi sửa
 * (`notifiesBuyers`), thì đếm Người mua trước; có người → `Dialog` "Email sẽ được gửi tới {n} Người mua." rồi mới lưu,
 * không có ai → lưu luôn. Đếm lỗi → banner "Chưa lưu được thông tin", không lưu.
 *
 * E3-2: bấm "Kết thúc" thì đếm Đơn đang chờ thanh toán trước (nút có spinner, chặn bấm lặp) rồi mới mở `Dialog`; `Dialog`
 * nêu đủ hậu quả (Vé hết hiệu lực) và, khi còn Đơn đang chờ thanh toán, số Đơn đó cùng việc BTC phải hoàn tay khoản
 * chuyển muộn. Đếm lỗi → banner "Chưa kết thúc được", không mở `Dialog`.
 *
 * Story 4.8-b: ô "Ảnh bìa" upload ngay khi chọn; "Lưu thay đổi" gửi `imageKey` cùng các ô khác (đang upload thì nút bận).
 * Đổi ảnh không báo Người mua (`notifiesBuyers` chỉ xét giờ và địa điểm). Sự kiện đã hủy: ô ảnh chỉ đọc.
 *
 * Story 6.4: mục "Google Sheets" (`google-sheets-section.tsx`) dưới "Trạng thái bán"; đang tạm ẩn
 * (`GOOGLE_SHEETS_SECTION_VISIBLE`, 29/12/2026).
 *
 * Story 7.1: khu "Hủy Sự kiện" (`cancel-event-section.tsx`) cuối tab, chỉ khi Sự kiện `published`/`hidden`.
 *
 * Story 7.4-b: Sự kiện bị Quản trị Tingee khóa hoặc thuộc BTC bị khóa (`eventFreezeOf`; đã hủy giữ giao diện của 7.1)
 * → form thông tin chỉ đọc kèm banner nêu lý do; Ẩn, Hiện lại, Kết thúc và "Hủy Sự kiện" tắt, mỗi nút có dòng lý do nối
 * bằng `aria-describedby`. Lệnh ghi nhận `409 EVENT_LOCKED`/`ORGANIZATION_LOCKED` (trang còn dữ liệu cũ) → toast câu
 * của api và tải lại Sự kiện.
 */

const NOT_STARTED_REASON = 'Sự kiện chưa bắt đầu — dùng Ẩn để dừng nhận Đơn.';
/** Sự kiện đang ẩn đã dừng nhận Đơn: không gợi ý "dùng Ẩn". */
const NOT_STARTED_REASON_HIDDEN = 'Sự kiện chưa bắt đầu.';

// ---------------------------------------------------------------------------------------------------------------
// Thông tin Sự kiện
// ---------------------------------------------------------------------------------------------------------------

/**
 * Lỗi lưu có chỗ báo riêng: lỗi tại từng ô (`VALIDATION_FAILED`), toast + tải lại (`EVENT_CANCELLED`, `EVENT_LOCKED`,
 * `ORGANIZATION_LOCKED`), nơi khác.
 */
const saveErrorShownElsewhere = (error: unknown) =>
  hasErrorCode(error, ErrorCode.VALIDATION_FAILED) ||
  hasErrorCode(error, ErrorCode.EVENT_CANCELLED) ||
  isLockError(error) ||
  handledElsewhere(error);

/** Câu báo trong `Dialog` khi server từ chối dữ liệu: lỗi tại ô nằm sau `Dialog`. */
const INVALID_IN_DIALOG = 'Thông tin chưa hợp lệ. Bấm "Hủy" để sửa các ô được đánh dấu.';

/** Lệnh sửa chờ xác nhận gửi email: body sẽ lưu và số Người mua sẽ nhận email. */
type PendingNotice = { input: EventDraftInput; buyers: number };

function InfoForm({ orgId, event }: { orgId: string; event: EventDetail }) {
  const goToLogin = useGoToLogin();
  const cache = useEventSaved(orgId);
  const [values, setValues] = useState<EventInfoValues>(() => valuesOf(event));
  const [errors, setErrors] = useState<EventInfoErrors>({});
  const [notice, setNotice] = useState<PendingNotice | null>(null);
  const freeze = eventFreezeOf(event);
  const cancelled = freeze === EventFreeze.CANCELLED;
  const lockReason = lockReasonOf(freeze);
  const readOnly = freeze !== null;
  // Story 11.4: Thành viên không đổi giờ Sự kiện đã kết thúc (api `403 FORBIDDEN_ROLE`); form vẫn gửi giờ gốc.
  const timeLocked = isTimeLocked(event, useCurrentOrganization().viewer === 'owner');
  const image = useEventImage({
    orgId,
    initialKey: event.imageKey,
    initialUrl: event.imageUrl,
    onEdit: () => setErrors((prev) => (prev.imageKey ? { ...prev, imageKey: undefined } : prev)),
  });

  const save = useMutation({
    mutationFn: (body: EventDraftInput) => updateEvent(orgId, event.id, body),
    onSuccess: (saved) => {
      cache.saved(saved);
      setNotice(null);
      toast.success('Đã lưu thông tin Sự kiện.');
    },
    onError: (error) => {
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) goToLogin();
      else if (hasErrorCode(error, ErrorCode.VALIDATION_FAILED)) setErrors(serverFieldErrors(error, values));
      else if (hasErrorCode(error, ErrorCode.EVENT_CANCELLED)) {
        setNotice(null);
        toast.info('Sự kiện đã hủy, không sửa được. Đã tải lại Sự kiện.');
        cache.reload(event.id);
      } else if (isLockError(error)) {
        // Sự kiện hay BTC vừa bị khóa: câu của api, form chuyển chỉ đọc khi Sự kiện tải lại.
        setNotice(null);
        toast.info(messageOf(error));
        cache.reload(event.id);
      }
    },
  });

  // Đếm Người mua trước khi lưu lệnh đổi giờ/địa điểm (Story 3.10); biến của mutation là body sẽ lưu.
  const count = useMutation({
    mutationFn: (_body: EventDraftInput) => fetchEventBuyerCount(orgId, event.id),
    onSuccess: ({ buyers }, body) => {
      if (buyers > 0) setNotice({ input: body, buyers });
      else save.mutate(body);
    },
    onError: (error) => {
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) goToLogin();
    },
  });
  const busy = save.isPending || count.isPending || image.uploading;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || readOnly) return;
    const parsed = EventDraftInput.safeParse(inputOf(values, image.key));
    save.reset();
    count.reset();
    if (!parsed.success) {
      setErrors(fieldErrorsOf(parsed.error.issues.map((i) => i.path[0]), values));
      return;
    }
    setErrors({});
    if (notifiesBuyers(event, parsed.data, Date.now())) count.mutate(parsed.data);
    else save.mutate(parsed.data);
  };

  const update = (field: EventInfoField, next: string) => {
    setValues((v) => ({ ...v, [field]: next }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const saveFailure = save.error && !saveErrorShownElsewhere(save.error) ? save.error : null;
  const countFailure = count.error && !handledElsewhere(count.error) ? count.error : null;
  // Lỗi của lần lưu từ `Dialog` hiện trong `Dialog`; đóng `Dialog` thì xóa lỗi đó.
  const failure = notice ? null : (saveFailure ?? countFailure);
  const dialogFailure =
    notice &&
    save.error &&
    !hasErrorCode(save.error, ErrorCode.EVENT_CANCELLED) &&
    !isLockError(save.error) &&
    !handledElsewhere(save.error)
      ? hasErrorCode(save.error, ErrorCode.VALIDATION_FAILED)
        ? INVALID_IN_DIALOG
        : messageOf(save.error)
      : null;

  return (
    <>
      <form noValidate onSubmit={onSubmit} data-slot="event-settings-info">
        <EventInfoFields
          values={values}
          errors={errors}
          onChange={update}
          readOnly={readOnly}
          timeLockedHint={timeLocked ? TIME_LOCKED_HINT : null}
          image={
            <EventImagePicker
              {...image.controls}
              error={errors.imageKey ?? image.controls.error}
              readOnly={readOnly}
              // Đang đếm Người mua hoặc đang lưu: body đã chốt `imageKey`, đổi ảnh lúc này sẽ lệch với thứ được lưu.
              disabled={save.isPending || count.isPending}
            />
          }
          draft={event.status === 'draft'}
          notice={
            cancelled ? (
              <StatusBanner
                tone="neutral"
                title="Sự kiện đã hủy"
                description="Thông tin chỉ để xem, không sửa được nữa."
              />
            ) : lockReason ? (
              <StatusBanner tone="neutral" title={lockReason} description="Thông tin chỉ để xem." />
            ) : null
          }
          footer={
            readOnly ? null : (
              <div className="flex flex-col gap-stack">
                {failure ? (
                  <StatusBanner
                    tone="danger"
                    title="Chưa lưu được thông tin"
                    description={messageOf(failure)}
                    action={
                      <Button type="submit" variant="link" size="sm">
                        Thử lại
                      </Button>
                    }
                  />
                ) : null}
                <div className="flex justify-end">
                  <Button type="submit" variant="primary" loading={busy}>
                    Lưu thay đổi
                  </Button>
                </div>
              </div>
            )
          }
        />
      </form>

      <ConfirmDialog
        open={notice !== null}
        onOpenChange={(open) => {
          if (open) return;
          save.reset();
          setNotice(null);
        }}
        title="Lưu thay đổi?"
        description={`Email sẽ được gửi tới ${(notice?.buyers ?? 0).toLocaleString('vi-VN')} Người mua.`}
        confirmLabel="Lưu và gửi email"
        confirmVariant="primary-on-light"
        onConfirm={() => {
          if (notice) save.mutate(notice.input);
        }}
        pending={save.isPending}
        failureTitle="Chưa lưu được thông tin"
        failure={dialogFailure}
      />
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Ẩn / Hiện lại / Kết thúc
// ---------------------------------------------------------------------------------------------------------------

type StatusAction = 'hide' | 'unhide' | 'end';

const ACTIONS: Record<StatusAction, { call: typeof hideEvent; done: string }> = {
  hide: { call: hideEvent, done: 'Đã ẩn Sự kiện. Link vẫn mở được nhưng không nhận Đơn mới.' },
  unhide: { call: unhideEvent, done: 'Đã hiện lại Sự kiện.' },
  end: { call: endEvent, done: 'Đã kết thúc Sự kiện.' },
};

/**
 * Trạng thái đã đổi ở server (người khác vừa bấm, đã tự kết thúc…): không báo lỗi tại chỗ, tải lại Sự kiện.
 * `EVENT_NOT_STARTED` không thuộc nhóm này (tải lại không đổi gì, vd. đồng hồ máy khách lệch): báo lỗi tại chỗ.
 */
const STALE_CODES = [ErrorCode.EVENT_STATUS_CONFLICT, ErrorCode.EVENT_ALREADY_ENDED];
const isStale = (error: unknown) => STALE_CODES.some((code) => hasErrorCode(error, code));

/** Hậu quả của "Kết thúc" (E3-2, C2): cạnh nút và trong `Dialog`. */
const END_HINT = 'Kết thúc sớm: ngừng nhận Đơn và Vé hết hiệu lực ngay, không mở lại được.';
const END_CONSEQUENCES =
  'Ngừng nhận Đơn ngay, không mở lại được. Từ lúc này Vé hết hiệu lực: không check-in được, CTV hết quyền, Vé rời “Vé của tôi” và link chia sẻ Vé ngừng hoạt động.';
/** Còn Đơn có link thanh toán chưa hết hạn: Người mua vẫn chuyển được tiền, khoản đó không thành Vé. */
const pendingPaymentsNotice = (orders: number) =>
  `Còn ${orders.toLocaleString('vi-VN')} Đơn đang chờ thanh toán. Người mua đang ở trang thanh toán vẫn có thể chuyển tiền trong tối đa ${PAYMENT_LINK_MINUTES} phút; khoản đó không thành Vé và bạn sẽ phải hoàn tay.`;

/**
 * `titleId`: id của tiêu đề "Trạng thái bán" (`tabIndex={-1}`): đích focus khi khu "Hủy Sự kiện" bị gỡ sau lệnh hủy
 * (Story 7.1), vì khu này luôn còn trong tab.
 */
function StatusActions({ orgId, event, titleId }: { orgId: string; event: EventDetail; titleId: string }) {
  const goToLogin = useGoToLogin();
  const cache = useEventSaved(orgId);
  const reasonId = useId();
  /** `Dialog` "Kết thúc" đang mở, kèm số Đơn đang chờ thanh toán đếm ngay trước khi mở. */
  const [confirmEnd, setConfirmEnd] = useState<{ pendingOrders: number } | null>(null);

  const change = useMutation({
    mutationFn: (action: StatusAction) => ACTIONS[action].call(orgId, event.id),
    onSuccess: (saved, action) => {
      cache.saved(saved);
      setConfirmEnd(null);
      toast.success(ACTIONS[action].done);
    },
    onError: (error) => {
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) goToLogin();
      else if (isStale(error)) {
        setConfirmEnd(null);
        toast.info(EVENT_STATUS_STALE_MESSAGE);
        cache.reload(event.id);
      } else if (isLockError(error)) {
        // Sự kiện hay BTC vừa bị khóa: câu của api, các nút chuyển tắt khi Sự kiện tải lại.
        setConfirmEnd(null);
        toast.info(messageOf(error));
        cache.reload(event.id);
      }
    },
  });

  // Đếm Đơn đang chờ thanh toán trước khi mở `Dialog` "Kết thúc" (E3-2).
  const count = useMutation({
    mutationFn: () => fetchEventPendingPaymentCount(orgId, event.id),
    onSuccess: ({ orders }) => setConfirmEnd({ pendingOrders: orders }),
    onError: (error) => {
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) goToLogin();
    },
  });
  const busy = change.isPending || count.isPending;

  const failure =
    change.error && !isStale(change.error) && !isLockError(change.error) && !handledElsewhere(change.error)
      ? change.error
      : null;
  const countFailure = count.error && !handledElsewhere(count.error) ? count.error : null;
  const pending = change.isPending ? change.variables : null;
  /** Sự kiện hay BTC bị khóa (Story 7.4-b): Ẩn, Hiện lại, Kết thúc tắt kèm lý do. Đã hủy không tới nhánh có nút. */
  const lockReason = lockReasonOf(eventFreezeOf(event));
  /** Ẩn / Hiện lại: lỗi đếm của lần bấm "Kết thúc" trước đó không còn đúng chỗ. */
  const changeStatus = (action: 'hide' | 'unhide') => {
    if (busy || lockReason) return;
    count.reset();
    change.mutate(action);
  };

  const now = Date.now();
  const ended = isEventEnded(event, now);
  const started = new Date(event.startsAt).getTime() <= now;
  const onSale = event.status === 'published' || event.status === 'hidden';
  /** Lý do tắt "Kết thúc": bị khóa trước, rồi chưa bắt đầu. */
  const endReason =
    lockReason ?? (started ? null : event.status === 'hidden' ? NOT_STARTED_REASON_HIDDEN : NOT_STARTED_REASON);

  let body;
  if (event.status === 'draft' && lockReason) {
    // BTC bị khóa (Story 7.4-b): không mời mở bán; wizard chỉ đọc.
    body = (
      <p className="text-body text-muted-foreground" data-slot="event-setup-locked">
        {lockReason}{' '}
        <Link href={eventPath(orgId, event.id, 'thiet-lap')} className="text-brand-text underline-offset-4 hover:underline">
          Xem thiết lập
        </Link>
      </p>
    );
  } else if (event.status === 'draft') {
    body = (
      <p className="text-body text-muted-foreground">
        Sự kiện chưa mở bán.{' '}
        <Link href={eventPath(orgId, event.id, 'thiet-lap')} className="text-brand-text underline-offset-4 hover:underline">
          Tiếp tục thiết lập
        </Link>{' '}
        để mở bán; sau đó mới Ẩn hoặc Kết thúc được.
      </p>
    );
  } else if (event.status === 'cancelled') {
    body = <p className="text-body text-muted-foreground">Sự kiện đã hủy, không đổi trạng thái được nữa.</p>;
  } else if (onSale && ended) {
    body = (
      <p className="text-body tabular-nums" data-slot="event-ended-at">
        Đã kết thúc lúc {formatEventDateTime(event.effectiveEndAt)}. Không nhận Đơn mới.
      </p>
    );
  } else if (onSale) {
    body = (
      <div className="flex flex-col gap-section">
        {event.status === 'hidden' ? (
          <div className="flex flex-col gap-stack">
            <p className="text-body">
              Sự kiện đang ẩn: link vẫn mở được, trang hiện “Sự kiện tạm dừng nhận Đơn”.
            </p>
            <ActionWithReason reason={lockReason}>
              {(reasonId) => (
                <Button
                  type="button"
                  variant="secondary"
                  loading={pending === 'unhide'}
                  disabled={lockReason !== null}
                  aria-describedby={reasonId}
                  onClick={() => changeStatus('unhide')}
                >
                  Hiện lại
                </Button>
              )}
            </ActionWithReason>
          </div>
        ) : (
          <div className="flex flex-col gap-stack">
            <p className="text-body">Ẩn để tạm dừng nhận Đơn mới. Link vẫn mở được; hiện lại lúc nào cũng được.</p>
            <ActionWithReason reason={lockReason}>
              {(reasonId) => (
                <Button
                  type="button"
                  variant="secondary"
                  loading={pending === 'hide'}
                  disabled={lockReason !== null}
                  aria-describedby={reasonId}
                  onClick={() => changeStatus('hide')}
                >
                  Ẩn Sự kiện
                </Button>
              )}
            </ActionWithReason>
          </div>
        )}

        <div className="flex flex-col gap-stack">
          <p className="text-body">{END_HINT}</p>
          {endReason ? (
            <p id={reasonId} className="text-body-sm text-muted-foreground">
              {endReason}
            </p>
          ) : null}
          <div>
            <Button
              type="button"
              variant="destructive"
              disabled={endReason !== null}
              aria-describedby={endReason ? reasonId : undefined}
              loading={count.isPending}
              onClick={() => {
                if (busy || endReason) return;
                // Lỗi của Ẩn/Hiện lại trước đó không hiện trong Dialog.
                change.reset();
                count.mutate();
              }}
            >
              Kết thúc
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <section
      aria-labelledby={titleId}
      data-slot="event-status-actions"
      className="flex min-w-0 flex-col gap-stack rounded-xl bg-card p-card-padding shadow-card"
    >
      <h2 id={titleId} tabIndex={-1} className="text-title">
        Trạng thái bán
      </h2>
      {body}
      {failure && !confirmEnd ? (
        <StatusBanner tone="danger" title="Chưa đổi được trạng thái" description={messageOf(failure)} />
      ) : null}
      {countFailure && !confirmEnd ? (
        <StatusBanner tone="danger" title="Chưa kết thúc được" description={messageOf(countFailure)} />
      ) : null}

      <ConfirmDialog
        open={confirmEnd !== null}
        onOpenChange={(open) => {
          if (open) return;
          change.reset();
          setConfirmEnd(null);
        }}
        title="Kết thúc Sự kiện?"
        descriptionAsChild
        description={
          <div className="flex flex-col gap-2 wrap-break-word" data-slot="end-event-consequences">
            <p>{END_CONSEQUENCES}</p>
            {confirmEnd && confirmEnd.pendingOrders > 0 ? (
              <p data-slot="end-event-pending-payments">{pendingPaymentsNotice(confirmEnd.pendingOrders)}</p>
            ) : null}
          </div>
        }
        confirmLabel="Kết thúc"
        onConfirm={() => change.mutate('end')}
        // Dialog che các nút khác, nên đang chạy chỉ có thể là "Kết thúc".
        pending={change.isPending}
        failureTitle="Chưa kết thúc được"
        failure={failure && messageOf(failure)}
      />
    </section>
  );
}

/**
 * Tab "Cài đặt": thông tin Sự kiện, trạng thái bán, kết nối Google Sheets (Story 6.4) và khu "Hủy Sự kiện" (Story 7.1,
 * chỉ khi Sự kiện `published`/`hidden`, kể cả đã quá giờ kết thúc). Khối theo quyền (Story 10.4, `view.blocks` của
 * `eventViewOf`): thông tin và Google Sheets cho người có Sửa Sự kiện; trạng thái bán (Ẩn, Hiện lại, Kết thúc) và Hủy cho
 * người có Vòng đời Sự kiện; chọn tài khoản nhận tiền chỉ Owner (người khác chỉ thấy một dòng chỉ đọc khi Sự kiện đã chọn
 * tài khoản riêng). Sự kiện nháp: người có Vòng đời mà không có Sửa Sự kiện (không vào được trình thiết lập) thấy panel
 * "Mở bán" (điều kiện + nút) ở đây. Khối thiếu quyền không mount (không gọi API của nó).
 */
export function EventSettings({ orgId, event, view }: { orgId: string; event: EventDetail; view: EventView }) {
  const statusTitleId = useId();
  const cancellable = event.status === 'published' || event.status === 'hidden';
  const freeze = eventFreezeOf(event);
  const { blocks } = view;
  return (
    <div className="flex min-w-0 flex-col gap-section" data-slot="event-settings">
      {/*
       * `key` theo lý do đóng băng: Sự kiện thành đã hủy hay bị khóa (tải lại sau 409 hoặc tín hiệu cấp BTC), hoặc được mở
       * khóa, thì nạp lại giá trị server vào form (không giữ chỉnh sửa chưa lưu được).
       */}
      {blocks.info ? <InfoForm key={freeze ?? 'editable'} orgId={orgId} event={event} /> : null}
      {/* "Mở bán" nằm ở trình thiết lập (cần Sửa Sự kiện); người chỉ có Vòng đời mở bán Sự kiện nháp ngay tại đây. */}
      {event.status === 'draft' && blocks.publish && !blocks.setup ? (
        <PublishPanel orgId={orgId} event={event} frozenReason={freeze ? freezeReason(freeze, 'publish') : null} />
      ) : null}
      <EventPayoutAccount orgId={orgId} event={event} canManage={blocks.payout} />
      {blocks.lifecycle ? <StatusActions orgId={orgId} event={event} titleId={statusTitleId} /> : null}
      {blocks.sheets && GOOGLE_SHEETS_SECTION_VISIBLE ? <GoogleSheetsSection orgId={orgId} eventId={event.id} /> : null}
      {blocks.lifecycle && cancellable ? (
        <CancelEventSection
          orgId={orgId}
          event={event}
          focusTargetId={statusTitleId}
          disabledReason={lockReasonOf(freeze)}
        />
      ) : null}
    </div>
  );
}
