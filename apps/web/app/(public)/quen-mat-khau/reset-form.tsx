'use client';

import { useMutation } from '@tanstack/react-query';
import { EmailAddress, OTP_LENGTH, OtpCode, PASSWORD_RESET_TTL_SECONDS } from '@tickee/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState, type FormEvent } from 'react';

import { FieldError } from '@/components/tickee/field-error';
import { PasswordField } from '@/components/tickee/password-field';
import { PasswordRules } from '@/components/tickee/password-rules';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { confirmPasswordReset, requestPasswordReset } from '@/lib/auth/api';
import {
  isUsernameShaped,
  MEMBER_RESET_MESSAGE,
  resetConfirmFailure,
  resetRequestMessage,
  type ResetConfirmFailure,
} from '@/lib/auth/form-errors';
import { newPasswordPairErrors } from '@/lib/auth/password-rules';
import { LOGIN_PATH } from '@/lib/auth/return-to';

type Step = { kind: 'email' } | { kind: 'code'; email: string; resendAt: number };

const RESET_TTL_MINUTES = Math.ceil(PASSWORD_RESET_TTL_SECONDS / 60);

/** Đích sau khi đặt lại xong: màn đăng nhập với thông báo thành công, giữ `returnTo` nếu có. */
function loginAfterReset(returnTo: string): string {
  const params = new URLSearchParams({ reset: '1' });
  if (returnTo !== '/') params.set('returnTo', returnTo);
  return `${LOGIN_PATH}?${params.toString()}`;
}

