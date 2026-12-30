'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CONTACT_ADDRESS_MAX,
  ErrorCode,
  ORGANIZATION_NAME_MAX,
  RegisterRequest,
  organizationDashboardPath,
} from '@tickee/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState, type ComponentProps, type FormEvent } from 'react';

import { FieldError } from '@/components/tickee/field-error';
import { PasswordField } from '@/components/tickee/password-field';
import { PasswordRules } from '@/components/tickee/password-rules';
import { StatusBanner } from '@/components/tickee/status-banner';
import { TextField } from '@/components/tickee/text-field';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { hasErrorCode, register } from '@/lib/auth/api';
import { registerFailure, serverIssueFields, type RegisterField } from '@/lib/auth/form-errors';
import { newPasswordPairErrors } from '@/lib/auth/password-rules';
import { LOGIN_PATH } from '@/lib/auth/return-to';

type Values = { name: string; phone: string; email: string; address: string; password: string; repeat: string };
type FieldKey = RegisterField | 'repeat';
type Errors = Partial<Record<FieldKey, string>>;

/** Thứ tự các ô trên form: để đưa focus tới ô lỗi đầu tiên. */
const FIELD_ORDER: readonly FieldKey[] = ['name', 'phone', 'email', 'address', 'password', 'repeat', 'consent'];

function messageFor(field: RegisterField, values: Values): string {
  switch (field) {
    case 'name':
      return values.name.trim() === '' ? 'Nhập tên ban tổ chức.' : `Tên ban tổ chức tối đa ${ORGANIZATION_NAME_MAX} ký tự.`;
    case 'phone':
      return values.phone.trim() === ''
        ? 'Nhập số điện thoại.'
        : 'Số điện thoại gồm 10 số, bắt đầu bằng số 0 (vd. 0901234567).';
    case 'email':
      return values.email.trim() === '' ? 'Nhập email.' : 'Email chưa đúng định dạng (vd. ban@vidu.vn).';
    case 'address':
      return `Địa chỉ tối đa ${CONTACT_ADDRESS_MAX} ký tự.`;
    case 'password':
      return 'Mật khẩu chưa đạt quy tắc.';
    case 'consent':
      return 'Bạn cần đồng ý để tạo tài khoản.';
  }
}

const isRegisterField = (field: string): field is RegisterField =>
  FIELD_ORDER.some((f) => f === field && f !== 'repeat');

