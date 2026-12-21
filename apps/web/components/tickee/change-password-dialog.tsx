'use client';

import { useMutation } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { changePassword } from '@/lib/auth/api';
import { changePasswordFailure } from '@/lib/auth/form-errors';
import { newPasswordPairErrors } from '@/lib/auth/password-rules';

import { FieldError } from './field-error';
import { PasswordField } from './password-field';
import { PasswordRules } from './password-rules';

function ChangePasswordForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const ids = useId();
  const currentId = `${ids}-current`;
  const newId = `${ids}-new`;
  const repeatId = `${ids}-repeat`;
  const formErrorId = `${ids}-form-error`;
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [errors, setErrors] = useState<{ current?: string; next?: string; repeat?: string; form?: string }>({});

  const change = useMutation({
    mutationFn: changePassword,
    onSuccess: () => {
      toast.success('Đã đổi mật khẩu.');
      onDone();
    },
    onError: (error) => {
      const failure = changePasswordFailure(error);
      if (failure.field === 'current') {
        setCurrent('');
        setErrors({ current: failure.message });
        document.getElementById(currentId)?.focus();
      } else {
        setErrors({ form: failure.message });
      }
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (change.isPending || change.isSuccess) return;
    const found: typeof errors = {};
    if (current === '') found.current = 'Nhập mật khẩu hiện tại.';
    const pair = newPasswordPairErrors(next, repeat);
    if (pair.password) found.next = pair.password;
    if (pair.repeat) found.repeat = pair.repeat;
    setErrors(found);
    const first = found.current ? currentId : found.next ? newId : found.repeat ? repeatId : null;
    if (first) return void document.getElementById(first)?.focus();
    change.mutate({ currentPassword: current, newPassword: next });
  };

  const clear = (key: 'current' | 'next' | 'repeat') => () =>
    setErrors((e) => (e[key] || e.form ? { ...e, [key]: undefined, form: undefined } : e));

  return (
    <form method="post" noValidate onSubmit={submit} data-slot="change-password" className="flex flex-col gap-stack">
      <PasswordField
        id={currentId}
        name="current-password"
        label="Mật khẩu hiện tại"
        autoComplete="current-password"
        autoFocus
        value={current}
        onChange={(v) => {
          setCurrent(v);
          clear('current')();
        }}
        error={errors.current}
        readOnly={change.isPending}
      />
      <PasswordField
        id={newId}
        name="new-password"
        label="Mật khẩu mới"
        autoComplete="new-password"
        value={next}
        onChange={(v) => {
          setNext(v);
          clear('next')();
        }}
        error={errors.next}
        describedBy={`${ids}-rules`}
        readOnly={change.isPending}
      />
      <PasswordRules id={`${ids}-rules`} password={next} />
      <PasswordField
        id={repeatId}
        name="new-password-repeat"
        label="Nhập lại mật khẩu mới"
        autoComplete="new-password"
        value={repeat}
        onChange={(v) => {
          setRepeat(v);
          clear('repeat')();
        }}
        error={errors.repeat}
        readOnly={change.isPending}
      />
      <FieldError id={formErrorId} message={errors.form} />
      <DialogFooter>
        <Button type="submit" variant="primary" className="w-full" loading={change.isPending || change.isSuccess}>
          Đổi mật khẩu
        </Button>
        <Button type="button" variant="secondary" className="w-full" onClick={onCancel}>
          Hủy
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Dialog "Đổi mật khẩu" mở từ menu tài khoản: mật khẩu hiện tại, mật khẩu mới (quy tắc hiện sẵn) và nhập lại. Sai mật
 * khẩu hiện tại báo tại ô; thành công đóng dialog và báo bằng toast (api hủy các phiên khác, phiên này giữ nguyên).
 * Form dựng lại mỗi lần mở để không giữ mật khẩu của lần trước.
 */
export function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Đổi mật khẩu</DialogTitle>
          <DialogDescription>Các thiết bị khác đang đăng nhập sẽ bị đăng xuất.</DialogDescription>
        </DialogHeader>
        {open ? <ChangePasswordForm onDone={() => onOpenChange(false)} onCancel={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}
