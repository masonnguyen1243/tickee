'use client';

import { useMutation } from '@tanstack/react-query';
import { ErrorCode } from '@tickee/contracts';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

import { PasswordField } from '@/components/tickee/password-field';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { hasErrorCode } from '@/lib/auth/api';
import { reauthMessage } from '@/lib/auth/form-errors';
import { requestReauth } from '@/lib/auth/reauth';
import { MEMBER_ACCOUNTS_REAUTH_SCOPE } from '@/lib/organizer/member-accounts';

export const REAUTH_STEP_TITLE = 'Nhập mật khẩu để tiếp tục';

type ReauthStepProps = {
  /** Xác nhận xong: grant nhóm đã được nhớ; nơi gọi chạy lại thao tác với `token`. */
  onConfirmed: (token: string) => void;
  /** "Quay lại" về form, dữ liệu giữ nguyên. */
  onBack: () => void;
  /** Thao tác đang chạy lại sau khi xác nhận. */
  pending: boolean;
};

/**
 * Bước xác nhận lại trong cùng `Dialog` của thao tác nhóm Tài khoản Thành viên (Story 11.2, EXPERIENCE.md hàng
 * `REAUTH_REQUIRED`): ô "Mật khẩu của bạn", "Xác nhận" và "Quay lại"; tiêu đề nhận focus. Xin grant nhóm
 * (`member_accounts`) nên thao tác nhóm kế tiếp trong 5 phút không hỏi lại. Dùng chung ở trang Thành viên cấp BTC (tạo,
 * đặt lại mật khẩu) và tab Thành viên của Sự kiện (gán, "Sửa quyền" ngoài Soát vé, Story 11.3).
 */
export function ReauthStep({ onConfirmed, onBack, pending }: ReauthStepProps) {
  const ids = useId();
  const passwordId = `${ids}-password`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => titleRef.current?.focus(), []);

  const confirm = useMutation({
    mutationFn: (value: string) => requestReauth(value, MEMBER_ACCOUNTS_REAUTH_SCOPE),
    onSuccess: ({ reauthToken }) => onConfirmed(reauthToken),
    onError: (err) => {
      if (hasErrorCode(err, ErrorCode.INVALID_CREDENTIALS)) setPassword('');
      setError(reauthMessage(err));
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (confirm.isPending || pending) return;
    if (password === '') {
      setError('Nhập mật khẩu.');
      return;
    }
    setError(null);
    confirm.mutate(password);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle ref={titleRef} tabIndex={-1} className="outline-none">
          {REAUTH_STEP_TITLE}
        </DialogTitle>
        <DialogDescription>Thao tác này mở thêm quyền truy cập. Nhập mật khẩu của bạn để xác nhận lại.</DialogDescription>
      </DialogHeader>
      <form method="post" noValidate data-slot="member-reauth" onSubmit={submit} className="flex flex-col gap-stack">
        <PasswordField
          id={passwordId}
          name="current-password"
          label="Mật khẩu của bạn"
          autoComplete="current-password"
          value={password}
          onChange={(value) => {
            setPassword(value);
            if (error) setError(null);
          }}
          error={error}
          readOnly={confirm.isPending || pending}
        />
        <DialogFooter>
          <Button type="submit" className="w-full" loading={confirm.isPending || pending}>
            Xác nhận
          </Button>
          <Button type="button" variant="secondary" className="w-full" onClick={onBack} disabled={pending}>
            Quay lại
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
