'use client';

import { useMutation } from '@tanstack/react-query';
import type { MemberAccountSummary } from '@tickee/contracts';
import { useId, useRef, useState, type FormEvent, type RefObject } from 'react';

import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { newPasswordError } from '@/lib/auth/password-rules';
import { forgetGroupGrant, groupReauthToken, isReauthRequired } from '@/lib/auth/reauth';
import {
  isMemberAccountGone,
  MEMBER_ACCOUNTS_REAUTH_SCOPE,
  resetFailureMessage,
  resetMemberAccountPassword,
} from '@/lib/organizer/member-accounts';

import { CredentialResult } from './credential-result';
import { NewPasswordInput } from './member-account-form';
import { ReauthStep } from '@/components/tickee/reauth-step';

export const SIGNED_OUT_EVERYWHERE = 'Người này đã bị đăng xuất ở mọi thiết bị.';

type ResetPasswordDialogProps = {
  orgId: string;
  /** Tài khoản đang đặt lại; `null` = đóng. */
  account: MemberAccountSummary | null;
  onClose: () => void;
  onChanged: () => void;
  /** `404 MEMBER_ACCOUNT_NOT_FOUND` (tài khoản đã bị xóa ở nơi khác): nơi gọi đóng hộp thoại và tải lại danh sách. */
  onGone: () => void;
  onCloseAutoFocus?: (event: Event) => void;
};

/**
 * "Đặt lại mật khẩu" (Story 11.2): ô mật khẩu mới + "Tạo mật khẩu" (cùng luật như `member-account-form`); xác nhận lại
 * và kết quả là các bước trong cùng `Dialog`; bước kết quả dùng cùng mẫu sao chép, kèm "Người này đã bị đăng xuất ở mọi
 * thiết bị."
 */
export function ResetPasswordDialog({ orgId, account, onClose, onChanged, onGone, onCloseAutoFocus }: ResetPasswordDialogProps) {
  const closeGuard = useRef<() => boolean>(() => true);
  return (
    <Dialog
      open={account !== null}
      onOpenChange={(open) => {
        if (!open && closeGuard.current()) onClose();
      }}
    >
      <DialogContent data-slot="reset-password-dialog" onCloseAutoFocus={onCloseAutoFocus}>
        {account ? (
          <ResetFlow
            key={account.id}
            orgId={orgId}
            account={account}
            onClose={onClose}
            onChanged={onChanged}
            onGone={onGone}
            closeGuard={closeGuard}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ResetFlow({
  orgId,
  account,
  onClose,
  onChanged,
  onGone,
  closeGuard,
}: {
  orgId: string;
  account: MemberAccountSummary;
  onClose: () => void;
  onChanged: () => void;
  onGone: () => void;
  closeGuard: RefObject<() => boolean>;
}) {
  const ids = useId();
  const [step, setStep] = useState<'form' | 'reauth' | 'result'>('form');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [warned, setWarned] = useState(false);

  closeGuard.current = () => {
    // Đang gửi: không đóng (Esc/bấm ra ngoài) — đóng giữa chừng thì mất mật khẩu mới vừa đặt.
    if (reset.isPending) return false;
    if (step !== 'result' || copied || warned) return true;
    setWarned(true);
    return false;
  };

  const reset = useMutation({
    mutationFn: ({ value, token }: { value: string; token?: string }) =>
      resetMemberAccountPassword(orgId, account.id, { password: value }, token),
    onSuccess: (_data, { value }) => {
      setDone(value);
      setStep('result');
      onChanged();
    },
    onError: (err) => {
      if (isReauthRequired(err)) {
        forgetGroupGrant(MEMBER_ACCOUNTS_REAUTH_SCOPE);
        setStep('reauth');
        return;
      }
      if (isMemberAccountGone(err)) {
        onGone();
        return;
      }
      setStep('form');
      setFailure(resetFailureMessage(err));
    },
  });

  const send = (token = groupReauthToken(MEMBER_ACCOUNTS_REAUTH_SCOPE)) => {
    setFailure(null);
    reset.mutate({ value: password, token });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (reset.isPending) return;
    const problem = newPasswordError(password);
    setError(problem);
    if (problem) {
      document.getElementById(`${ids}-password`)?.focus();
      return;
    }
    send();
  };

  if (step === 'result' && done !== null) {
    return (
      <CredentialResult
        title={`Đã đặt lại mật khẩu cho ${account.username}`}
        username={account.username}
        password={done}
        note={SIGNED_OUT_EVERYWHERE}
        onCopied={() => setCopied(true)}
        warnUncopied={warned && !copied}
        onDone={onClose}
      />
    );
  }

  if (step === 'reauth') {
    return <ReauthStep pending={reset.isPending} onBack={() => setStep('form')} onConfirmed={(token) => send(token)} />;
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Đặt lại mật khẩu</DialogTitle>
        <DialogDescription>
          Đặt mật khẩu mới cho {account.displayName} (<span className="font-mono break-all">{account.username}</span>).
        </DialogDescription>
      </DialogHeader>
      <form method="post" noValidate onSubmit={submit} className="flex min-w-0 flex-col gap-stack">
        <NewPasswordInput
          id={`${ids}-password`}
          label="Mật khẩu mới"
          value={password}
          onChange={(value) => {
            setPassword(value);
            if (error) setError(null);
          }}
          error={error}
          readOnly={reset.isPending}
        />
        {failure ? <StatusBanner tone="danger" title={failure} /> : null}
        <DialogFooter>
          <Button type="submit" className="w-full" loading={reset.isPending}>
            Đặt lại mật khẩu
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
