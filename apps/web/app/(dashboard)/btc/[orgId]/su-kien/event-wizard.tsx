'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { EventDraftInput, ErrorCode, eventPath, type EventDetail } from '@tickee/contracts';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type RefObject } from 'react';
import { toast } from 'sonner';

import { EventImagePicker } from '@/components/tickee/event-image-picker';
import { StatusBanner } from '@/components/tickee/status-banner';
import { WizardStepper } from '@/components/tickee/wizard-stepper';
import { Button } from '@/components/ui/button';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { createEvent, eventQueryKey, eventsQueryKey, updateEvent } from '@/lib/event/api';
import { eventFreezeOf, freezeReason, isLockError } from '@/lib/event/lock';
import { useEventImage } from '@/lib/event/use-event-image';

import {
  EMPTY_EVENT_INFO,
  EventInfoFields,
  fieldErrorsOf,
  inputOf,
  serverFieldErrors,
  valuesOf,
  type EventInfoErrors,
  type EventInfoField,
  type EventInfoValues,
} from './event-info-form';
import { useEventView } from '@/components/tickee/current-organization';
import { PublishPanel } from './publish-panel';
import { WizardPayoutAccount } from './[eventId]/event-payout-account';
import { PurchaseFormEditor, PurchaseFormReview } from './purchase-form-editor';
import { ReadOnlyPurchaseForm } from './read-only-purchase-form';
import { TicketTypesEditor } from './ticket-types-editor';

/*
 * Wizard tạo/thiết lập Sự kiện (Story 2.7, UX-DR wizard): 4 bước Thông tin → Hạng vé → Form mua → Xem trước & mở bán.
 * Bước 1 là thông tin Sự kiện (`EventInfoFields`, dùng chung với tab "Cài đặt"); bước 2 là trình sửa Hạng vé (Story
 * 2.8, dùng chung với tab "Hạng vé"); bước 3 là trình sửa form mua (Story 2.9, dùng chung với tab "Form mua"); bước 4 hiện mục "Form mua" (cùng phần xem trước) và phần mở
 * bán (Story 2.10, `PublishPanel`: điều kiện còn thiếu kèm lối sửa nhanh về bước 1–2 hoặc trang khác, nút "Mở bán",
 * link công khai sau khi mở bán). "Lưu nháp" có ở mọi bước; "Tiếp" lưu rồi mới sang bước sau; "Quay lại" giữ nguyên dữ
 * liệu đã nhập. Lưu lần đầu (POST) xong thì URL chuyển sang `su-kien/{id}/thiet-lap`, nên mọi
 * lần lưu sau là PATCH, không tạo Sự kiện thứ hai. Giờ nhập luôn hiểu theo giờ Việt Nam (+07:00), không theo máy.
 *
 * Ảnh bìa (Story 4.8-b) ở bước 1: chọn file là upload ngay (presign theo BTC, nên Sự kiện mới chưa có id vẫn upload
 * được); key vào Sự kiện khi lưu. Đang upload thì "Lưu nháp"/"Tiếp" bận, không lưu được.
 *
 * Story 7.4-b: Sự kiện không sửa được (`eventFreezeOf`: đã hủy, Sự kiện bị khóa, BTC bị khóa) → wizard chỉ đọc: mỗi bước
 * nêu lý do (bước 1 ô chỉ đọc, bước 2 Hạng vé chỉ đọc, bước 3 bản xem trước Form mua, bước 4 lý do thay cho "Mở bán"),
 * không có "Lưu nháp", "Tiếp", "Mở bán"; "Quay lại"/"Bước sau" chỉ chuyển bước, không lưu. Tạo Sự kiện mới khi BTC bị
 * khóa → banner câu của api (`409 ORGANIZATION_LOCKED`), không "Thử lại".
 */

export const WIZARD_STEPS = ['Thông tin', 'Hạng vé', 'Form mua', 'Xem trước & mở bán'] as const;
const LAST_STEP = WIZARD_STEPS.length - 1;

type SaveIntent = { next: number; kind: 'draft' | 'next' };