function useSecondsUntil(deadline: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  return deadline === null ? 0 : Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** Dòng cho người đăng ký không có email: không tự đặt lại được. */
function NoEmailHelp() {
  return (
    <p className="text-body-sm text-muted-foreground">
      Đăng ký bằng số điện thoại mà không có email? Liên hệ bộ phận hỗ trợ của Tickee để được đặt lại mật khẩu.
    </p>
  );
}

type ResetFormProps = { returnTo: string };

/** Quên mật khẩu: bước 1 email → luôn cùng một xác nhận; bước 2 mã + mật khẩu mới + nhập lại. */
export function ResetForm({ returnTo }: ResetFormProps) {
  const router = useRouter();
  const ids = useId();
  const emailId = `${ids}-email`;
  const codeId = `${ids}-code`;
  const passwordId = `${ids}-password`;
  const repeatId = `${ids}-repeat`;
  const formErrorId = `${ids}-form-error`;

  const [step, setStep] = useState<Step>({ kind: 'email' });
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [codeFailure, setCodeFailure] = useState<ResetConfirmFailure | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [repeatError, setRepeatError] = useState<string | null>(null);

  const secondsLeft = useSecondsUntil(step.kind === 'code' ? step.resendAt : null);

  const send = useMutation({
    mutationFn: (address: string) => requestPasswordReset({ email: address }),
    onSuccess: (data, address) => {
      setStep({ kind: 'code', email: address, resendAt: Date.now() + data.resendAfterSeconds * 1000 });
      setCodeFailure(null);
    },
    onError: (error) => {
      const message = resetRequestMessage(error);
      if (step.kind === 'code') setCodeFailure({ field: null, message });
      else setEmailError(message);
    },
  });

  const confirm = useMutation({
    mutationFn: confirmPasswordReset,
    onSuccess: () => router.replace(loginAfterReset(returnTo)),
    onError: (error) => {
      const failure = resetConfirmFailure(error);
      setCodeFailure(failure);
      if (failure.field === 'code') {
        setCode('');
        document.getElementById(codeId)?.focus();
      }
    },
  });

  const submitEmail = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (send.isPending) return;
    // Tài khoản Thành viên (Story 11.1) không có email, không tự đặt lại mật khẩu: chỉ Owner đặt lại.
    if (isUsernameShaped(email)) {
      setEmailError(MEMBER_RESET_MESSAGE);
      return;
    }
    const parsed = EmailAddress.safeParse(email);
    if (!parsed.success) {
      setEmailError(email.trim() === '' ? 'Nhập email.' : 'Email chưa đúng định dạng.');
      return;
    }
    setEmailError(null);
    send.mutate(parsed.data);
  };

  const submitReset = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step.kind !== 'code' || confirm.isPending || confirm.isSuccess) return;
    const parsedCode = OtpCode.safeParse(code.replace(/\s+/g, ''));
    const pair = newPasswordPairErrors(password, repeat);
    setCodeFailure(parsedCode.success ? null : { field: 'code', message: `Mã gồm ${OTP_LENGTH} số.` });
    setPasswordError(pair.password ?? null);
    setRepeatError(pair.repeat ?? null);
    if (!parsedCode.success) return void document.getElementById(codeId)?.focus();
    if (pair.password) return void document.getElementById(passwordId)?.focus();
    if (pair.repeat) return void document.getElementById(repeatId)?.focus();
    confirm.mutate({ email: step.email, code: parsedCode.data, newPassword: password });
  };

  const resend = () => {
    if (step.kind !== 'code' || send.isPending) return;
    setCodeFailure(null);
    // Xóa mã cũ ngay lúc bấm, không chờ api trả lời: mã người dùng gõ trong lúc chờ không bị xóa mất.
    setCode('');
    send.mutate(step.email);
  };

  const changeEmail = () => {
    setStep({ kind: 'email' });
    setCodeFailure(null);
    setEmailError(null);
    send.reset();
    confirm.reset();
  };

  if (step.kind === 'email') {
    return (
      <div className="flex flex-col gap-section">
        <form method="post" noValidate onSubmit={submitEmail} className="flex flex-col gap-stack">
          <Label htmlFor={emailId}>Email</Label>
          <Input
            id={emailId}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            placeholder="ban@vidu.vn"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (emailError) setEmailError(null);
            }}
            aria-required="true"
            aria-invalid={emailError ? true : undefined}
            aria-describedby={`${emailId}-error`}
          />
          <FieldError id={`${emailId}-error`} message={emailError} />
          <Button type="submit" variant="primary" className="mt-2 w-full" loading={send.isPending}>
            Gửi mã
          </Button>
        </form>
        <NoEmailHelp />
        <Link href={LOGIN_PATH} className="text-label text-brand-text underline underline-offset-4">
          Quay lại đăng nhập
        </Link>
      </div>
    );
  }

  const codeError = codeFailure?.field === 'code' ? codeFailure.message : null;
  const formError = codeFailure && codeFailure.field !== 'code' ? codeFailure.message : null;
  const pending = confirm.isPending || confirm.isSuccess;

  return (
    <div className="flex flex-col gap-section">
      {/* Luôn cùng một câu dù email có tài khoản hay không (không lộ email nào đã đăng ký). */}
      <StatusBanner
        tone="neutral"
        title="Nếu email này có tài khoản, mã đã được gửi"
        description={`Mã gồm ${OTP_LENGTH} số gửi tới ${step.email}, có hiệu lực ${RESET_TTL_MINUTES} phút.`}
      />

      <form method="post" noValidate onSubmit={submitReset} className="flex flex-col gap-section">
        <div className="flex flex-col gap-stack">
          <Label htmlFor={codeId}>Mã {OTP_LENGTH} số</Label>
          <Input
            id={codeId}
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={OTP_LENGTH + 4}
            autoFocus
            placeholder="123456"
            value={code}
            onChange={(event) => {
              setCode(event.target.value);
              if (codeFailure?.field === 'code') setCodeFailure(null);
            }}
            aria-required="true"
            aria-invalid={codeError ? true : undefined}
            aria-describedby={`${codeId}-error`}
            // `otp-input`: một ô kiểu `input`, số `h3` tabular (không tách 6 ô: EXPERIENCE › Open items).
            className="text-h3 tabular-nums tracking-widest"
          />
          <FieldError id={`${codeId}-error`} message={codeError} />
        </div>

        <div className="flex flex-col gap-stack">
          <PasswordField
            id={passwordId}
            name="new-password"
            label="Mật khẩu mới"
            autoComplete="new-password"
            value={password}
            onChange={(value) => {
              setPassword(value);
              if (passwordError) setPasswordError(null);
            }}
            error={passwordError}
            describedBy={`${ids}-rules`}
            readOnly={confirm.isPending}
          />
          <PasswordRules id={`${ids}-rules`} password={password} />
        </div>
        <PasswordField
          id={repeatId}
          name="new-password-repeat"
          label="Nhập lại mật khẩu mới"
          autoComplete="new-password"
          value={repeat}
          onChange={(value) => {
            setRepeat(value);
            if (repeatError) setRepeatError(null);
          }}
          error={repeatError}
          readOnly={confirm.isPending}
        />

        <FieldError id={formErrorId} message={formError} />

        {codeFailure?.newCode ? (
          <Button type="button" variant="secondary" className="w-full" loading={send.isPending} onClick={resend}>
            Gửi mã mới
          </Button>
        ) : null}
        <Button type="submit" variant="primary" className="w-full" loading={pending}>
          Đặt lại mật khẩu
        </Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {secondsLeft > 0 ? (
          <p className="text-body-sm text-muted-foreground tabular-nums" aria-live="off">
            Gửi lại mã sau {secondsLeft} giây
          </p>
        ) : (
          <Button type="button" variant="link" size="sm" onClick={resend} loading={send.isPending}>
            Gửi lại mã
          </Button>
        )}
        <Button type="button" variant="link" size="sm" onClick={changeEmail}>
          Đổi email
        </Button>
      </div>
      <NoEmailHelp />
    </div>
  );
}
