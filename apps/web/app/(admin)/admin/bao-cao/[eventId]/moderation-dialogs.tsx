'use client';

import { ModerationTarget, type ModeratedEvent, type ModeratedOrganization } from '@tickee/contracts';
import { useId, useState, type ComponentProps } from 'react';

import { ConfirmDialog } from '@/components/tickee/confirm-dialog';
import { FieldError } from '@/components/tickee/field-error';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  ALREADY_LOCKED,
  CLOSE_REPORTS_FAILURE_TITLE,
  closeReportsConsequence,
  lockConsequence,
  lockReasonError,
  lockReasonHint,
  MODERATION_FAILURE_TITLE,
  UNLOCK_CONSEQUENCE,
  unlockTitle,
} from '@/lib/admin/moderation';

/*
 * Ba `Dialog` của trang chi tiết nhóm báo cáo (Story 7.4-b): khóa (chọn Sự kiện hay BTC, lý do bắt buộc, "Khóa" là
 * `button-destructive`), mở khóa (lý do bắt buộc) và "Đánh dấu đã xử lý" (nêu số báo cáo sẽ đóng). Lý do kiểm ở máy khách
 * theo `LOCK_REASON_MIN`/`LOCK_REASON_MAX` sau `trim`: bộ đếm, lỗi tại ô sau khi đã gõ hoặc rời ô, nút xác nhận tắt khi
 * sai (nối dòng gợi ý bằng `aria-describedby`). Lỗi mạng/5xx hiện trong `Dialog` (nội dung giữ nguyên) kèm "Thử lại" gửi
 * lại như nút xác nhận. Gọi api, khóa idempotency và toast ở `EventReportDetail`; nơi gọi đổi `key` mỗi lần mở để ô lý
 * do và lựa chọn bắt đầu lại từ đầu.
 */

type DialogBaseProps = {
  open: boolean;
  /** Đang gửi: nút xác nhận quay spinner, `Dialog` không đóng được, ô nhập khóa lại. */
  pending: boolean;
  /** Câu lỗi của lần gửi gần nhất (mạng, 5xx); `null` thì không có banner. */
  failure: string | null;
  onClose: () => void;
  onCloseAutoFocus?: ComponentProps<typeof ConfirmDialog>['onCloseAutoFocus'];
};

/** "Thử lại" trong banner lỗi: nút `submit` của form `Dialog`, gửi lại như nút xác nhận (cùng khóa idempotency). */
const retryAction = (
  <Button type="submit" variant="link" size="sm">
    Thử lại
  </Button>
);

/** Ô "Lý do" kèm bộ đếm; lỗi tại ô chỉ hiện sau khi đã gõ hoặc rời ô. */
function ReasonField({
  reason,
  onChange,
  disabled,
  hintId,
}: {
  reason: string;
  onChange: (reason: string) => void;
  disabled: boolean;
  /** Id dòng gợi ý (nơi gọi nối vào nút xác nhận khi lý do chưa hợp lệ). */
  hintId: string;
}) {
  const ids = useId();
  const inputId = `${ids}-reason`;
  const errorId = `${ids}-reason-error`;
  const [touched, setTouched] = useState(false);
  const error = lockReasonError(reason);
  const shown = touched ? error : null;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={inputId}>Lý do</Label>
      <Textarea
        id={inputId}
        name="reason"
        data-slot="moderation-reason"
        rows={4}
        value={reason}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.value);
          setTouched(true);
        }}
        onBlur={() => setTouched(true)}
        aria-invalid={shown ? true : undefined}
        aria-describedby={`${hintId} ${errorId}`}
      />
      <p id={hintId} data-slot="moderation-reason-hint" className="text-meta text-muted-foreground tabular-nums">
        {lockReasonHint(reason)}
      </p>
      <FieldError id={errorId} message={shown} />
    </div>
  );
}

/**
 * `Dialog` khóa: chọn khóa Sự kiện hay BTC (radio trong `fieldset`; đối tượng đã bị khóa thì lựa chọn đó tắt kèm "Đang bị
 * khóa", mặc định chọn đối tượng còn khóa được), hậu quả theo đối tượng đang chọn, lý do bắt buộc.
 */
