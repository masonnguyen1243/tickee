'use client';

import { useMutation } from '@tanstack/react-query';
import {
  ContactEmail,
  ContactPhone,
  EmailInUseDetails,
  ErrorCode,
  INVITED_NAME_MAX,
  type RegisterInvitedRequest,
  type RegisterInvitedResponse,
} from '@tickee/contracts';
import Link from 'next/link';
import { useId, useState, type FormEvent } from 'react';

import { FieldError } from '@/components/tickee/field-error';
import { PasswordField } from '@/components/tickee/password-field';
import { PasswordRules } from '@/components/tickee/password-rules';
import { StatusBanner } from '@/components/tickee/status-banner';
import { TextField } from '@/components/tickee/text-field';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { hasErrorCode, registerInvited } from '@/lib/auth/api';
import { registerFailure, serverIssueFields } from '@/lib/auth/form-errors';
import { newPasswordPairErrors } from '@/lib/auth/password-rules';
import { FORGOT_PASSWORD_PATH, LOGIN_PATH, withReturnTo } from '@/lib/auth/return-to';

/** Lời mời Admin: email lấy từ lời mời (đã che), không cho nhập. Lời mời CTV: email tùy chọn. */
export type InvitedRegisterMode =
  | { kind: 'admin'; token: string; maskedEmail: string }
  | { kind: 'checker'; token: string };

type FieldKey = 'name' | 'phone' | 'email' | 'password' | 'repeat' | 'consent';
type Errors = Partial<Record<FieldKey, string>>;

const FIELD_ORDER: readonly FieldKey[] = ['name', 'phone', 'email', 'password', 'repeat', 'consent'];

const NAME_REQUIRED = 'Nhập họ và tên.';
const PHONE_INVALID = 'Số điện thoại chưa đúng (vd. 0901 234 567 hoặc +84 901 234 567).';
const EMAIL_INVALID = 'Email chưa đúng định dạng.';

/** Gợi ý khi email của lời mời Admin đã có tài khoản (`details.resolution` của `EMAIL_IN_USE`). */
export type EmailInUseResolution = EmailInUseDetails['resolution'];

type Props = {
  mode: InvitedRegisterMode;
  /** Trang lời mời (đường dẫn không kèm token): đích quay về sau khi đăng nhập hay đặt lại mật khẩu. */
  returnTo: string;
  /** Tạo xong (đã có phiên, lời mời đã nhận): `{ organizationId }` hoặc `{ eventId }`. */
  onRegistered: (result: RegisterInvitedResponse) => void;
  /** Lỗi không thuộc ô nào (vd. lời mời hết hạn, mạng): báo cho trang (form vẫn hiện banner). */
  onFailure?: (error: unknown) => void;
  onCancel?: () => void;
};

/**
 * Form tạo tài khoản ngay trên trang lời mời (spec 6.4): họ tên, số điện thoại, mật khẩu, đồng ý chính sách; lời mời
 * Admin hiện email của lời mời ở dạng chỉ đọc, lời mời CTV cho nhập email tùy chọn. Gửi `POST
 * /v1/identity/register-invited`. Email của lời mời Admin đã có tài khoản thì chỉ đường: đăng nhập, hoặc "Quên mật khẩu".
 * Token không bao giờ vào URL hay `returnTo`.
 */
