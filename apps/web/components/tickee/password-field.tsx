'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import { FieldError } from './field-error';

type PasswordFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** `current-password` (đăng nhập, xác nhận lại, mật khẩu hiện tại) hoặc `new-password` (đặt mới). */
  autoComplete: 'current-password' | 'new-password';
  name?: string;
  error?: string | null;
  /** Id các phần tử mô tả thêm (vd. danh sách quy tắc), nối trước id của lỗi. */
  describedBy?: string;
  autoFocus?: boolean;
  /** Tắt khi đang gửi để không sửa giữa chừng. */
  readOnly?: boolean;
  /**
   * Hiện chữ mặc định (Owner đặt mật khẩu cho Tài khoản Thành viên, Story 11.2): nút có tên cố định "Hiện mật khẩu" kèm
   * `aria-pressed` theo trạng thái.
   */
  visibleByDefault?: boolean;
};

/**
 * Ô mật khẩu có nút hiện/ẩn (tên truy cập đổi theo trạng thái: "Hiện mật khẩu"/"Ẩn mật khẩu"; không dùng `aria-pressed` cùng lúc để khỏi đọc hai lần). Lỗi gắn bằng
 * `aria-describedby` (`${id}-error`). Mặc định ẩn (`visibleByDefault`: hiện, nút dùng `aria-pressed`); nút không lấy focus khỏi ô khi bấm bằng chuột.
 */
export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  name,
  error,
  describedBy,
  autoFocus,
  readOnly,
  visibleByDefault = false,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(visibleByDefault);
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-stack">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={autoFocus}
          readOnly={readOnly}
          value={value}
          onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value)}
          aria-required="true"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy ? `${describedBy} ${errorId}` : errorId}
          className="pr-12"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={visibleByDefault ? 'Hiện mật khẩu' : visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          aria-pressed={visibleByDefault ? visible : undefined}
          onClick={() => setVisible((v) => !v)}
          className="absolute top-1/2 right-1 -translate-y-1/2"
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </Button>
      </div>
      <FieldError id={errorId} message={error} />
    </div>
  );
}
