'use client';

import { useMutation } from '@tanstack/react-query';
import { ErrorCode, type ReauthScope } from '@tickee/contracts';
import { useId, useState, useSyncExternalStore, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { hasErrorCode } from '@/lib/auth/api';
import { reauthMessage } from '@/lib/auth/form-errors';
import {
  currentReauthPrompt,
  requestReauth,
  settleReauthPrompt,
  subscribeReauthPrompt,
} from '@/lib/auth/reauth';

import { PasswordField } from './password-field';

/** Form của một yêu cầu xác nhận (dựng lại mỗi yêu cầu): một ô mật khẩu. Báo lỗi tại ô; chỉ khi mật khẩu sai mới xóa ô để nhập lại. */
function ReauthForm({ promptId, scope }: { promptId: number; scope?: ReauthScope }) {
  const ids = useId();
  const passwordId = `${ids}-password`;
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const confirm = useMutation({
    mutationFn: (value: string) => requestReauth(value, scope),
    onSuccess: ({ reauthToken }) => settleReauthPrompt(promptId, reauthToken),
    onError: (err) => {
      // Chỉ xóa ô khi mật khẩu sai; khóa (REAUTH_LOCKED), lỗi mạng hay lỗi khác giữ nguyên.
      if (hasErrorCode(err, ErrorCode.INVALID_CREDENTIALS)) setPassword('');
      setError(reauthMessage(err));
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (confirm.isPending || confirm.isSuccess) return;
    if (password === '') {
      setError('Nhập mật khẩu.');
      return;
    }
    setError(null);
    confirm.mutate(password);
  };

  return (
    <form method="post" noValidate data-slot="reauth-password" onSubmit={submit} className="flex flex-col gap-stack">
      <PasswordField
        id={passwordId}
        name="password"
        label="Mật khẩu"
        autoComplete="current-password"
        autoFocus
        value={password}
        onChange={(value) => {
          setPassword(value);
          if (error) setError(null);
        }}
        error={error}
        readOnly={confirm.isPending}
      />
      <DialogFooter>
        <Button type="submit" className="w-full" loading={confirm.isPending || confirm.isSuccess}>
          Xác nhận
        </Button>
        <Button type="button" variant="secondary" className="w-full" onClick={() => settleReauthPrompt(promptId, null)}>
          Hủy
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Dialog "Xác nhận để tiếp tục" (Story 2.13), gắn một lần trong `Providers`: mở khi `withReauth` gặp `REAUTH_REQUIRED`.
 * Một ô mật khẩu. Lỗi báo tại ô, dialog vẫn mở. Đúng → thao tác dở tự chạy lại; đóng (Hủy, Esc, nút đóng) → thao tác
 * không chạy.
 */
export function ReauthDialog() {
  const prompt = useSyncExternalStore(subscribeReauthPrompt, currentReauthPrompt, () => null);
  return (
    <Dialog
      open={prompt !== null}
      onOpenChange={(open) => {
        if (!open && prompt) settleReauthPrompt(prompt.id, null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Xác nhận để tiếp tục</DialogTitle>
          <DialogDescription>Đây là thao tác quan trọng. Nhập mật khẩu của bạn để xác nhận lại.</DialogDescription>
        </DialogHeader>
        {/* Dựng lại form mỗi yêu cầu để không giữ mật khẩu/lỗi của lần trước. */}
        {prompt ? <ReauthForm key={prompt.id} promptId={prompt.id} scope={prompt.scope} /> : null}
      </DialogContent>
    </Dialog>
  );
}
