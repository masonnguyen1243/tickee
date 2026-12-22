import type { ComponentProps } from 'react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import { FieldError } from './field-error';

type TextFieldProps = Omit<ComponentProps<typeof Input>, 'id' | 'value' | 'onChange'> & {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Dòng gợi ý dưới nhãn, trước ô nhập. */
  hint?: string;
  error?: string | null;
};

/**
 * Ô nhập một dòng của các form tài khoản: nhãn, gợi ý tùy chọn, lỗi gắn bằng `aria-describedby` (`${id}-error`).
 * Các thuộc tính còn lại (`type`, `autoComplete`, `readOnly`…) chuyển thẳng cho `Input`.
 */
export function TextField({ id, label, value, onChange, hint, error, ...props }: TextFieldProps) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-stack">
      <Label htmlFor={id}>{label}</Label>
      {hint ? (
        <p id={hintId} className="text-body-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${hint ? `${hintId} ` : ''}${errorId}`}
        {...props}
      />
      <FieldError id={errorId} message={error} />
    </div>
  );
}
