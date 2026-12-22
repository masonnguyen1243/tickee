'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ErrorCode,
  EventOrderLimitInput,
  MAX_TICKETS_PER_ORDER_DEFAULT,
  MAX_TICKETS_PER_ORDER_MAX,
  MAX_TICKETS_PER_ORDER_MIN,
  type EventDetail,
} from '@tickee/contracts';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { toast } from 'sonner';

import { FieldError } from '@/components/tickee/field-error';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { eventQueryKey, updateOrderLimit } from '@/lib/event/api';
import { readOnlyReasonOf } from '@/lib/event/lock';

import { parseWholeNumber } from './ticket-type-dialogs';

const ORDER_LIMIT_MESSAGE = `Nhập số nguyên từ ${MAX_TICKETS_PER_ORDER_MIN} đến ${MAX_TICKETS_PER_ORDER_MAX}.`;

/**
 * Ô "Giới hạn Vé/Đơn" (không phải `<form>`: trong wizard nó nằm trong form của wizard). Enter trong ô thì lưu ô này,
 * không gửi form wizard. Rời ô (blur) với giá trị hợp lệ khác giá trị đã lưu cũng lưu, nên bấm "Tiếp"/"Lưu nháp"/"Quay
 * lại" của wizard ngay sau khi gõ không làm mất giá trị. Sự kiện không sửa được (`readOnlyReasonOf`: đã hủy, Story 7.1;
 * Sự kiện hoặc BTC bị khóa, Story 7.4-b): ô và nút "Lưu" tắt, lý do dưới nút (nối bằng `aria-describedby`); banner lỗi
 * của lần lưu trước (vd. 409 `EVENT_CANCELLED`/`EVENT_LOCKED` trên trang cũ) vẫn giữ câu của api.
 */
export function OrderLimitField({ orgId, event }: { orgId: string; event: EventDetail }) {
  const readOnlyReason = readOnlyReasonOf(event, 'order-limit');
  const readOnly = readOnlyReason !== null;
  const ids = useId();
  const inputId = `${ids}-limit`;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const reasonId = `${inputId}-reason`;
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const [value, setValue] = useState(String(event.maxTicketsPerOrder));
  const [error, setError] = useState<string | undefined>();
  /** Giá trị đã lưu gần nhất: không gửi lại khi không đổi (vd. blur ngay trước khi bấm "Lưu"). */
  const lastSaved = useRef(event.maxTicketsPerOrder);
  // Vừa thành chỉ đọc (Sự kiện đã hủy hay bị khóa, tải lại sau 409 hoặc tín hiệu): ô tắt hiện giá trị của server, không
  // giữ số chưa lưu được.
  const [shownReadOnly, setShownReadOnly] = useState(readOnly);
  if (readOnly !== shownReadOnly) {
    setShownReadOnly(readOnly);
    if (readOnly) {
      setValue(String(event.maxTicketsPerOrder));
      setError(undefined);
    }
  }

  const save = useMutation({
    mutationFn: (maxTicketsPerOrder: number) => updateOrderLimit(orgId, event.id, { maxTicketsPerOrder }),
    onSuccess: (saved) => {
      lastSaved.current = saved.maxTicketsPerOrder;
      queryClient.setQueryData(eventQueryKey(orgId, saved.id), saved);
      setValue(String(saved.maxTicketsPerOrder));
      toast.success('Đã lưu giới hạn Vé/Đơn.');
    },
    onError: (err) => {
      if (hasErrorCode(err, ErrorCode.UNAUTHENTICATED)) goToLogin();
      else if (hasErrorCode(err, ErrorCode.VALIDATION_FAILED)) setError(ORDER_LIMIT_MESSAGE);
    },
  });

  const submit = () => {
    if (save.isPending || readOnly) return;
    const parsed = EventOrderLimitInput.safeParse({ maxTicketsPerOrder: parseWholeNumber(value) });
    if (!parsed.success) {
      setError(ORDER_LIMIT_MESSAGE);
      save.reset();
      return;
    }
    setError(undefined);
    if (parsed.data.maxTicketsPerOrder === lastSaved.current) return;
    save.mutate(parsed.data.maxTicketsPerOrder);
  };

  /** Rời ô: chỉ lưu khi hợp lệ và khác giá trị đã lưu; giá trị sai để "Lưu"/Enter báo lỗi. */
  const onBlur = () => {
    if (save.isPending || readOnly) return;
    const parsed = EventOrderLimitInput.safeParse({ maxTicketsPerOrder: parseWholeNumber(value) });
    if (!parsed.success || parsed.data.maxTicketsPerOrder === lastSaved.current) return;
    setError(undefined);
    save.mutate(parsed.data.maxTicketsPerOrder);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    submit();
  };

  const failure =
    save.error && !handledElsewhere(save.error) && !hasErrorCode(save.error, ErrorCode.VALIDATION_FAILED)
      ? save.error
      : null;

  return (
    <section
      aria-labelledby={`${ids}-title`}
      data-slot="order-limit"
      className="flex min-w-0 flex-col gap-stack rounded-xl bg-card p-card-padding shadow-card"
    >
      <h3 id={`${ids}-title`} className="text-title">
        Giới hạn Vé/Đơn
      </h3>
      <Label htmlFor={inputId}>Số Vé tối đa mỗi Đơn</Label>
      <div className="flex min-w-0 items-start gap-stack">
        <Input
          id={inputId}
          name="maxTicketsPerOrder"
          inputMode="numeric"
          autoComplete="off"
          className="w-24 tabular-nums"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError(undefined);
          }}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
          disabled={readOnly}
          aria-invalid={error ? true : undefined}
          aria-describedby={readOnly ? `${hintId} ${reasonId} ${errorId}` : `${hintId} ${errorId}`}
        />
        <div className="flex min-w-0 flex-col items-start gap-1">
          <Button
            type="button"
            variant="secondary"
            loading={save.isPending}
            disabled={readOnly}
            aria-describedby={readOnly ? reasonId : undefined}
            onClick={submit}
          >
            Lưu
          </Button>
          {readOnly ? (
            <p id={reasonId} data-slot="order-limit-read-only" className="text-body-sm text-muted-foreground">
              {readOnlyReason}
            </p>
          ) : null}
        </div>
      </div>
      <p id={hintId} className="text-body-sm text-muted-foreground">
        Từ {MAX_TICKETS_PER_ORDER_MIN} đến {MAX_TICKETS_PER_ORDER_MAX} Vé, mặc định {MAX_TICKETS_PER_ORDER_DEFAULT}.
      </p>
      <FieldError id={errorId} message={error} />
      {failure ? <StatusBanner tone="danger" title="Chưa lưu được" description={messageOf(failure)} /> : null}
    </section>
  );
}