type EventWizardProps = {
  orgId: string;
  /** Sự kiện đã có (trang `thiet-lap`); không có = tạo mới. */
  event?: EventDetail;
  /** Bước mở đầu (0–3), vd. sau "Tiếp" ở bước 1 của Sự kiện mới. */
  initialStep?: number;
  /**
   * Bước do nơi gọi giữ (trang `thiet-lap`, Story 7.4-b): wizard mount lại khi Sự kiện bị khóa/mở khóa mà vẫn ở đúng bước.
   * Không truyền thì wizard tự giữ, bắt đầu từ `initialStep`.
   */
  step?: number;
  onStepChange?: (step: number) => void;
  /** Cờ của nơi gọi: "Mở bán" vừa nhận lỗi khóa, panel bước 4 mount lại nhận focus tiêu đề (`PublishPanel`). */
  publishFocus?: RefObject<boolean>;
};

export function EventWizard({
  orgId,
  event,
  initialStep = 0,
  step: controlledStep,
  onStepChange,
  publishFocus,
}: EventWizardProps) {
  const router = useRouter();
  const goToLogin = useGoToLogin();
  const queryClient = useQueryClient();
  const [ownStep, setOwnStep] = useState(() => Math.min(Math.max(initialStep, 0), event ? LAST_STEP : 0));
  const step = controlledStep ?? ownStep;
  const setStep = onStepChange ?? setOwnStep;
  const [values, setValues] = useState<EventInfoValues>(() => (event ? valuesOf(event) : EMPTY_EVENT_INFO));
  const [errors, setErrors] = useState<EventInfoErrors>({});
  /** Đã tạo Sự kiện và đang chuyển sang `thiet-lap`: giữ spinner, chặn bấm lặp (không POST lần hai). */
  const [leaving, setLeaving] = useState(false);
  const eventId = event?.id;
  const freeze = event ? eventFreezeOf(event) : null;
  // Cùng nguồn với tab Cài đặt: khối `payout` của `eventViewOf` (chỉ Owner). Bước này chỉ có khi Sự kiện đã tạo.
  const canManagePayout = useEventView(eventId ?? '')?.view.blocks.payout ?? false;
  const image = useEventImage({
    orgId,
    initialKey: event?.imageKey ?? null,
    initialUrl: event?.imageUrl ?? null,
    onEdit: () => setErrors((prev) => (prev.imageKey ? { ...prev, imageKey: undefined } : prev)),
  });

  const save = useMutation({
    mutationFn: ({ body }: { body: EventDraftInput; intent: SaveIntent }) =>
      eventId ? updateEvent(orgId, eventId, body) : createEvent(orgId, body),
    onSuccess: (saved, { intent }) => {
      queryClient.setQueryData(eventQueryKey(orgId, saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: eventsQueryKey(orgId) });
      if (intent.kind === 'draft') toast.success('Đã lưu nháp.');
      if (!eventId) {
        // Sự kiện mới: từ đây là trang của Sự kiện đã có, nên lần lưu sau là PATCH.
        setLeaving(true);
        const query = intent.next > 0 ? `?buoc=${intent.next + 1}` : '';
        router.replace(`${eventPath(orgId, saved.id, 'thiet-lap')}${query}`);
        return;
      }
      setStep(intent.next);
    },
    onError: (error) => {
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) goToLogin();
      else if (hasErrorCode(error, ErrorCode.VALIDATION_FAILED)) {
        setErrors(serverFieldErrors(error, values));
        setStep(0);
      }
    },
  });

  const busy = save.isPending || leaving || image.uploading;

  /** Kiểm rồi lưu; thành công thì sang bước `next` (Lưu nháp: ở lại bước hiện tại). Chỉ đọc thì không lưu gì. */
  const submit = (intent: SaveIntent) => {
    if (busy || freeze) return;
    const parsed = EventDraftInput.safeParse(inputOf(values, image.key));
    if (!parsed.success) {
      setErrors(fieldErrorsOf(parsed.error.issues.map((i) => i.path[0]), values));
      setStep(0);
      save.reset();
      return;
    }
    setErrors({});
    save.mutate({ body: parsed.data, intent });
  };

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submit({ next: Math.min(step + 1, LAST_STEP), kind: 'next' });
  };

  const update = (field: EventInfoField, next: string) => {
    setValues((v) => ({ ...v, [field]: next }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  // Lỗi không thuộc trường nào (mạng, 5xx…): banner tại chỗ + "Thử lại". Lỗi trường báo tại ô; lỗi xử lý chung ở nơi khác.
  const failure =
    save.error && !hasErrorCode(save.error, ErrorCode.VALIDATION_FAILED) && !handledElsewhere(save.error)
      ? save.error
      : null;
  /** Gửi lại cũng bị chặn y vậy (Sự kiện hay BTC đang bị khóa): không "Thử lại". */
  const retryable = failure !== null && !isLockError(failure);
  const goToStep = (next: number) => {
    if (!busy) setStep(Math.min(Math.max(next, 0), LAST_STEP));
  };

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-section" data-slot="event-wizard">
      <WizardStepper steps={WIZARD_STEPS} current={step} label="Các bước thiết lập Sự kiện" />

      {step === 0 ? (
        <EventInfoFields
          values={values}
          errors={errors}
          onChange={update}
          readOnly={freeze !== null}
          notice={freeze ? <StatusBanner tone="neutral" title={freezeReason(freeze, 'setup')} /> : null}
          image={
            <EventImagePicker
              {...image.controls}
              error={errors.imageKey ?? image.controls.error}
              readOnly={freeze !== null}
              // Đang lưu hoặc đang chuyển sang `thiet-lap` (remount sẽ bỏ upload dở): không đổi ảnh.
              disabled={save.isPending || leaving}
            />
          }
        />
      ) : step === 1 && event ? (
        <TicketTypesEditor orgId={orgId} event={event} />
      ) : step === 2 && event ? (
        freeze ? (
          <ReadOnlyPurchaseForm orgId={orgId} eventId={event.id} reason={freezeReason(freeze, 'purchase-form')} />
        ) : (
          <PurchaseFormEditor orgId={orgId} eventId={event.id} />
        )
      ) : step === 3 && event ? (
        <div className="flex min-w-0 flex-col gap-section">
          <PurchaseFormReview orgId={orgId} eventId={event.id} />
          {/* Chọn nơi nhận tiền ngay trước khi mở bán (Sự kiện đã khóa thì đổi ở tab Cài đặt). */}
          {freeze ? null : (
            <WizardPayoutAccount
              orgId={orgId}
              event={event}
              canManage={canManagePayout}
            />
          )}
          <PublishPanel
            orgId={orgId}
            event={event}
            frozenReason={freeze ? freezeReason(freeze, 'publish') : null}
            focusOnFrozen={publishFocus}
            onGoToStep={goToStep}
          />
        </div>
      ) : null}

      {failure ? (
        <StatusBanner
          tone="danger"
          title="Chưa lưu được Sự kiện"
          description={messageOf(failure)}
          action={
            retryable ? (
              <Button
                type="button"
                variant="link"
                size="sm"
                onClick={() => {
                  const intent = save.variables?.intent;
                  if (intent) submit(intent);
                }}
              >
                Thử lại
              </Button>
            ) : undefined
          }
        />
      ) : null}

      <div className="flex flex-wrap items-center gap-stack">
        {step > 0 ? (
          <Button type="button" variant="ghost" onClick={() => goToStep(step - 1)}>
            Quay lại
          </Button>
        ) : null}
        {freeze ? (
          // Chỉ đọc: chỉ chuyển bước, không lưu.
          step < LAST_STEP ? (
            <div className="ml-auto">
              <Button type="button" variant="secondary" onClick={() => goToStep(step + 1)}>
                Bước sau
              </Button>
            </div>
          ) : null
        ) : (
          <div className="ml-auto flex flex-wrap items-center justify-end gap-stack">
            <Button
              type="button"
              variant="secondary"
              loading={image.uploading || (busy && save.variables?.intent.kind === 'draft')}
              onClick={() => submit({ next: step, kind: 'draft' })}
            >
              Lưu nháp
            </Button>
            {step < LAST_STEP ? (
              <Button
                type="submit"
                variant="primary"
                loading={image.uploading || (busy && save.variables?.intent.kind === 'next')}
              >
                Tiếp
              </Button>
            ) : null}
          </div>
        )}
      </div>
    </form>
  );
}
