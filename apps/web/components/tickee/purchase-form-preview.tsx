import {
  BUYER_AGE_MAX,
  BUYER_AGE_MIN,
  BUYER_GENDER_CHOICES,
  BUYER_GENDER_LABEL,
  type FormQuestion,
} from '@tickee/contracts';
import { useId } from 'react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/*
 * Form mua vé như Người mua sẽ thấy ở Checkout (FR-9): năm trường mặc định cố định (Họ tên, Số điện thoại, Email, Giới
 * tính, Tuổi; cùng nhãn, gợi ý và thứ tự với `checkout-order-form.tsx`) rồi câu hỏi riêng theo thứ tự. Bản này chỉ để xem
 * (trình sửa form và bước 4 của wizard): không nhận chuột, không chọn chữ, không vào thứ tự Tab, ô nền `muted`.
 */

/**
 * Trường mặc định của mọi form mua: cố định, không lưu cùng câu hỏi riêng, BTC không sửa được. `summary` là dòng phụ ở
 * danh sách "Trường mặc định" của trình sửa; `note` là gợi ý Người mua thấy dưới ô (như Checkout: ví dụ số điện thoại,
 * câu về email nhận vé). Ô Họ tên, Số điện thoại, Email ở Checkout không có placeholder.
 */
export const PURCHASE_FORM_DEFAULT_FIELDS = [
  { key: 'name', kind: 'text', label: 'Họ tên', summary: 'Bắt buộc', note: null, placeholder: '' },
  {
    key: 'phone',
    kind: 'text',
    label: 'Số điện thoại',
    summary: 'Bắt buộc',
    note: 'vd. 0912 345 678',
    placeholder: '',
  },
  {
    key: 'email',
    kind: 'text',
    label: 'Email',
    summary: 'Bắt buộc · Vé và Mã QR vé gửi về email này',
    note: 'Vé và Mã QR vé sẽ gửi về email này.',
    placeholder: '',
  },
  {
    key: 'gender',
    kind: 'gender',
    label: 'Giới tính',
    summary: `Bắt buộc · ${BUYER_GENDER_CHOICES.map((choice) => BUYER_GENDER_LABEL[choice]).join(' hoặc ')}`,
    note: null,
    placeholder: '',
  },
  {
    key: 'age',
    kind: 'age',
    label: 'Tuổi',
    summary: `Bắt buộc · từ ${BUYER_AGE_MIN} đến ${BUYER_AGE_MAX}`,
    note: null,
    placeholder: `${BUYER_AGE_MIN}–${BUYER_AGE_MAX}`,
  },
] as const;

/** Dấu `*` của câu bắt buộc; trình đọc màn hình đọc "bắt buộc". */
export function RequiredMark() {
  return (
    <>
      <span aria-hidden="true" className="text-danger-text">
        *
      </span>
      <span className="sr-only">(bắt buộc)</span>
    </>
  );
}

function FieldLabel({ htmlFor, label, required }: { htmlFor?: string; label: string; required: boolean }) {
  const content = (
    <>
      <span className="min-w-0 wrap-break-word">{label}</span>
      {required ? <RequiredMark /> : null}
    </>
  );
  return htmlFor ? (
    <Label htmlFor={htmlFor} className="items-start gap-1">
      {content}
    </Label>
  ) : (
    content
  );
}

function TextField({
  id,
  label,
  required,
  note,
  placeholder,
  narrow = false,
}: {
  id: string;
  label: string;
  required: boolean;
  note: string | null;
  placeholder: string;
  /** Ô hẹp như ô Tuổi ở Checkout. */
  narrow?: boolean;
}) {
  const noteId = `${id}-note`;
  return (
    <div className="flex min-w-0 flex-col gap-stack" data-slot="purchase-form-field">
      <FieldLabel htmlFor={id} label={label} required={required} />
      {/* Chỉ xem trước: không là điểm dừng Tab, Enter không gửi form bao ngoài (vd. form của wizard). */}
      <Input
        id={id}
        readOnly
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.preventDefault();
        }}
        placeholder={placeholder}
        aria-required={required || undefined}
        aria-describedby={note ? noteId : undefined}
        className={cn('bg-muted', narrow && 'max-w-32')}
      />
      {/* Gợi ý nằm dưới ô, như ở Checkout. */}
      {note ? (
        <p id={noteId} className="text-body-sm text-muted-foreground">
          {note}
        </p>
      ) : null}
    </div>
  );
}