export function InvitedRegisterForm({ mode, returnTo, onRegistered, onFailure, onCancel }: Props) {
  const ids = useId();
  const idOf = (field: FieldKey) => `${ids}-${field}`;
  const [values, setValues] = useState({ name: '', phone: '', email: '', password: '', repeat: '' });
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [resolution, setResolution] = useState<EmailInUseResolution | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  // CTV nhập email đã có tài khoản: chỉ đường đăng nhập (quay lại trang lời mời, token không lên URL).
  const [emailTaken, setEmailTaken] = useState(false);

  const focusFirst = (found: Errors) => {
    const first = FIELD_ORDER.find((f) => found[f]);
    if (first) document.getElementById(idOf(first))?.focus();
  };

  const create = useMutation({
    mutationFn: registerInvited,
    onSuccess: onRegistered,
    onError: (error) => {
      setResolution(null);
      setBanner(null);
      setEmailTaken(false);
      if (hasErrorCode(error, ErrorCode.EMAIL_IN_USE) && mode.kind === 'admin') {
        const parsed = EmailInUseDetails.safeParse(error.details);
        if (parsed.success) {
          setResolution(parsed.data.resolution);
          return;
        }
      }
      if (hasErrorCode(error, ErrorCode.VALIDATION_FAILED)) {
        const found: Errors = {};
        for (const path of serverIssueFields(error)) {
          if (path === 'name') found.name ??= NAME_REQUIRED;
          else if (path === 'phone') found.phone ??= PHONE_INVALID;
          else if (path === 'email') found.email ??= EMAIL_INVALID;
          else if (path === 'password') found.password ??= 'Mật khẩu chưa đạt quy tắc.';
        }
        if (Object.keys(found).length > 0) {
          setErrors(found);
          focusFirst(found);
          return;
        }
      }
      const failure = registerFailure(error);
      // Chỉ số điện thoại, và email CTV, gắn vào ô; mọi lỗi khác thuộc về trang (lời mời hỏng) hoặc banner.
      if (failure.field === 'phone' || (failure.field === 'email' && mode.kind === 'checker')) {
        const found = { [failure.field]: failure.message };
        setErrors(found);
        setEmailTaken(failure.field === 'email');
        focusFirst(found);
        return;
      }
      setBanner(failure.message);
      onFailure?.(error);
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (create.isPending || create.isSuccess) return;
    const found: Errors = {};
    const name = values.name.trim();
    if (name === '') found.name = NAME_REQUIRED;
    else if (name.length > INVITED_NAME_MAX) found.name = `Họ và tên tối đa ${INVITED_NAME_MAX} ký tự.`;
    const phone = ContactPhone.safeParse(values.phone);
    if (!phone.success) found.phone = values.phone.trim() === '' ? 'Nhập số điện thoại.' : PHONE_INVALID;
    const email = values.email.trim() === '' ? null : ContactEmail.safeParse(values.email);
    if (mode.kind === 'checker' && email && !email.success) found.email = EMAIL_INVALID;
    const passwordErrors = newPasswordPairErrors(values.password, values.repeat);
    if (passwordErrors.password) found.password = passwordErrors.password;
    if (passwordErrors.repeat) found.repeat = passwordErrors.repeat;
    if (!consent) found.consent = 'Bạn cần đồng ý để tạo tài khoản.';

    setErrors(found);
    setResolution(null);
    setBanner(null);
    setEmailTaken(false);
    if (Object.keys(found).length > 0 || !phone.success) {
      create.reset();
      focusFirst(found);
      return;
    }
    const common = { name, phone: phone.data, password: values.password, consent: true as const };
    const body: RegisterInvitedRequest =
      mode.kind === 'admin'
        ? { invitationToken: mode.token, ...common }
        : { checkerInviteToken: mode.token, ...common, email: email?.success ? email.data : null };
    create.mutate(body);
  };

  const update = (field: Exclude<FieldKey, 'consent'>) => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const pending = create.isPending || create.isSuccess;
  return (
    <form method="post" noValidate onSubmit={submit} aria-label="Tạo tài khoản" className="flex flex-col gap-section">
      {mode.kind === 'admin' ? (
        <TextField
          id={`${ids}-invited-email`}
          name="invited-email"
          label="Email của lời mời"
          value={mode.maskedEmail}
          onChange={() => undefined}
          readOnly
          type="text"
          autoComplete="off"
          hint="Email này sẽ gắn vào tài khoản của bạn."
        />
      ) : null}
      <TextField
        id={idOf('name')}
        name="name"
        label="Họ và tên"
        autoComplete="name"
        autoFocus
        aria-required
        value={values.name}
        onChange={update('name')}
        error={errors.name}
        readOnly={create.isPending}
      />
      <TextField
        id={idOf('phone')}
        name="phone"
        label="Số điện thoại"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="0901 234 567"
        aria-required
        hint="Dùng để đăng nhập."
        value={values.phone}
        onChange={update('phone')}
        error={errors.phone}
        readOnly={create.isPending}
      />
      {mode.kind === 'checker' ? (
        <TextField
          id={idOf('email')}
          name="email"
          label="Email (không bắt buộc)"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="ban@vidu.vn"
          hint="Nên nhập email để tự lấy lại mật khẩu."
          value={values.email}
          onChange={update('email')}
          error={errors.email}
          readOnly={create.isPending}
        />
      ) : null}

      <div className="flex flex-col gap-stack">
        <PasswordField
          id={idOf('password')}
          name="password"
          label="Mật khẩu"
          autoComplete="new-password"
          value={values.password}
          onChange={update('password')}
          error={errors.password}
          describedBy={`${ids}-rules`}
          readOnly={create.isPending}
        />
        <PasswordRules id={`${ids}-rules`} password={values.password} />
      </div>
      <PasswordField
        id={idOf('repeat')}
        name="password-repeat"
        label="Nhập lại mật khẩu"
        autoComplete="new-password"
        value={values.repeat}
        onChange={update('repeat')}
        error={errors.repeat}
        readOnly={create.isPending}
      />

      <div className="flex flex-col gap-stack">
        <div className="flex items-start gap-3">
          <Checkbox
            id={idOf('consent')}
            checked={consent}
            onCheckedChange={(checked) => {
              setConsent(checked === true);
              if (errors.consent) setErrors((e) => ({ ...e, consent: undefined }));
            }}
            aria-required="true"
            aria-invalid={errors.consent ? true : undefined}
            aria-describedby={`${idOf('consent')}-link ${idOf('consent')}-error`}
            className="mt-0.5"
          />
          <Label htmlFor={idOf('consent')} className="items-start leading-snug font-normal">
            Tôi đồng ý cho Tickee xử lý dữ liệu cá nhân của tôi.
          </Label>
        </div>
        <Link
          id={`${idOf('consent')}-link`}
          href="/chinh-sach-du-lieu"
          target="_blank"
          rel="noopener noreferrer"
          className="text-label text-brand-text underline underline-offset-4"
        >
          Xem chính sách xử lý dữ liệu cá nhân
        </Link>
        <FieldError id={`${idOf('consent')}-error`} message={errors.consent} />
      </div>

      {resolution ? <EmailInUseNotice resolution={resolution} returnTo={returnTo} /> : null}
      {emailTaken ? (
        <p className="text-meta text-muted-foreground">
          Email này đã có tài khoản?{' '}
          <Link href={withReturnTo(LOGIN_PATH, returnTo)} className="text-label text-brand-text underline underline-offset-4">
            Đăng nhập
          </Link>{' '}
          để nhận lời mời.
        </p>
      ) : null}
      {banner ? <StatusBanner role="alert" tone="danger" title="Chưa tạo được tài khoản" description={banner} /> : null}

      <div className="flex flex-col gap-stack sm:flex-row">
        <Button type="submit" className="w-full sm:w-auto" loading={pending}>
          Tạo tài khoản
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" className="w-full sm:w-auto" disabled={pending} onClick={onCancel}>
            Quay lại
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** Email của lời mời đã có tài khoản: đăng nhập, hoặc (tài khoản cũ chưa có mật khẩu) "Quên mật khẩu". Quay lại trang lời mời. */
function EmailInUseNotice({ resolution, returnTo }: { resolution: EmailInUseResolution; returnTo: string }) {
  if (resolution === 'sign_in') {
    return (
      <StatusBanner
        tone="warning"
        title="Email của lời mời đã có tài khoản."
        description="Hãy đăng nhập bằng tài khoản đó để nhận lời mời."
        action={
          <Button asChild variant="link" size="sm">
            <Link href={withReturnTo(LOGIN_PATH, returnTo)}>Đăng nhập</Link>
          </Button>
        }
      />
    );
  }
  return (
    <StatusBanner
      tone="warning"
      title="Email của lời mời đã có tài khoản chưa đặt mật khẩu."
      description='Hãy dùng "Quên mật khẩu" để đặt mật khẩu, rồi đăng nhập để nhận lời mời.'
      action={
        <Button asChild variant="link" size="sm">
          <Link href={withReturnTo(FORGOT_PASSWORD_PATH, returnTo)}>Quên mật khẩu</Link>
        </Button>
      }
    />
  );
}