export function LockDialog({
  event,
  organization,
  onConfirm,
  ...props
}: DialogBaseProps & {
  event: ModeratedEvent;
  organization: ModeratedOrganization;
  onConfirm: (target: ModerationTarget, reason: string) => void;
}) {
  const ids = useId();
  const hintId = `${ids}-hint`;
  const [target, setTarget] = useState<ModerationTarget>(() =>
    event.lock ? ModerationTarget.ORGANIZATION : ModerationTarget.EVENT,
  );
  const [reason, setReason] = useState('');
  const options = [
    { value: ModerationTarget.EVENT, label: `Sự kiện “${event.name}”`, locked: event.lock !== null },
    { value: ModerationTarget.ORGANIZATION, label: `BTC “${organization.name}”`, locked: organization.lock !== null },
  ];
  const lockedId = (value: ModerationTarget) => `${ids}-${value}-locked`;
  const targetLocked = options.find((o) => o.value === target)?.locked ?? true;
  const reasonInvalid = lockReasonError(reason) !== null;
  // Nút tắt nêu đúng lý do: đối tượng đang chọn vừa bị khóa (dữ liệu tải lại nền) → dòng "Đang bị khóa" của nó; lý do
  // chưa hợp lệ → dòng gợi ý kèm bộ đếm.
  const disabledReasonId = targetLocked ? lockedId(target) : reasonInvalid ? hintId : undefined;

  return (
    <ConfirmDialog
      open={props.open}
      onOpenChange={(next) => !next && props.onClose()}
      title="Khóa Sự kiện hoặc BTC?"
      description={lockConsequence(target, organization.name)}
      descriptionClassName="wrap-break-word"
      asForm
      confirmLabel="Khóa"
      confirmDisabled={targetLocked || reasonInvalid}
      confirmDescribedBy={disabledReasonId}
      onConfirm={() => onConfirm(target, reason)}
      pending={props.pending}
      failureTitle={MODERATION_FAILURE_TITLE.lock}
      failure={props.failure}
      failureAction={retryAction}
      onCloseAutoFocus={props.onCloseAutoFocus}
    >
      <fieldset disabled={props.pending} className="flex min-w-0 flex-col gap-1" data-slot="lock-target">
        <legend className="mb-2 text-label">Khóa</legend>
        {options.map((option) => {
          const optionLockedId = lockedId(option.value);
          return (
            <label
              key={option.value}
              className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 text-body has-disabled:cursor-not-allowed"
            >
              <input
                type="radio"
                name={`${ids}-target`}
                value={option.value}
                checked={target === option.value}
                disabled={option.locked}
                onChange={() => setTarget(option.value)}
                aria-describedby={option.locked ? optionLockedId : undefined}
                className="size-5 shrink-0"
              />
              <span className="flex min-w-0 flex-col">
                <span className="wrap-break-word">{option.label}</span>
                {option.locked ? (
                  <span id={optionLockedId} className="text-meta text-muted-foreground">
                    {ALREADY_LOCKED}
                  </span>
                ) : null}
              </span>
            </label>
          );
        })}
      </fieldset>
      <ReasonField reason={reason} onChange={setReason} disabled={props.pending} hintId={hintId} />
    </ConfirmDialog>
  );
}

/** `Dialog` mở khóa Sự kiện hay BTC (đối tượng do nút mở quyết): hậu quả, lý do bắt buộc. */
export function UnlockDialog({
  target,
  onConfirm,
  ...props
}: DialogBaseProps & { target: ModerationTarget; onConfirm: (reason: string) => void }) {
  const hintId = `${useId()}-hint`;
  const [reason, setReason] = useState('');
  const invalid = lockReasonError(reason) !== null;
  return (
    <ConfirmDialog
      open={props.open}
      onOpenChange={(next) => !next && props.onClose()}
      title={unlockTitle(target)}
      description={UNLOCK_CONSEQUENCE}
      asForm
      confirmLabel="Mở khóa"
      confirmVariant="primary-on-light"
      confirmDisabled={invalid}
      confirmDescribedBy={invalid ? hintId : undefined}
      onConfirm={() => onConfirm(reason)}
      pending={props.pending}
      failureTitle={MODERATION_FAILURE_TITLE.unlock}
      failure={props.failure}
      failureAction={retryAction}
      onCloseAutoFocus={props.onCloseAutoFocus}
    >
      <ReasonField reason={reason} onChange={setReason} disabled={props.pending} hintId={hintId} />
    </ConfirmDialog>
  );
}

/** `Dialog` "Đánh dấu đã xử lý": nêu số báo cáo đang mở sẽ đóng. */
export function CloseReportsDialog({
  openCount,
  onConfirm,
  ...props
}: DialogBaseProps & { openCount: number; onConfirm: () => void }) {
  return (
    <ConfirmDialog
      open={props.open}
      onOpenChange={(next) => !next && props.onClose()}
      title="Đánh dấu đã xử lý?"
      description={closeReportsConsequence(openCount)}
      descriptionClassName="wrap-break-word"
      asForm
      confirmLabel="Đánh dấu đã xử lý"
      confirmVariant="primary-on-light"
      onConfirm={onConfirm}
      pending={props.pending}
      failureTitle={CLOSE_REPORTS_FAILURE_TITLE}
      failure={props.failure}
      failureAction={retryAction}
      onCloseAutoFocus={props.onCloseAutoFocus}
    />
  );
}