function ChoiceField({ id, question }: { id: string; question: FormQuestion }) {
  return (
    // Bắt buộc báo bằng `*` + "(bắt buộc)" trong `legend` (`aria-required` không hợp lệ trên `fieldset`).
    <fieldset className="flex min-w-0 flex-col gap-stack" data-slot="purchase-form-field">
      <legend className="mb-stack flex items-start gap-1 text-label">
        <FieldLabel label={question.label} required={question.required} />
      </legend>
      <div className="flex min-w-0 flex-col gap-2">
        {question.options.map((option) => (
          <label key={option.id} className="flex min-h-11 min-w-0 items-center gap-3 text-body">
            {/* `radio-filter` › Xem trước: viền `input-border` nền `sunken`, nhãn không mờ (`globals.css`). */}
            <input type="radio" name={id} value={option.id} disabled className="radio-filter" />
            <span className="min-w-0 wrap-break-word">{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Ô Giới tính như ở Checkout (Nam, Nữ xếp ngang), radio tắt. */
function GenderField({ id, label }: { id: string; label: string }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-stack" data-slot="purchase-form-field">
      <legend className="mb-stack flex items-start gap-1 text-label">
        <FieldLabel label={label} required />
      </legend>
      <div className="flex min-w-0 flex-wrap gap-x-6 gap-y-1">
        {BUYER_GENDER_CHOICES.map((choice) => (
          <label key={choice} className="flex min-h-11 min-w-0 items-center gap-3 text-body">
            <input type="radio" name={id} value={choice} disabled className="radio-filter" />
            <span>{BUYER_GENDER_LABEL[choice]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Form mua (chỉ để xem): trường mặc định rồi `questions` theo thứ tự đã nhận. */
export function PurchaseFormPreview({
  questions,
  className,
}: {
  questions: readonly FormQuestion[];
  className?: string;
}) {
  const ids = useId();
  return (
    <div
      data-slot="purchase-form-preview"
      role="group"
      aria-label="Xem trước form mua (chỉ để xem, không nhập được)"
      // Chỉ để xem: không hover, không bấm, không đặt con trỏ, không chọn chữ. Bàn phím đã bị loại ở từng ô (`tabIndex`
      // −1, radio `disabled`).
      className={cn('pointer-events-none flex min-w-0 flex-col gap-section select-none', className)}
    >
      <p className="text-body-sm text-muted-foreground">
        Phần này chỉ để xem, không nhập được. Dấu <span className="text-danger-text">*</span> là câu bắt buộc.
      </p>
      {PURCHASE_FORM_DEFAULT_FIELDS.map((field) =>
        field.kind === 'gender' ? (
          <GenderField key={field.key} id={`${ids}-${field.key}`} label={field.label} />
        ) : (
          <TextField
            key={field.key}
            id={`${ids}-${field.key}`}
            label={field.label}
            required
            note={field.note}
            placeholder={field.placeholder}
            narrow={field.kind === 'age'}
          />
        ),
      )}
      {questions.map((question) =>
        question.kind === 'choice' ? (
          <ChoiceField key={question.id} id={`${ids}-${question.id}`} question={question} />
        ) : (
          <TextField
            key={question.id}
            id={`${ids}-${question.id}`}
            label={question.label}
            required={question.required}
            note={null}
            placeholder="Câu trả lời"
          />
        ),
      )}
    </div>
  );
}
