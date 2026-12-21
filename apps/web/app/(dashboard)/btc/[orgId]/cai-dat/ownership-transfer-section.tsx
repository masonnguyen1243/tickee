'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EmailAddress, ErrorCode, organizationNameConfirmed } from '@tickee/contracts';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/tickee/confirm-dialog';
import { useCurrentOrganization } from '@/components/tickee/current-organization';
import { FieldError } from '@/components/tickee/field-error';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { isReauthRequired, withReauth } from '@/lib/auth/reauth';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { MEMBERSHIPS_QUERY_KEY, organizationQueryKey } from '@/lib/organizer/api';
import {
  INVITATION_EMAIL_POLL_MS,
  INVITATION_RESEND_FAILED_TITLE,
  INVITATION_RESEND_LABEL,
  INVITATION_RESENT_TOAST,
  invitationEmailView,
  resendFailure,
} from '@/lib/organizer/invitation-email-view';
import {
  cancelOwnershipTransfer,
  fetchOwnershipTransfer,
  inviteOwnershipTransfer,
  ownershipTransferQueryKey,
  resendOwnershipTransfer,
} from '@/lib/organizer/ownership-transfer-api';
import {
  cancelTransferDialog,
  nameConfirmHint,
  pendingTransferView,
  TRANSFER_EMAIL_INVALID,
  TRANSFER_EMAIL_REQUIRED,
  TRANSFER_SECTION_DESCRIPTION,
  transferConsequence,
  transferCreatedToast,
  transferInviteFailure,
  type TransferInviteFailure,
} from '@/lib/organizer/ownership-transfer-view';
import { useInvitationClock } from '@/lib/organizer/use-invitation-clock';

/*
 * Khối "Chuyển quyền Owner" ở Cài đặt BTC (Story 10.5-a, chỉ Owner). Owner nhập email người nhận rồi bấm "Chuyển quyền
 * Owner": `Dialog` "Chuyển quyền Owner?" nêu hậu quả và đòi gõ đúng tên BTC mới bật nút. Gửi qua `withReauth`: api trả
 * `REAUTH_REQUIRED` thì `Dialog` này đóng, dialog "Xác nhận để tiếp tục" (nhập mật khẩu) mở và lệnh mời tự gửi lại. Lời
 * mời đang chờ hiện email, hạn theo giờ Việt Nam và "Hủy". Lỗi email hiện tại ô; lỗi khác ở banner (trong `Dialog` khi nó
 * còn mở, không thì ngay dưới form). Story 10.5-c: thẻ lời mời đang chờ nêu trạng thái gửi email ("Đang gửi email…", "Chưa
 * gửi được email." kèm "Gửi lại", hoặc "Đang chờ nhận" khi email đã gửi).
 */

const cardClass = 'flex min-w-0 flex-col gap-stack rounded-xl bg-card p-card-padding shadow-card';

type Banner = Extract<TransferInviteFailure, { at: 'banner' }>;

