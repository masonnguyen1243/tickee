'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ErrorCode, SetContactPhoneRequest } from '@tickee/contracts';
import { useId, useState, type FormEvent } from 'react';

import { FieldError } from '@/components/tickee/field-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { isReauthRequired, withReauth } from '@/lib/auth/reauth';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { setContactPhone } from '@/lib/organizer/api';

import { refreshOverview } from './shared';

const PHONE_IN_USE = 'Số điện thoại này đã được một BTC khác dùng.';
const LOGIN_PHONE_IN_USE = 'Số điện thoại này đã có tài khoản khác. Hãy dùng số khác.';
const LOGIN_NOTE = 'Số này cũng là số đăng nhập của bạn';
const PHONE_EMPTY = 'Nhập số điện thoại.';
const PHONE_INVALID = 'Số điện thoại gồm 10 số, bắt đầu bằng 0 (vd. 0901234567).';

/**
 * Form một ô số điện thoại của BTC ("Lưu"): dùng cho `phone_required` (nhập lần đầu) và `conflict` (đổi số). Kiểm tại ô
 * bằng schema của hợp đồng (không gọi api khi sai dạng); `409` báo tại ô; lưu xong thì đọc lại tổng quan để trang chuyển
 * trạng thái. Số liên hệ cũng là số đăng nhập của Owner: khi số đổi thật api đòi xác nhận lại nên lưu qua `withReauth`
 * (hỏi mật khẩu rồi gọi lại kèm lần xác nhận); đóng hộp xác nhận thì không lưu và không báo lỗi.
 */
export function PhoneForm({ orgId, label }: { orgId: string; label: string }) {
  const id = useId();
  const errorId = `${id}-error`;
  const noteId = `${id}-note`;
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const [value, setValue] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: SetContactPhoneRequest) =>
      withReauth((reauthToken) => setContactPhone(orgId, body, reauthToken)),
    onSuccess: () => refreshOverview(queryClient, orgId),
    onError: (error) => {
      if (isReauthRequired(error)) return;
      if (handledElsewhere(error)) {
        if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) goToLogin();
        return;
      }
      setFieldError(
        hasErrorCode(error, ErrorCode.CONTACT_PHONE_IN_USE)
          ? PHONE_IN_USE
          : hasErrorCode(error, ErrorCode.PHONE_IN_USE)
            ? LOGIN_PHONE_IN_USE
            : messageOf(error),
      );
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (save.isPending) return;
    const parsed = SetContactPhoneRequest.safeParse({ contactPhone: value });
    if (!parsed.success) {
      setFieldError(value.trim() === '' ? PHONE_EMPTY : PHONE_INVALID);
      return;
    }
    setFieldError(null);
    save.mutate(parsed.data);
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-stack" data-slot="contact-phone-form">
      <div className="flex flex-col gap-2">
        <Label htmlFor={id}>{label}</Label>
        <Input
          id={id}
          name="contactPhone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={value}
          aria-invalid={fieldError ? true : undefined}
          aria-describedby={`${noteId} ${errorId}`}
          onChange={(event) => {
            setValue(event.target.value);
            if (fieldError) setFieldError(null);
          }}
        />
        <p id={noteId} data-slot="contact-phone-login-note" className="text-body-sm text-muted-foreground">
          {LOGIN_NOTE}
        </p>
        <FieldError id={errorId} message={fieldError} />
      </div>
      <Button type="submit" variant="primary" loading={save.isPending} className="self-start">
        Lưu
      </Button>
    </form>
  );
}
