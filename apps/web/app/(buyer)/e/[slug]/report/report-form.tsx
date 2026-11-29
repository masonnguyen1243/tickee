'use client';

import { useMutation } from '@tanstack/react-query';
import {
  ErrorCode,
  EVENT_REPORT_DESCRIPTION_MAX,
  EVENT_REPORT_OTHER_DESCRIPTION_MIN,
  EVENT_REPORT_REASON_LABEL,
  EVENT_REPORT_REASONS,
  eventPagePath,
  EventReportOutcome,
  EventReportReason,
  type EventReportRequest,
} from '@tickee/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

import { FieldError } from '@/components/tickee/field-error';
import { RequiredMark } from '@/components/tickee/purchase-form-preview';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { ApiError } from '@/lib/api/errors';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { LOGIN_PATH, withReturnTo } from '@/lib/auth/return-to';
import { newFunnelId } from '@/lib/event/funnel';
import {
  descriptionLength,
  firstReportError,
  INITIAL_REPORT_VALUES,
  postEventReport,
  REPORT_RESULT_MESSAGE,
  reportErrors,
  reportRequest,
  reportSubmitError,
  type ReportErrors,
  type ReportField,
  type ReportSubmitError,
  type ReportValues,
} from '@/lib/event/report';

const MAX_LABEL = EVENT_REPORT_DESCRIPTION_MAX.toLocaleString('vi-VN');

/** Đường dẫn trường trong `details.issues` của `400 VALIDATION_FAILED`. */
function issuePaths(error: unknown): string[] {
  const issues = ((error as ApiError | null)?.details as { issues?: { path?: unknown }[] } | null)?.issues;
  return Array.isArray(issues) ? issues.map((i) => String(i.path ?? '')) : [];
}

/**
 * Form báo cáo Sự kiện (Story 7.3): chọn một lý do (radio trong `fieldset`/`legend`) và mô tả (tùy chọn; bắt buộc ít
 * nhất 10 ký tự khi chọn "Lý do khác"). Kiểm trước ở trường khi bấm gửi (lỗi thì focus trường lỗi đầu tiên, không gửi),
 * rồi kiểm lại trường đang báo lỗi mỗi lần sửa. Không kiểm khi rời trường: lỗi hiện ra lúc bấm chuột xuống nút gửi sẽ đẩy
 * nút xuống, lần bấm rơi ra ngoài nút. Một `Idempotency-Key` cho mỗi lần mở form: "Thử lại" sau lỗi mạng/5xx gửi lại cùng
 * khóa. Đang gửi thì lý do và mô tả bị khóa (không sửa được, giá trị giữ nguyên). Lỗi gửi giữ nguyên nội dung đã nhập;
 * `429` nêu thời gian chờ, không "Thử lại". Gửi xong thì câu kết quả thay cho form và nhận focus.
 */
