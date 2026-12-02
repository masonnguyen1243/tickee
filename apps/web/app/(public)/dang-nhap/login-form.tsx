'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { EmailAddress, ErrorCode, OTP_LENGTH } from '@tickee/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

import { FieldError } from '@/components/tickee/field-error';
import { OtpInput } from '@/components/tickee/otp-input';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError } from '@/lib/api/errors';
import { messageOf } from '@/lib/api/message-of';
import {
  hasErrorCode,
  remainingAttempts,
  retryAfterHours,
  retryAfterMinutes,
  sendOtp,
  verifyOtp,
} from '@/lib/auth/api';
import { CONSENT_PATH, withReturnTo } from '@/lib/auth/return-to';

type Step = { kind: 'email' } | { kind: 'code'; email: string; resendAt: number };

/** Lỗi hiển thị cạnh ô nhập; `newCode` = kèm nút "Gửi mã mới". */
type FieldFailure = { message: string; newCode?: boolean };

function rateLimitedMessage(error: ApiError): string {
  return `Bạn đã yêu cầu quá nhiều mã. Thử lại sau ${retryAfterMinutes(error)} phút.`;
}

/** Khóa theo ngày: không kèm "Gửi mã mới" vì gửi cũng bị khóa. */
function lockedMessage(error: ApiError): string {
  return `Bạn đã nhập sai quá nhiều lần. Thử lại sau ${retryAfterHours(error)} giờ.`;
}

function sendErrorOf(error: unknown): FieldFailure {
  if (hasErrorCode(error, ErrorCode.OTP_LOCKED)) return { message: lockedMessage(error) };
  if (hasErrorCode(error, ErrorCode.OTP_RATE_LIMITED)) return { message: rateLimitedMessage(error) };
  if (hasErrorCode(error, ErrorCode.VALIDATION_FAILED)) return { message: 'Email chưa đúng định dạng.' };
  return { message: messageOf(error) };
}