/** Form đăng ký BTC (spec 6.2). Lỗi tại ô, trùng số/email gắn đúng ô; lỗi khác ở banner, giữ dữ liệu. */
export function RegisterForm() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const ids = useId();
  const idOf = (field: FieldKey) => `${ids}-${field}`;
  const errorIdOf = (field: FieldKey) => `${ids}-${field}-error`;

  const [values, setValues] = useState<Values>({ name: '', phone: '', email: '', address: '', password: '', repeat: '' });
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  // Banner chung cho `VALIDATION_FAILED` mà không issue nào khớp ô nào (api và form lệch nhau): không im lặng.
  const [unmatched, setUnmatched] = useState<string | null>(null);

  const focusFirst = (found: Errors) => {
    const first = FIELD_ORDER.find((f) => found[f]);
    if (first) document.getElementById(idOf(first))?.focus();
  };

  const create = useMutation({
    mutationFn: register,
    onSuccess: async ({ organizationId }) => {
      // Phiên mới thay phiên cũ (nếu có): bỏ dữ liệu cũ rồi tải lại `me` và danh sách BTC cho trang đích.
      await queryClient.resetQueries();
      router.replace(organizationDashboardPath(organizationId));
    },
    onError: (error) => {
      setUnmatched(null);
      if (hasErrorCode(error, ErrorCode.VALIDATION_FAILED)) {
        const found: Errors = {};
        for (const path of serverIssueFields(error)) {
          if (isRegisterField(path) && !found[path]) found[path] = messageFor(path, values);
        }
        if (Object.keys(found).length > 0) {
          setErrors(found);
          focusFirst(found);
        } else {
          setUnmatched(registerFailure(error).message);
        }
        return;
      }
      const failure = registerFailure(error);
      if (failure.field) {
        const found = { [failure.field]: failure.message };
        setErrors(found);
        focusFirst(found);
      }
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (create.isPending || create.isSuccess) return;
    setUnmatched(null);
    const parsed = RegisterRequest.safeParse({ ...values, consent });
    const found: Errors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[0] ?? '');
        if (isRegisterField(field) && field !== 'password' && !found[field]) found[field] = messageFor(field, values);
      }
    }
    // Mật khẩu: báo đúng quy tắc nào chưa đạt và kiểm ô nhập lại.
    const passwordErrors = newPasswordPairErrors(values.password, values.repeat);
    if (passwordErrors.password) found.password = passwordErrors.password;
    if (passwordErrors.repeat) found.repeat = passwordErrors.repeat;

    setErrors(found);
    if (Object.keys(found).length > 0 || !parsed.success) {
      create.reset();
      focusFirst(found);
      return;
    }
    create.mutate(parsed.data);
  };

  const update = (field: Exclude<FieldKey, 'consent'>) => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  };

  // Lỗi không thuộc ô nào (giới hạn đăng ký, mạng, 5xx…): banner. Lỗi theo ô đã hiện tại ô.
  const failure = create.error ? registerFailure(create.error) : null;
  const bannerMessage =
    unmatched ?? (failure && !failure.field && !hasErrorCode(create.error, ErrorCode.VALIDATION_FAILED) ? failure.message : null);
  const pending = create.isPending || create.isSuccess;

  const text = (
    field: 'name' | 'phone' | 'email' | 'address',
    label: string,
    props: Omit<ComponentProps<typeof TextField>, 'id' | 'label' | 'value' | 'onChange' | 'error'>,
  ) => (
    <TextField
      id={idOf(field)}
      name={field}
      label={label}
      value={values[field]}
      onChange={update(field)}
      error={errors[field]}
      readOnly={create.isPending}
      {...props}
    />
  );

  return (
    <form method="post" noValidate onSubmit={submit} className="flex flex-col gap-section">
      {text('name', 'Tên ban tổ chức', {
        autoComplete: 'organization',
        autoFocus: true,
        placeholder: 'vd. CLB Cờ Vua Quận 3',
        'aria-required': true,
      })}
      {text('phone', 'Số điện thoại', {
        type: 'tel',
        inputMode: 'tel',
        autoComplete: 'tel',
        placeholder: '0901234567',
        'aria-required': true,
        hint: 'Gồm 10 số, bắt đầu bằng số 0. Dùng để đăng nhập và để mở tài khoản nhận tiền của BTC.',
      })}
      {text('email', 'Email', {
        type: 'email',
        inputMode: 'email',
        autoComplete: 'email',
        autoCapitalize: 'none',
        spellCheck: false,
        placeholder: 'ban@vidu.vn',
        'aria-required': true,
      })}
      {text('address', 'Địa chỉ (không bắt buộc)', {
        autoComplete: 'street-address',
        placeholder: 'Số nhà, đường, phường/xã, tỉnh/thành phố',
      })}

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
            aria-describedby={`${idOf('consent')}-link ${errorIdOf('consent')}`}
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
        <FieldError id={errorIdOf('consent')} message={errors.consent} />
      </div>

      {bannerMessage ? <StatusBanner role="alert" tone="danger" title="Chưa đăng ký được" description={bannerMessage} /> : null}

      <Button type="submit" variant="primary" className="w-full" loading={pending}>
        Đăng ký
      </Button>

      <p className="text-body-sm text-muted-foreground">
        Đã có tài khoản?{' '}
        <Link href={LOGIN_PATH} className="text-label text-brand-text underline underline-offset-4">
          Đăng nhập
        </Link>
      </p>
    </form>
  );
}
