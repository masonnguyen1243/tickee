'use client';

import { useMutation } from '@tanstack/react-query';
import type { CreateMemberAccountRequest } from '@tickee/contracts';
import { Sparkles } from 'lucide-react';
import { useId, useRef, useState, type FormEvent, type RefObject } from 'react';

import { FieldError } from '@/components/tickee/field-error';
import { PasswordField } from '@/components/tickee/password-field';
import { PasswordRules } from '@/components/tickee/password-rules';
import { StatusBanner } from '@/components/tickee/status-banner';
import { TextField } from '@/components/tickee/text-field';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { generatePassword } from '@/lib/auth/generate-password';
import { newPasswordError } from '@/lib/auth/password-rules';
import { forgetGroupGrant, groupReauthToken, isReauthRequired } from '@/lib/auth/reauth';
import { newFunnelId } from '@/lib/event/funnel';
import {
  createFailure,
  createMemberAccount,
  MEMBER_ACCOUNT_LIMIT_MESSAGE,
  MEMBER_ACCOUNTS_REAUTH_SCOPE,
  NAME_HINT,
  nameError,
  normalizeUsernamePart,
  PREFIX_HINT,
  prefixError,
  suggestPrefix,
  usernamePreview,
  type CreateFailure,
} from '@/lib/organizer/member-accounts';

import { CredentialResult } from './credential-result';
import { ReauthStep } from '@/components/tickee/reauth-step';

export const CREATE_DIALOG_TITLE = 'Tạo tài khoản';
export const ATTEST_LABEL = 'Tôi đã báo người dùng tài khoản rằng BTC lưu tên của họ.';
export const ATTEST_REQUIRED = 'Cần xác nhận trước khi tạo tài khoản.';

type Step = 'form' | 'reauth' | 'result';
type FieldErrors = Partial<Record<'prefix' | 'name' | 'displayName' | 'password' | 'attested', string>>;

type MemberAccountFormProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  organizationName: string;
  /** Tiền tố BTC đã chốt; `null` = lần tạo đầu (Owner chọn tiền tố). */
  prefix: string | null;
  /** BTC đã đủ 200 tài khoản: nút "Tạo" tắt kèm lý do. */
  full: boolean;
  /** Đã tạo (hoặc đã biết tiền tố mới chốt): tải lại danh sách. */
  onChanged: () => void;
  onCloseAutoFocus?: (event: Event) => void;
};

/**
 * `Dialog` "Tạo tài khoản" (`member-account-form`, Story 11.2): form → (xác nhận lại) → kết quả, các bước trong cùng một
 * `Dialog`. Mật khẩu ở bước kết quả lấy từ form trên máy, không từ response. Mỗi lần mở dựng lại form từ đầu.
 */