function verifyErrorOf(error: unknown): FieldFailure {
  if (hasErrorCode(error, ErrorCode.OTP_LOCKED)) return { message: lockedMessage(error) };
  if (hasErrorCode(error, ErrorCode.OTP_INVALID)) {
    const left = remainingAttempts(error);
    return { message: left === null ? 'Mã chưa đúng.' : `Mã chưa đúng, còn ${left} lần` };
  }
  if (hasErrorCode(error, ErrorCode.OTP_EXPIRED)) return { message: 'Mã đã hết hạn', newCode: true };
  if (hasErrorCode(error, ErrorCode.OTP_ATTEMPTS_EXCEEDED)) return { message: 'Mã đã hết hiệu lực', newCode: true };
  if (hasErrorCode(error, ErrorCode.VALIDATION_FAILED)) return { message: `Mã gồm ${OTP_LENGTH} số.` };
  return { message: messageOf(error) };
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

type LoginFormProps = {
  /** Đích sau đăng nhập, đã qua `safeReturnTo`. */
  returnTo: string;
};

/** Màn đăng nhập bằng OTP email, bước email → bước mã. */
export function LoginForm({ returnTo }: LoginFormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const ids = useId();
  const emailId = `${ids}-email`;
  const emailErrorId = `${ids}-email-error`;
  const codeLabelId = `${ids}-code-label`;
  const codeErrorId = `${ids}-code-error`;

  const [step, setStep] = useState<Step>({ kind: 'email' });
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<FieldFailure | null>(null);
  const [codeError, setCodeError] = useState<FieldFailure | null>(null);
  const [partialCode, setPartialCode] = useState('');
  const [otpKey, setOtpKey] = useState(0);
  const lastSubmitted = useRef<string | null>(null);

  const secondsLeft = useSecondsUntil(step.kind === 'code' ? step.resendAt : null);

  const send = useMutation({
    mutationFn: (address: string) => sendOtp({ email: address }),
    onSuccess: (data, address) => {
      setStep({ kind: 'code', email: address, resendAt: Date.now() + data.resendAfterSeconds * 1000 });
      setCodeError(null);
      setPartialCode('');
      lastSubmitted.current = null;
      setOtpKey((k) => k + 1);
    },
    onError: (error) => {
      if (step.kind === 'code') setCodeError(sendErrorOf(error));
      else setEmailError(sendErrorOf(error));
    },
  });

  const verify = useMutation({
    mutationFn: (code: string) => verifyOtp({ email: step.kind === 'code' ? step.email : email, otp: code }),
    onSuccess: async ({ consentRequired }) => {
      // Có thể vừa đổi tài khoản trong cùng tab (không đăng xuất): bỏ mọi dữ liệu của phiên trước (BTC của tài khoản cũ,
      // xem trước lời mời…), tải lại các query đang hiện (`me`, danh sách BTC ở header) rồi mới điều hướng. Không dùng
      // `clear()` như đăng xuất: header không unmount khi `returnTo` cùng layout nên sẽ không tải lại `me`.
      await queryClient.resetQueries();
      router.replace(consentRequired ? withReturnTo(CONSENT_PATH, returnTo) : returnTo);
    },
    onError: (error) => {
      setCodeError(verifyErrorOf(error));
      setPartialCode('');
      lastSubmitted.current = null;
      setOtpKey((k) => k + 1);
    },
  });

  const submitEmail = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (send.isPending) return;
    const parsed = EmailAddress.safeParse(email);
    if (!parsed.success) {
      setEmailError({ message: 'Email chưa đúng định dạng.' });
      return;
    }
    setEmailError(null);
    send.mutate(parsed.data);
  };

  const submitCode = (code: string) => {
    if (verify.isPending || verify.isSuccess || code === lastSubmitted.current) return;
    if (code.length !== OTP_LENGTH) {
      setCodeError({ message: `Nhập đủ ${OTP_LENGTH} số của mã.` });
      return;
    }
    lastSubmitted.current = code;
    setCodeError(null);
    verify.mutate(code);
  };

  const resend = () => {
    if (step.kind !== 'code' || send.isPending) return;
    setCodeError(null);
    send.mutate(step.email);
  };

  const changeEmail = () => {
    setStep({ kind: 'email' });
    setCodeError(null);
    setEmailError(null);
    send.reset();
    verify.reset();
  };

  if (step.kind === 'email') {
    return (
      <div className="flex flex-col gap-section">
        <form noValidate onSubmit={submitEmail} className="flex flex-col gap-stack">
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
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailErrorId}
          />
          <FieldError id={emailErrorId} message={emailError?.message} />
          <Button type="submit" className="mt-2 w-full" loading={send.isPending}>
            Gửi mã
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-section">
      <p role="status" className="text-body">
        Mã đã gửi tới <span className="font-bold break-all">{step.email}</span>
      </p>

      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submitCode(partialCode);
        }}
        className="flex flex-col gap-stack"
      >
        <p id={codeLabelId} className="text-label">
          Mã đăng nhập {OTP_LENGTH} số
        </p>
        <OtpInput
          key={otpKey}
          length={OTP_LENGTH}
          idPrefix={`${ids}-otp`}
          labelledBy={codeLabelId}
          describedBy={codeErrorId}
          invalid={codeError !== null}
          readOnly={verify.isPending}
          autoFocus
          onChange={setPartialCode}
          onComplete={submitCode}
        />
        <FieldError id={codeErrorId} message={codeError?.message} />
        {codeError?.newCode ? (
          <Button type="button" variant="secondary" className="w-full" loading={send.isPending} onClick={resend}>
            Gửi mã mới
          </Button>
        ) : (
          <Button type="submit" className="mt-2 w-full" loading={verify.isPending || verify.isSuccess}>
            Xác nhận
          </Button>
        )}
      </form>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {secondsLeft > 0 ? (
          <p className="text-meta text-muted-foreground tabular-nums" aria-live="off">
            Gửi lại mã sau {secondsLeft} giây
          </p>
        ) : (
          <Button type="button" variant="link" size="sm" onClick={resend} disabled={send.isPending}>
            Gửi lại mã
          </Button>
        )}
        <Button type="button" variant="link" size="sm" onClick={changeEmail}>
          Đổi email
        </Button>
      </div>
    </div>
  );
}
