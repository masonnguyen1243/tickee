'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ErrorCode, parseSignInIdentifier } from '@tickee/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';

import { FieldError } from '@/components/tickee/field-error';
import { PasswordField } from '@/components/tickee/password-field';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { hasErrorCode, signIn } from '@/lib/auth/api';
import { signInMessage } from '@/lib/auth/form-errors';
import {
  CONSENT_PATH,
  DEFAULT_RETURN_TO,
  FORGOT_PASSWORD_PATH,
  REGISTER_PATH,
  withReturnTo,
} from '@/lib/auth/return-to';
import { landingAfterSignIn } from '@/lib/organizer/landing';

type LoginFormProps = {
  /** Đích sau đăng nhập, đã qua `safeReturnTo`. */
  returnTo: string;
  /** Vừa đặt lại mật khẩu xong (từ màn quên mật khẩu): hiện thông báo thành công. */
  passwordWasReset?: boolean;
};

/** Màn đăng nhập: số điện thoại hoặc email + mật khẩu. Mọi thất bại danh tính là một câu chung. */
export function LoginForm({ returnTo, passwordWasReset = false }: LoginFormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const ids = useId();
  const identifierId = `${ids}-identifier`;
  const passwordId = `${ids}-password`;
  const formErrorId = `${ids}-form-error`;

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [identifierError, setIdentifierError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const signInMutation = useMutation({
    mutationFn: signIn,
    onSuccess: async ({ consentRequired }) => {
      // Có thể vừa đổi tài khoản trong cùng tab (không đăng xuất): bỏ mọi dữ liệu của phiên trước (BTC của tài khoản cũ,
      // xem trước lời mời…), tải lại các query đang hiện (`me`, danh sách BTC ở header) rồi mới điều hướng. Không dùng
      // `clear()` như đăng xuất: header không unmount khi `returnTo` cùng layout nên sẽ không tải lại `me`.
      await queryClient.resetQueries();
      if (consentRequired) {
        router.replace(withReturnTo(CONSENT_PATH, returnTo));
        return;
      }
      // Không kèm `returnTo`: người được mời vào Sự kiện (không là Owner của BTC nào) tới trang đích `/btc` (Story 10.4).
      router.replace(returnTo === DEFAULT_RETURN_TO ? await landingAfterSignIn(queryClient) : returnTo);
    },
    onError: (error) => {
      // Chỉ xóa ô khi mật khẩu sai; lỗi mạng, khóa hay lỗi khác giữ nguyên để người dùng thử lại không phải gõ lại.
      if (hasErrorCode(error, ErrorCode.INVALID_CREDENTIALS)) setPassword('');
      setFormError(signInMessage(error));
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (signInMutation.isPending || signInMutation.isSuccess) return;
    const parsed = parseSignInIdentifier(identifier.trim());
    const missingIdentifier = identifier.trim() === '';
    const idError = parsed
      ? null
      : missingIdentifier
        ? 'Nhập số điện thoại hoặc email.'
        : 'Số điện thoại hoặc email chưa đúng định dạng.';
    const pwError = password === '' ? 'Nhập mật khẩu.' : null;
    setIdentifierError(idError);
    setPasswordError(pwError);
    setFormError(null);
    if (!parsed || pwError) {
      document.getElementById(idError ? identifierId : passwordId)?.focus();
      return;
    }
    signInMutation.mutate({ identifier: parsed.value, password });
  };

  const pending = signInMutation.isPending || signInMutation.isSuccess;

  return (
    <div className="flex flex-col gap-section">
      {passwordWasReset ? (
        <StatusBanner
          tone="success"
          title="Đã đặt lại mật khẩu"
          description="Đăng nhập bằng mật khẩu mới của bạn."
        />
      ) : null}

      <form method="post" noValidate onSubmit={submit} className="flex flex-col gap-section">
        <div className="flex flex-col gap-stack">
          <Label htmlFor={identifierId}>Số điện thoại hoặc email</Label>
          <Input
            id={identifierId}
            name="identifier"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            placeholder="0901 234 567 hoặc ban@vidu.vn"
            value={identifier}
            onChange={(event) => {
              setIdentifier(event.target.value);
              if (identifierError) setIdentifierError(null);
              if (formError) setFormError(null);
            }}
            aria-required="true"
            aria-invalid={identifierError || formError ? true : undefined}
            aria-describedby={`${identifierId}-error ${formError ? formErrorId : ''}`.trim()}
          />
          <FieldError id={`${identifierId}-error`} message={identifierError} />
        </div>

        <PasswordField
          id={passwordId}
          name="password"
          label="Mật khẩu"
          autoComplete="current-password"
          value={password}
          onChange={(value) => {
            setPassword(value);
            if (passwordError) setPasswordError(null);
            if (formError) setFormError(null);
          }}
          error={passwordError}
          describedBy={formError ? formErrorId : undefined}
          readOnly={signInMutation.isPending}
        />

        <FieldError id={formErrorId} message={formError} />

        <Button type="submit" className="w-full" loading={pending}>
          Đăng nhập
        </Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Link
          href={withReturnTo(FORGOT_PASSWORD_PATH, returnTo)}
          className="text-label text-brand-text underline underline-offset-4"
        >
          Quên mật khẩu
        </Link>
        <p className="text-meta text-muted-foreground">
          Chưa có tài khoản?{' '}
          <Link href={REGISTER_PATH} className="text-label text-brand-text underline underline-offset-4">
            Đăng ký
          </Link>
        </p>
      </div>
    </div>
  );
}