export function OwnershipTransferSection() {
  const organization = useCurrentOrganization();
  const orgId = organization.id;
  const ids = useId();
  const titleId = `${ids}-title`;
  const emailId = `${ids}-email`;
  const emailErrorId = `${ids}-email-error`;
  const nameId = `${ids}-org-name`;
  const nameHintId = `${ids}-org-name-hint`;
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  /** Email đã qua kiểm tra, đang chờ xác nhận trong `Dialog`; `null`: `Dialog` đóng. */
  const [confirming, setConfirming] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  /** Lỗi không thuộc ô nào, của lần mời gần nhất mà `Dialog` đã đóng (vd. sau khi xác nhận lại). */
  const [banner, setBanner] = useState<Banner | null>(null);
  const [cancelling, setCancelling] = useState(false);
  /** Lần bấm hiện tại đã qua dialog xác nhận lại (`Dialog` này đã đóng): lỗi báo ngoài `Dialog`. */
  const prompted = useRef(false);

  /** Lần "Gửi lại" gần nhất ở trang này: lời mời nào, lúc nào (ms). */
  const [resent, setResent] = useState<{ id: string; at: number } | null>(null);
  /** Lời mời còn "Đang gửi email…" ở lần vẽ trước: bật đồng hồ và tự tải lại để thấy kết quả. */
  const [sending, setSending] = useState(false);
  const now = useInvitationClock(sending);

  const pending = useQuery({
    queryKey: ownershipTransferQueryKey(orgId),
    queryFn: ({ signal }) => fetchOwnershipTransfer(orgId, signal),
    refetchInterval: sending ? INVITATION_EMAIL_POLL_MS : false,
  });
  const transfer = pending.data?.transfer ?? null;
  const resentAt = transfer && resent?.id === transfer.id ? resent.at : null;
  const isSending = transfer !== null && invitationEmailView(transfer, now, resentAt).state === 'sending';
  if (isSending !== sending) setSending(isSending);
  // Lời mời đang chờ biến mất khi tải lại (hết hạn, hủy ở tab khác) lúc hộp "Hủy" đang mở: đóng hộp, không để nó mở lại
  // trên lời mời kế tiếp.
  const hasTransfer = transfer !== null;
  useEffect(() => {
    if (!hasTransfer) setCancelling(false);
  }, [hasTransfer]);

  /** Bạn không còn là Owner (vd. người kia vừa nhận ở nơi khác): làm mới quyền, khung dashboard tự xử lý. */
  const refreshAccess = () => {
    void queryClient.invalidateQueries({ queryKey: organizationQueryKey(orgId) });
    void queryClient.invalidateQueries({ queryKey: MEMBERSHIPS_QUERY_KEY });
  };

  const closeConfirm = () => {
    setConfirming(null);
    setTyped('');
    setNameError(null);
  };

  const invite = useMutation({
    mutationFn: (target: string) => {
      prompted.current = false;
      const organizationName = typed;
      return withReauth((reauthToken) => inviteOwnershipTransfer(orgId, { email: target, organizationName }, reauthToken), {
        onPrompt: () => {
          prompted.current = true;
          closeConfirm();
        },
      });
    },
    onSuccess: (result, target) => {
      closeConfirm();
      setEmail('');
      setBanner(null);
      queryClient.setQueryData(ownershipTransferQueryKey(orgId), result);
      toast.success(transferCreatedToast(result.transfer?.email ?? target));
    },
    onError: (error) => {
      // Đóng dialog xác nhận lại: không mời gì, không báo lỗi.
      if (isReauthRequired(error)) return;
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) return goToLogin();
      if (hasErrorCode(error, ErrorCode.FORBIDDEN_ROLE)) {
        closeConfirm();
        toast.info('Bạn không còn là Owner của BTC này.');
        return refreshAccess();
      }
      if (handledElsewhere(error)) return closeConfirm();
      const failure = transferInviteFailure(error);
      if (failure.at === 'email') {
        closeConfirm();
        setEmailError(failure.message);
        document.getElementById(emailId)?.focus();
      } else if (failure.at === 'name' && !prompted.current) {
        setNameError(failure.message);
      } else if (failure.at === 'name') {
        setBanner({ at: 'banner', tone: 'danger', title: 'Chưa gửi được lời mời', message: failure.message });
      } else if (prompted.current) {
        setBanner(failure);
      }
    },
  });

  /** Lỗi ở banner của lần thử mà `Dialog` còn mở. */
  const dialogFailure = (() => {
    const error = invite.error;
    if (!error || prompted.current || confirming === null) return null;
    if (isReauthRequired(error) || handledElsewhere(error) || hasErrorCode(error, ErrorCode.FORBIDDEN_ROLE)) return null;
    const failure = transferInviteFailure(error);
    return failure.at === 'banner' ? failure : null;
  })();

  const cancel = useMutation({
    mutationFn: () => cancelOwnershipTransfer(orgId),
    onSuccess: () => {
      setCancelling(false);
      queryClient.setQueryData(ownershipTransferQueryKey(orgId), { transfer: null });
      toast.success('Đã hủy lời mời chuyển quyền.');
    },
    onError: (error) => {
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) return goToLogin();
      if (hasErrorCode(error, ErrorCode.FORBIDDEN_ROLE)) {
        setCancelling(false);
        toast.info('Bạn không còn là Owner của BTC này.');
        refreshAccess();
      } else if (handledElsewhere(error)) setCancelling(false);
    },
  });
  const resend = useMutation({
    mutationFn: (target: { id: string }) => resendOwnershipTransfer(orgId, target.id).then(() => target),
    onSuccess: (target) => {
      setResent({ id: target.id, at: Date.now() });
      toast.success(INVITATION_RESENT_TOAST);
      void queryClient.invalidateQueries({ queryKey: ownershipTransferQueryKey(orgId) });
    },
    onError: (error) => {
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) return goToLogin();
      if (hasErrorCode(error, ErrorCode.FORBIDDEN_ROLE)) {
        toast.info('Bạn không còn là Owner của BTC này.');
        return refreshAccess();
      }
      if (handledElsewhere(error)) return;
      const failure = resendFailure(error);
      if (failure.kind === 'stale') {
        toast.info(failure.message);
        void queryClient.invalidateQueries({ queryKey: ownershipTransferQueryKey(orgId) });
      } else toast.error(INVITATION_RESEND_FAILED_TITLE, { description: failure.message });
    },
  });

  const cancelFailure =
    cancel.error && !handledElsewhere(cancel.error) && !hasErrorCode(cancel.error, ErrorCode.FORBIDDEN_ROLE)
      ? cancel.error
      : null;

  const openConfirm = () => {
    if (invite.isPending) return;
    const parsed = EmailAddress.safeParse(email);
    if (!parsed.success) {
      setEmailError(email.trim() === '' ? TRANSFER_EMAIL_REQUIRED : TRANSFER_EMAIL_INVALID);
      document.getElementById(emailId)?.focus();
      return;
    }
    setEmailError(null);
    setBanner(null);
    invite.reset();
    setTyped('');
    setNameError(null);
    setConfirming(parsed.data);
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    openConfirm();
  };

  const matches = organizationNameConfirmed(typed, organization.name);
  const pendingView = transfer ? pendingTransferView(transfer, now, resentAt) : null;
  const cancelView = transfer ? cancelTransferDialog(transfer) : null;
  const loadError = pending.error && !handledElsewhere(pending.error) ? pending.error : null;

  return (
    <section aria-labelledby={titleId} data-slot="ownership-transfer" className={cardClass}>
      <h2 id={titleId} className="text-title">
        Chuyển quyền Owner
      </h2>
      <p className="text-body-sm text-muted-foreground">{TRANSFER_SECTION_DESCRIPTION}</p>

      {pending.isPending ? (
        <Skeleton className="h-12 w-full" />
      ) : loadError ? (
        <StatusBanner
          tone="danger"
          title="Chưa tải được lời mời chuyển quyền"
          description={messageOf(loadError)}
          action={
            <Button type="button" variant="link" size="sm" loading={pending.isFetching} onClick={() => void pending.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : pendingView ? (
        <div
          data-slot="ownership-transfer-pending"
          className="flex min-w-0 flex-col gap-2 rounded-lg bg-muted p-3 sm:flex-row sm:items-center"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p
              data-slot="ownership-transfer-status"
              data-state={pendingView.emailStatus.state}
              aria-live="polite"
              className="text-label"
            >
              {pendingView.status}
            </p>
            <p data-slot="ownership-transfer-email" className="text-body break-all">
              {pendingView.email}
            </p>
            <p data-slot="ownership-transfer-expires" className="text-body-sm text-muted-foreground">
              {pendingView.expires}
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap items-start gap-2 self-start sm:self-center">
            {pendingView.emailStatus.canResend && transfer ? (
              <Button
                type="button"
                variant="secondary"
                loading={resend.isPending}
                aria-label={`${INVITATION_RESEND_LABEL} email mời ${pendingView.email}`}
                onClick={() => {
                  if (!resend.isPending) resend.mutate({ id: transfer.id });
                }}
              >
                {INVITATION_RESEND_LABEL}
              </Button>
            ) : null}
            <Button type="button" variant="secondary" onClick={() => setCancelling(true)}>
              Hủy
            </Button>
          </div>
        </div>
      ) : null}

      <form noValidate onSubmit={onSubmit} aria-labelledby={titleId} className="flex min-w-0 flex-col gap-stack">
        <div className="flex flex-col gap-2">
          <Label htmlFor={emailId}>Email người nhận quyền</Label>
          <Input
            id={emailId}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="ban@vidu.vn"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (emailError) setEmailError(null);
            }}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailErrorId}
          />
          <FieldError id={emailErrorId} message={emailError} />
        </div>
        {transfer ? (
          <p className="text-body-sm text-muted-foreground">Mời người khác thì lời mời đang chờ bị hủy.</p>
        ) : null}
        {banner ? <StatusBanner tone={banner.tone} title={banner.title} description={banner.message} /> : null}
        <Button type="submit" variant="secondary" className="self-start">
          Chuyển quyền Owner
        </Button>
      </form>

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (open || invite.isPending) return;
          invite.reset();
          closeConfirm();
        }}
        title="Chuyển quyền Owner?"
        descriptionClassName="break-words"
        description={confirming ? transferConsequence(confirming, organization.name) : null}
        asForm
        confirmLabel="Chuyển quyền"
        confirmDisabled={!matches}
        confirmDescribedBy={nameHintId}
        onConfirm={() => confirming && invite.mutate(confirming)}
        pending={invite.isPending}
        failureTitle={dialogFailure?.title ?? 'Chưa gửi được lời mời'}
        failure={dialogFailure?.message}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor={nameId}>Gõ tên BTC để xác nhận</Label>
          <Input
            id={nameId}
            name="organizationName"
            autoComplete="off"
            spellCheck={false}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              if (nameError) setNameError(null);
            }}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameHintId}
          />
          <p id={nameHintId} className="text-body-sm break-words text-muted-foreground">
            {nameError ?? nameConfirmHint(typed, organization.name)}
          </p>
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={cancelling && cancelView !== null}
        onOpenChange={(open) => {
          if (open || cancel.isPending) return;
          cancel.reset();
          setCancelling(false);
        }}
        title={cancelView?.title ?? ''}
        descriptionClassName="break-words"
        description={cancelView?.description ?? null}
        confirmLabel="Hủy lời mời"
        cancelLabel="Giữ lời mời"
        onConfirm={() => cancel.mutate()}
        pending={cancel.isPending}
        failureTitle="Chưa hủy được"
        failure={cancelFailure && messageOf(cancelFailure)}
      />
    </section>
  );
}