export function MemberAccountForm(props: MemberAccountFormProps) {
  const { open, onOpenChange, onCloseAutoFocus } = props;
  // Đóng khi chưa sao chép: lần đầu chỉ cảnh báo (bước kết quả giữ quyết định qua `closeGuard`).
  const closeGuard = useRef<() => boolean>(() => true);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !closeGuard.current()) return;
        onOpenChange(next);
      }}
    >
      <DialogContent data-slot="member-account-form" onCloseAutoFocus={onCloseAutoFocus}>
        {open ? <CreateFlow {...props} closeGuard={closeGuard} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function CreateFlow({
  orgId,
  organizationName,
  prefix: knownPrefix,
  full,
  onChanged,
  onOpenChange,
  closeGuard,
}: MemberAccountFormProps & { closeGuard: RefObject<() => boolean> }) {
  const ids = useId();
  const [step, setStep] = useState<Step>('form');
  const [lockedPrefix, setLockedPrefix] = useState<string | null>(knownPrefix);
  const [prefix, setPrefix] = useState(() => (knownPrefix ? '' : suggestPrefix(organizationName)));
  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [attested, setAttested] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<CreateFailure | null>(null);
  const [created, setCreated] = useState<{ username: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [warned, setWarned] = useState(false);
  // Một `Idempotency-Key` cho một nội dung gửi: thử lại (cùng nội dung) không tạo tài khoản thứ hai; sửa nội dung thì khóa mới.
  const keyRef = useRef<{ fingerprint: string; key: string } | null>(null);
  // Nội dung đã kiểm hợp lệ của lần bấm "Tạo" gần nhất: "Thử lại" và xác nhận lại gửi đúng nội dung này (cùng khóa, cùng
  // mật khẩu cho bước kết quả), không dựng lại từ ô đang sửa.
  const lastRequest = useRef<CreateMemberAccountRequest | null>(null);

  const effectivePrefix = lockedPrefix ?? prefix;
  const limitReached = full || failure?.kind === 'limit';

  closeGuard.current = () => {
    // Đang gửi: không đóng (Esc/bấm ra ngoài) — đóng giữa chừng thì mất mật khẩu của tài khoản có thể đã tạo.
    if (create.isPending) return false;
    if (step !== 'result' || copied || warned) return true;
    setWarned(true);
    return false;
  };

  const create = useMutation({
    mutationFn: async ({ request, token }: { request: CreateMemberAccountRequest; token?: string }) => {
      const fingerprint = JSON.stringify(request);
      if (keyRef.current?.fingerprint !== fingerprint) keyRef.current = { fingerprint, key: newFunnelId() };
      return createMemberAccount(orgId, request, keyRef.current.key, token);
    },
    onSuccess: (account, { request }) => {
      setCreated({ username: account.username, password: request.password });
      setStep('result');
      onChanged();
    },
    onError: (error) => {
      if (isReauthRequired(error)) {
        forgetGroupGrant(MEMBER_ACCOUNTS_REAUTH_SCOPE);
        setStep('reauth');
        return;
      }
      setStep('form');
      const next = createFailure(error);
      setFailure(next);
      if (next.kind === 'name') setErrors((e) => ({ ...e, name: next.message }));
      if (next.kind === 'prefix') setErrors((e) => ({ ...e, prefix: next.message }));
      if (next.kind === 'prefix_locked') {
        setLockedPrefix(next.prefix);
        onChanged();
      }
    },
  });

  const send = (token = groupReauthToken(MEMBER_ACCOUNTS_REAUTH_SCOPE)) => {
    const request = lastRequest.current;
    if (!request) return;
    setFailure(null);
    create.mutate({ request, token });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (create.isPending || limitReached) return;
    const normalizedName = normalizeUsernamePart(name);
    const normalizedPrefix = normalizeUsernamePart(prefix);
    setName(normalizedName);
    if (!lockedPrefix) setPrefix(normalizedPrefix);
    const next: FieldErrors = {};
    const prefixProblem = lockedPrefix ? null : prefixError(normalizedPrefix);
    if (prefixProblem) next.prefix = prefixProblem;
    const nameProblem = nameError(normalizedName);
    if (nameProblem) next.name = nameProblem;
    if (displayName.trim() === '') next.displayName = 'Nhập tên hiển thị.';
    const passwordProblem = newPasswordError(password);
    if (passwordProblem) next.password = passwordProblem;
    if (!attested) next.attested = ATTEST_REQUIRED;
    setErrors(next);
    setFailure(null);
    if (Object.keys(next).length > 0) {
      const first = (['prefix', 'name', 'displayName', 'password', 'attested'] as const).find((field) => next[field]);
      if (first) document.getElementById(`${ids}-${first}`)?.focus();
      return;
    }
    lastRequest.current = {
      name: normalizedName,
      displayName: displayName.trim(),
      password,
      ownerAttested: true,
      ...(lockedPrefix ? {} : { prefix: normalizedPrefix }),
    };
    send();
  };

  if (step === 'result' && created) {
    return (
      <CredentialResult
        title={`Đã tạo ${created.username}`}
        username={created.username}
        password={created.password}
        onCopied={() => setCopied(true)}
        warnUncopied={warned && !copied}
        onDone={() => onOpenChange(false)}
      />
    );
  }

  if (step === 'reauth') {
    return <ReauthStep pending={create.isPending} onBack={() => setStep('form')} onConfirmed={(token) => send(token)} />;
  }

  const blurPart = (field: 'prefix' | 'name') => {
    const raw = field === 'prefix' ? prefix : name;
    const normalized = normalizeUsernamePart(raw);
    if (field === 'prefix') setPrefix(normalized);
    else setName(normalized);
    if (normalized === '') return;
    const problem = field === 'prefix' ? prefixError(normalized) : nameError(normalized);
    setErrors((e) => ({ ...e, [field]: problem ?? undefined }));
  };

  const prefixId = `${ids}-prefix`;
  const nameId = `${ids}-name`;
  const attestedId = `${ids}-attested`;
  const limitId = `${ids}-limit`;
  const banner =
    failure && (failure.kind === 'form' || failure.kind === 'network' || failure.kind === 'limit') ? failure : null;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{CREATE_DIALOG_TITLE}</DialogTitle>
        <DialogDescription>Tài khoản đăng nhập bằng tên đăng nhập và mật khẩu bạn đặt.</DialogDescription>
      </DialogHeader>
      <form method="post" noValidate onSubmit={submit} className="flex min-w-0 flex-col gap-stack">
        {lockedPrefix === null ? (
          <TextField
            id={prefixId}
            label="Tiền tố tên đăng nhập"
            hint={`${PREFIX_HINT}. Không đổi được sau này.`}
            value={prefix}
            onChange={(value) => {
              setPrefix(value);
              if (errors.prefix) setErrors((e) => ({ ...e, prefix: undefined }));
            }}
            onBlur={() => blurPart('prefix')}
            error={errors.prefix}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            readOnly={create.isPending}
          />
        ) : null}
        <div className="flex flex-col gap-stack">
          <Label htmlFor={nameId}>Phần tên</Label>
          <p id={`${nameId}-hint`} className="text-meta text-muted-foreground">
            {NAME_HINT}
          </p>
          <div className="flex min-w-0 items-center gap-1">
            {lockedPrefix !== null ? (
              <span data-slot="fixed-prefix" className="shrink-0 font-mono text-code text-muted-foreground">
                {lockedPrefix}.
              </span>
            ) : null}
            <Input
              id={nameId}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (errors.name) setErrors((e) => ({ ...e, name: undefined }));
              }}
              onBlur={() => blurPart('name')}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              readOnly={create.isPending}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={`${nameId}-hint ${nameId}-error`}
            />
          </div>
          <FieldError id={`${nameId}-error`} message={errors.name} />
          {failure?.kind === 'prefix_locked' ? (
            <p role="status" data-slot="prefix-locked" className="text-meta text-warning-text">
              {failure.message}
            </p>
          ) : null}
          <p className="text-meta text-muted-foreground" data-slot="username-preview">
            Tên đăng nhập: <span className="font-mono text-code break-all">{usernamePreview(effectivePrefix, name)}</span>
          </p>
        </div>
        <TextField
          id={`${ids}-displayName`}
          label="Tên hiển thị"
          value={displayName}
          onChange={(value) => {
            setDisplayName(value);
            if (errors.displayName) setErrors((e) => ({ ...e, displayName: undefined }));
          }}
          error={errors.displayName}
          autoComplete="off"
          maxLength={100}
          readOnly={create.isPending}
        />
        <NewPasswordInput
          id={`${ids}-password`}
          label="Mật khẩu"
          value={password}
          onChange={(value) => {
            setPassword(value);
            if (errors.password) setErrors((e) => ({ ...e, password: undefined }));
          }}
          error={errors.password}
          readOnly={create.isPending}
        />
        <div className="flex flex-col gap-1">
          <Label htmlFor={attestedId} className="items-start font-normal">
            <Checkbox
              id={attestedId}
              checked={attested}
              onCheckedChange={(checked) => {
                setAttested(checked === true);
                if (errors.attested) setErrors((e) => ({ ...e, attested: undefined }));
              }}
              aria-invalid={errors.attested ? true : undefined}
              aria-describedby={`${attestedId}-error`}
              className="mt-0.5"
            />
            <span className="text-body">{ATTEST_LABEL}</span>
          </Label>
          <FieldError id={`${attestedId}-error`} message={errors.attested} />
        </div>
        {banner ? (
          <StatusBanner
            tone="danger"
            title={banner.message}
            action={
              banner.kind === 'network' ? (
                <Button type="button" variant="link" size="sm" loading={create.isPending} onClick={() => send()}>
                  Thử lại
                </Button>
              ) : undefined
            }
          />
        ) : null}
        <DialogFooter>
          <Button
            type="submit"
            className="w-full"
            loading={create.isPending}
            disabled={limitReached}
            aria-describedby={limitReached ? limitId : undefined}
          >
            Tạo
          </Button>
          {limitReached && failure?.kind !== 'limit' ? (
            <p id={limitId} className="text-meta text-muted-foreground">
              {MEMBER_ACCOUNT_LIMIT_MESSAGE}
            </p>
          ) : limitReached ? (
            <span id={limitId} className="sr-only">
              {MEMBER_ACCOUNT_LIMIT_MESSAGE}
            </span>
          ) : null}
        </DialogFooter>
      </form>
    </>
  );
}