export function EventReportForm({ slug }: { slug: string }) {
  const router = useRouter();
  const ids = useId();
  const [idempotencyKey] = useState(newFunnelId);
  const [values, setValues] = useState<ReportValues>(INITIAL_REPORT_VALUES);
  const [errors, setErrors] = useState<ReportErrors>({});
  const [submitError, setSubmitError] = useState<ReportSubmitError | null>(null);
  const [outcome, setOutcome] = useState<EventReportOutcome | null>(null);
  /** Đang chuyển trang (sang đăng nhập, về trang Sự kiện): giữ spinner, chặn bấm lặp. */
  const [leaving, setLeaving] = useState(false);
  const pendingFocus = useRef<ReportField | null>(null);
  const submitErrorRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const reasonId = `${ids}-reason`;
  const descriptionId = `${ids}-description`;

  useEffect(() => {
    if (submitError) submitErrorRef.current?.scrollIntoView({ block: 'nearest' });
  }, [submitError]);

  useEffect(() => {
    if (outcome) resultRef.current?.focus();
  }, [outcome]);

  const onError = (error: unknown) => {
    if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) {
      setLeaving(true);
      router.replace(withReturnTo(LOGIN_PATH, `${window.location.pathname}${window.location.search}`));
      return;
    }
    // 2FA (gửi lại sau khi qua lớp hai) và đồng ý NĐ 13 do `Providers` xử lý.
    if (handledElsewhere(error)) return;
    if (hasErrorCode(error, ErrorCode.EVENT_NOT_FOUND)) {
      setLeaving(true);
      router.replace(eventPagePath(slug));
      return;
    }
    if (hasErrorCode(error, ErrorCode.VALIDATION_FAILED)) {
      // Form đã kiểm trước; api vẫn từ chối một trường thì báo tại trường đó.
      const paths = issuePaths(error);
      const server: ReportErrors = {};
      if (paths.includes('reason')) server.reason = 'Lý do không hợp lệ. Chọn lại lý do.';
      if (paths.includes('description')) server.description = reportErrors(values).description ?? 'Mô tả không hợp lệ.';
      const first = firstReportError(server);
      if (first) {
        pendingFocus.current = first;
        setErrors(server);
        return;
      }
      setSubmitError({ message: messageOf(error), retry: false });
      return;
    }
    setSubmitError(reportSubmitError(error));
  };

  // Xử lý kết quả trên `useMutation` (không trong `mutate(…, {})`): lần gửi lại sau 2FA cũng chạy các callback này.
  const submit = useMutation({
    mutationFn: (body: EventReportRequest) => postEventReport(slug, idempotencyKey, body),
    onSuccess: (result) => setOutcome(result.result),
    onError,
  });
  const busy = submit.isPending || leaving;

  // Chờ hết khóa (lỗi tại trường do api trả về trong lúc còn đang gửi): radio bị khóa không nhận focus.
  useEffect(() => {
    const field = pendingFocus.current;
    if (!field || busy) return;
    pendingFocus.current = null;
    const target =
      field === 'reason'
        ? (document.querySelector<HTMLInputElement>(`#${CSS.escape(reasonId)} input:checked`) ??
          document.querySelector<HTMLInputElement>(`#${CSS.escape(reasonId)} input`))
        : document.getElementById(descriptionId);
    target?.scrollIntoView({ block: 'center' });
    target?.focus({ preventScroll: true });
  }, [errors, busy, reasonId, descriptionId]);

  const send = () => {
    if (busy) return;
    const all = reportErrors(values);
    setErrors(all);
    setSubmitError(null);
    const first = firstReportError(all);
    if (first || values.reason === '') {
      pendingFocus.current = first;
      return;
    }
    submit.mutate(reportRequest({ ...values, reason: values.reason }));
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    send();
  };

  /** Kiểm lại các trường đang báo lỗi theo giá trị mới (sửa trường lỗi, hoặc đổi lý do đổi luật của mô tả). */
  const recheck = (next: ReportValues) =>
    setErrors((prev) => {
      const current = reportErrors(next);
      return { reason: prev.reason && current.reason, description: prev.description && current.description };
    });

  const chooseReason = (reason: EventReportReason) => {
    const next = { ...values, reason };
    setValues(next);
    recheck(next);
  };

  const changeDescription = (description: string) => {
    const next = { ...values, description };
    setValues(next);
    recheck(next);
  };

  if (outcome) {
    return (
      <div
        ref={resultRef}
        tabIndex={-1}
        data-slot="event-report-result"
        data-outcome={outcome}
        className="flex flex-col gap-stack outline-none"
      >
        <StatusBanner
          tone={outcome === EventReportOutcome.CREATED ? 'success' : 'neutral'}
          title={REPORT_RESULT_MESSAGE[outcome]}
        />
        <Button asChild variant="link" size="sm" className="self-start">
          <Link href={eventPagePath(slug)}>Về trang Sự kiện</Link>
        </Button>
      </div>
    );
  }

  const reasonErrorId = `${reasonId}-error`;
  const descriptionHintId = `${descriptionId}-hint`;
  const descriptionErrorId = `${descriptionId}-error`;
  const otherReason = values.reason === EventReportReason.OTHER;

  return (
    <form noValidate onSubmit={onSubmit} aria-label="Báo cáo Sự kiện" data-slot="event-report-form" className="flex flex-col gap-section">
      <section className="flex min-w-0 flex-col gap-section rounded-lg bg-card p-card-padding text-card-foreground shadow-card">
        <p className="text-meta text-muted-foreground">
          Dấu <span className="text-danger-text">*</span> là câu bắt buộc.
        </p>
        {/* Đang gửi: khóa lý do và mô tả (giữ nguyên giá trị) để không có chỉnh sửa nào bị mất khi kết quả thay form. */}
        <fieldset id={reasonId} disabled={busy} className="flex min-w-0 flex-col gap-stack">
          <legend className="mb-stack flex items-start gap-1 text-label">
            <span className="min-w-0 wrap-break-word">Lý do báo cáo</span>
            <RequiredMark />
          </legend>
          <div className="flex min-w-0 flex-col gap-1">
            {EVENT_REPORT_REASONS.map((reason) => (
              <label key={reason} className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 text-body">
                <input
                  type="radio"
                  name={reasonId}
                  value={reason}
                  checked={values.reason === reason}
                  onChange={() => chooseReason(reason)}
                  aria-invalid={errors.reason ? true : undefined}
                  aria-describedby={reasonErrorId}
                  className="size-5 shrink-0"
                />
                <span className="min-w-0 wrap-break-word">{EVENT_REPORT_REASON_LABEL[reason]}</span>
              </label>
            ))}
          </div>
          <FieldError id={reasonErrorId} message={errors.reason} />
        </fieldset>
        <div className="flex min-w-0 flex-col gap-stack" data-slot="event-report-description">
          <Label htmlFor={descriptionId} className="items-start gap-1">
            <span className="min-w-0 wrap-break-word">Mô tả</span>
            {otherReason ? <RequiredMark /> : null}
          </Label>
          <Textarea
            id={descriptionId}
            name="description"
            value={values.description}
            onChange={(event) => changeDescription(event.target.value)}
            readOnly={busy}
            aria-required={otherReason || undefined}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={`${descriptionHintId} ${descriptionErrorId}`}
          />
          <p id={descriptionHintId} className="text-meta text-muted-foreground tabular-nums">
            {otherReason
              ? `Bắt buộc ít nhất ${EVENT_REPORT_OTHER_DESCRIPTION_MIN} ký tự, tối đa ${MAX_LABEL} ký tự`
              : `Không bắt buộc, tối đa ${MAX_LABEL} ký tự`}{' '}
            · {descriptionLength(values.description).toLocaleString('vi-VN')}/{MAX_LABEL}
          </p>
          <FieldError id={descriptionErrorId} message={errors.description} />
        </div>
      </section>
      {submitError ? (
        <div
          ref={submitErrorRef}
          role="alert"
          data-slot="event-report-submit-error"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-danger-subtle p-card-padding text-danger-text"
        >
          <p className="min-w-0 text-label">{submitError.message}</p>
          {submitError.retry ? (
            <Button type="button" variant="secondary" size="sm" loading={busy} onClick={send}>
              Thử lại
            </Button>
          ) : null}
        </div>
      ) : null}
      <Button type="submit" loading={busy} className="w-full sm:w-auto sm:self-start">
        Gửi báo cáo
      </Button>
    </form>
  );
}