export const PASSWORD_GENERATED_ANNOUNCEMENT = 'Đã tạo mật khẩu mới.';

type NewPasswordInputProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  readOnly?: boolean;
};

/**
 * Ô mật khẩu Owner đặt cho Tài khoản Thành viên (tạo, đặt lại mật khẩu; Story 11.2): `autocomplete="new-password"`, hiện
 * chữ mặc định (nút "Hiện mật khẩu" có `aria-pressed`), luật mật khẩu luôn hiện, "Tạo mật khẩu" điền ô bằng mật khẩu
 * không có ký tự dễ nhầm và báo `aria-live` "Đã tạo mật khẩu mới."
 */
export function NewPasswordInput({ id, label, value, onChange, error, readOnly }: NewPasswordInputProps) {
  const rulesId = `${id}-rules`;
  const [announcement, setAnnouncement] = useState('');
  return (
    <div className="flex flex-col gap-stack">
      <PasswordField
        id={id}
        name="new-password"
        label={label}
        autoComplete="new-password"
        value={value}
        onChange={onChange}
        error={error}
        describedBy={rulesId}
        readOnly={readOnly}
        visibleByDefault
      />
      <PasswordRules id={rulesId} password={value} />
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="self-start"
        disabled={readOnly}
        onClick={() => {
          onChange(generatePassword());
          // Đổi chuỗi để trình đọc màn hình đọc lại cả khi bấm nhiều lần.
          setAnnouncement((previous) =>
            previous === PASSWORD_GENERATED_ANNOUNCEMENT ? `${PASSWORD_GENERATED_ANNOUNCEMENT} ` : PASSWORD_GENERATED_ANNOUNCEMENT,
          );
        }}
      >
        <Sparkles aria-hidden="true" />
        Tạo mật khẩu
      </Button>
      <p aria-live="polite" data-slot="password-generated" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
