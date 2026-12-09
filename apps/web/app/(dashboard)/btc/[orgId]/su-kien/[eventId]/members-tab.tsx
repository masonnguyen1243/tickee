'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  EmailAddress,
  ErrorCode,
  EVENT_INVITATION_TTL_DAYS,
  EventMemberAction,
  type EventDetail,
  type EventInvitation,
  type EventMember,
} from '@tickee/contracts';
import { UserPlus } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/tickee/confirm-dialog';
import { EmptyState } from '@/components/tickee/empty-state';
import { FieldError } from '@/components/tickee/field-error';
import { StatusBadge } from '@/components/tickee/status-badge';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { eventQueryKey, eventsQueryKey } from '@/lib/event/api';
import {
  eventMembersQueryKey,
  fetchEventMembers,
  inviteEventMember,
  resendEventInvitation,
  revokeEventInvitation,
  setEventMemberStatus,
  updateEventMember,
} from '@/lib/organizer/event-members-api';
import {
  DEFAULT_SELECTION,
  EMAIL_INVALID,
  EMAIL_REQUIRED,
  INVITATION_GONE_MESSAGE,
  invitationCreatedToast,
  invitationRowView,
  inviteFailure,
  isEventStale,
  isGone,
  LOSES_EDIT_NOTE,
  losesEventEdit,
  memberDialogView,
  memberName,
  memberRowView,
  memberStaleMessage,
  NO_EVENT_MEMBERS,
  PERMISSIONS_REQUIRED,
  permissionsOf,
  revokeInvitationDialog,
  samePermissions,
  selectionOf,
  type MemberEventState,
  type PermissionSelection,
  validationFieldOf,
} from '@/lib/organizer/event-members-view';

import {
  anyInvitationSending,
  INVITATION_EMAIL_POLL_MS,
  INVITATION_RESEND_FAILED_TITLE,
  INVITATION_RESEND_LABEL,
  INVITATION_RESENT_TOAST,
  invitationEmailView,
  resendFailure,
} from '@/lib/organizer/invitation-email-view';
import { useInvitationClock } from '@/lib/organizer/use-invitation-clock';

import { isEventEnded } from '../event-status';
import { ActionWithReason } from './action-with-reason';
import { MemberPermissionsField } from './member-permissions-field';

/*
 * Tab "Thành viên" của Sự kiện (Story 10.2, chỉ Owner, mẫu `event-members`): form mời theo email với tập quyền tự chọn,
 * danh sách thành viên ("Sửa quyền", "Thu hồi" / "Khôi phục") và lời mời đang chờ ("Thu hồi lời mời"; Story 10.5-c: trạng
 * thái gửi email và "Gửi lại" khi email chưa gửi được). Mọi thao tác xong thì tải lại danh sách (không tải lại trang).
 * Lỗi email hiện tại ô; lỗi khác ở banner của form, trong hộp xác nhận, hoặc toast khi dữ liệu trên trang đã cũ.
 */

const cardClass = 'flex min-w-0 flex-col gap-stack rounded-lg bg-card p-card-padding shadow-card';

function PermissionBadges({ labels }: { labels: string[] }) {
  return (
    <div data-slot="member-permissions-list" className="flex min-w-0 flex-wrap gap-1">
      {labels.map((label) => (
        <StatusBadge key={label} tone="neutral">
          {label}
        </StatusBadge>
      ))}
    </div>
  );
}

/** Form mời: email + bộ quyền. */
function InviteForm({ orgId, eventId }: { orgId: string; eventId: string }) {
  const ids = useId();
  const inputId = `${ids}-email`;
  const errorId = `${ids}-email-error`;
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const [email, setEmail] = useState('');
  const [selection, setSelection] = useState<PermissionSelection>(DEFAULT_SELECTION);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [permissionsError, setPermissionsError] = useState<string | null>(null);

  const invite = useMutation({
    mutationFn: (body: { email: string; permissions: ReturnType<typeof permissionsOf> }) =>
      inviteEventMember(orgId, eventId, body),
    onSuccess: (invitation) => {
      toast.success(invitationCreatedToast(invitation.email));
      setEmail('');
      void queryClient.invalidateQueries({ queryKey: eventMembersQueryKey(orgId, eventId) });
    },
    onError: (error) => {
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) return goToLogin();
      if (handledElsewhere(error)) return;
      const failure = inviteFailure(error);
      if (failure.at === 'email') {
        setEmailError(failure.message);
        document.getElementById(inputId)?.focus();
      } else if (failure.at === 'permissions') setPermissionsError(failure.message);
    },
  });

  const submit = () => {
    if (invite.isPending) return;
    const parsed = EmailAddress.safeParse(email);
    const permissions = permissionsOf(selection);
    const nextEmailError = parsed.success ? null : email.trim() === '' ? EMAIL_REQUIRED : EMAIL_INVALID;
    const nextPermissionsError = permissions.length === 0 ? PERMISSIONS_REQUIRED : null;
    setEmailError(nextEmailError);
    setPermissionsError(nextPermissionsError);
    if (!parsed.success || nextPermissionsError) {
      invite.reset();
      if (!parsed.success) document.getElementById(inputId)?.focus();
      return;
    }
    invite.mutate({ email: parsed.data, permissions });
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submit();
  };

  const failure = invite.error && !handledElsewhere(invite.error) ? inviteFailure(invite.error) : null;
  const banner = failure?.at === 'banner' ? failure : null;
  const titleId = `${ids}-title`;

  return (
    <section aria-labelledby={titleId} data-slot="event-member-invite" className={cardClass}>
      <h2 id={titleId} className="text-title">
        Mời người vào Sự kiện
      </h2>
      <p className="text-meta text-muted-foreground">
        Người được mời nhận email kèm link, hạn {EVENT_INVITATION_TTL_DAYS} ngày, và cần tài khoản Tickee có đúng email
        đó. Họ chỉ có quyền ở Sự kiện này.
      </p>
      <form noValidate onSubmit={onSubmit} aria-labelledby={titleId} className="flex min-w-0 flex-col gap-section">
        <div className="flex flex-col gap-2">
          <Label htmlFor={inputId}>Email</Label>
          <Input
            id={inputId}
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
            aria-describedby={errorId}
          />
          <FieldError id={errorId} message={emailError} />
        </div>
        <MemberPermissionsField
          value={selection}
          onChange={(next) => {
            setSelection(next);
            if (permissionsError) setPermissionsError(null);
          }}
          error={permissionsError}
        />
        {banner ? (
          <StatusBanner
            tone={banner.tone}
            title={banner.title}
            description={banner.message}
            action={
              banner.tone === 'danger' ? (
                <Button type="button" variant="link" size="sm" onClick={submit}>
                  Thử lại
                </Button>
              ) : undefined
            }
          />
        ) : null}
        <Button type="submit" className="self-start" loading={invite.isPending}>
          Gửi lời mời
        </Button>
      </form>
    </section>
  );
}

type StatusTarget = { member: EventMember; action: EventMemberAction };

function MemberRow({
  member,
  eventState,
  onEdit,
  onAction,
}: {
  member: EventMember;
  eventState: MemberEventState;
  onEdit: (member: EventMember) => void;
  onAction: (target: StatusTarget) => void;
}) {
  const view = memberRowView(member, eventState);
  return (
    <li className="flex min-w-0 flex-col gap-2 py-3" data-slot="event-member-row">
      <div className="flex min-w-0 flex-col gap-1">
        <span data-slot="event-member-name" className="text-body break-words">
          {view.label}
        </span>
        {view.contact ? (
          <span data-slot="event-member-contact" className="text-meta break-all text-muted-foreground">
            {view.contact}
          </span>
        ) : null}
        <PermissionBadges labels={view.permissions} />
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <StatusBadge tone={view.badge.tone}>{view.badge.label}</StatusBadge>
          <span data-slot="event-member-joined" className="text-meta text-muted-foreground tabular-nums">
            {view.joined}
          </span>
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap items-start gap-2">
        {view.canEdit ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-label={`Sửa quyền ${view.label}`}
            onClick={() => onEdit(member)}
          >
            Sửa quyền
          </Button>
        ) : null}
        <ActionWithReason reason={view.disabledReason}>
          {(reasonId) => (
            <Button
              type="button"
              variant={view.action === EventMemberAction.REVOKE ? 'destructive' : 'secondary'}
              size="sm"
              disabled={view.disabledReason !== null}
              aria-label={`${view.actionLabel} ${view.label}`}
              aria-describedby={reasonId}
              onClick={() => onAction({ member, action: view.action })}
            >
              {view.actionLabel}
            </Button>
          )}
        </ActionWithReason>
      </div>
    </li>
  );
}

/** Dùng chung: đóng hộp, toast và tải lại khi dữ liệu trên trang đã cũ; trả `true` khi đã xử lý. */
function useStaleHandler(orgId: string, eventId: string) {
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  return (error: unknown, onClose: () => void): boolean => {
    if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) {
      goToLogin();
      return true;
    }
    const stale = memberStaleMessage(error);
    if (!stale) return false;
    onClose();
    toast.info(stale);
    if (isEventStale(error)) {
      void queryClient.invalidateQueries({ queryKey: eventQueryKey(orgId, eventId) });
      void queryClient.invalidateQueries({ queryKey: eventsQueryKey(orgId) });
    }
    void queryClient.invalidateQueries({ queryKey: eventMembersQueryKey(orgId, eventId) });
    return true;
  };
}

function MemberStatusDialog({
  orgId,
  eventId,
  target,
  open,
  onClose,
}: {
  orgId: string;
  eventId: string;
  target: StatusTarget | null;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const handleStale = useStaleHandler(orgId, eventId);
  const mutation = useMutation({
    mutationFn: ({ member, action }: StatusTarget) => setEventMemberStatus(orgId, eventId, member.id, action),
    onSuccess: (_data, { member, action }) => {
      onClose();
      toast.success(memberDialogView(action, memberName(member)).success);
      void queryClient.invalidateQueries({ queryKey: eventMembersQueryKey(orgId, eventId) });
    },
    onError: (error) => void handleStale(error, onClose),
  });
  const error = mutation.error;
  const failure = error && !handledElsewhere(error) && !memberStaleMessage(error) ? error : null;
  const view = target ? memberDialogView(target.action, memberName(target.member)) : null;
  return (
    <ConfirmDialog
      open={open && target !== null}
      onOpenChange={(next) => {
        if (next) return;
        mutation.reset();
        onClose();
      }}
      title={view?.title ?? ''}
      titleClassName="break-words"
      description={view?.description ?? ''}
      descriptionClassName="break-words"
      confirmLabel={view?.confirmLabel ?? ''}
      confirmVariant={view?.confirmVariant}
      onConfirm={() => target && mutation.mutate(target)}
      pending={mutation.isPending}
      failureTitle={view?.failureTitle ?? ''}
      failure={failure && messageOf(failure)}
    />
  );
}

/** Hộp "Sửa quyền": cùng nhóm chọn quyền với form mời. Không đổi gì thì chỉ đóng. */
function EditPermissionsDialog({
  orgId,
  eventId,
  member,
  open,
  onClose,
}: {
  orgId: string;
  eventId: string;
  member: EventMember | null;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const handleStale = useStaleHandler(orgId, eventId);
  const [selection, setSelection] = useState<PermissionSelection>(DEFAULT_SELECTION);
  const [forMember, setForMember] = useState<string | null>(null);
  const [permissionsError, setPermissionsError] = useState<string | null>(null);
  // Mỗi lần mở cho một thành viên: nạp tập quyền đang có của người đó.
  const openKey = open && member ? member.id : null;
  if (openKey !== forMember) {
    setForMember(openKey);
    if (member && openKey) setSelection(selectionOf(member.permissions));
    setPermissionsError(null);
  }

  const mutation = useMutation({
    mutationFn: ({ target, permissions }: { target: EventMember; permissions: ReturnType<typeof permissionsOf> }) =>
      updateEventMember(orgId, eventId, target.id, { permissions }),
    onSuccess: (_data, { target }) => {
      onClose();
      toast.success(`Đã cập nhật quyền của ${memberName(target)}.`);
      void queryClient.invalidateQueries({ queryKey: eventMembersQueryKey(orgId, eventId) });
    },
    onError: (error) => {
      if (handleStale(error, onClose)) return;
      // Chỉ lỗi api chỉ đúng vào `permissions` mới hiện tại nhóm quyền; lỗi kiểm dữ liệu khác báo chung trong hộp.
      if (validationFieldOf(error) === 'permissions') setPermissionsError(PERMISSIONS_REQUIRED);
    },
  });

  const permissions = permissionsOf(selection);
  const confirm = () => {
    if (!member) return;
    if (permissions.length === 0) {
      setPermissionsError(PERMISSIONS_REQUIRED);
      mutation.reset();
      return;
    }
    if (samePermissions(permissions, member.permissions)) {
      onClose();
      return;
    }
    mutation.mutate({ target: member, permissions });
  };

  const error = mutation.error;
  const failure =
    error &&
    !handledElsewhere(error) &&
    !memberStaleMessage(error) &&
    validationFieldOf(error) !== 'permissions'
      ? error
      : null;
  const name = member ? memberName(member) : '';
  return (
    <ConfirmDialog
      open={open && member !== null}
      onOpenChange={(next) => {
        if (next) return;
        mutation.reset();
        onClose();
      }}
      title={`Sửa quyền của ${name}`}
      titleClassName="break-words"
      description="Quyền mới có hiệu lực từ thao tác kế tiếp của người này."
      confirmLabel="Lưu quyền"
      confirmVariant="primary-on-light"
      onConfirm={confirm}
      pending={mutation.isPending}
      failureTitle="Chưa lưu được quyền"
      failure={failure && messageOf(failure)}
      asForm
    >
      <MemberPermissionsField
        value={selection}
        onChange={(next) => {
          setSelection(next);
          if (permissionsError) setPermissionsError(null);
        }}
        error={permissionsError}
        disabled={mutation.isPending}
      />
      {member && permissions.length > 0 && losesEventEdit(member.permissions, permissions) ? (
        <p data-slot="member-loses-edit" className="text-meta text-muted-foreground">
          {LOSES_EDIT_NOTE}
        </p>
      ) : null}
    </ConfirmDialog>
  );
}

function RevokeInvitationDialog({
  orgId,
  eventId,
  invitation,
  open,
  onClose,
}: {
  orgId: string;
  eventId: string;
  invitation: EventInvitation | null;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const listKey = eventMembersQueryKey(orgId, eventId);
  const mutation = useMutation({
    mutationFn: (target: EventInvitation) => revokeEventInvitation(orgId, eventId, target.id),
    onSuccess: (_data, target) => {
      onClose();
      toast.success(revokeInvitationDialog(target.email).success);
      void queryClient.invalidateQueries({ queryKey: listKey });
    },
    onError: (error) => {
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) goToLogin();
      else if (isGone(error)) {
        onClose();
        toast.info(INVITATION_GONE_MESSAGE);
        void queryClient.invalidateQueries({ queryKey: listKey });
      }
    },
  });
  const error = mutation.error;
  const failure = error && !handledElsewhere(error) && !isGone(error) ? error : null;
  const view = invitation ? revokeInvitationDialog(invitation.email) : null;
  return (
    <ConfirmDialog
      open={open && invitation !== null}
      onOpenChange={(next) => {
        if (next) return;
        mutation.reset();
        onClose();
      }}
      title={view?.title ?? ''}
      description={view?.description ?? ''}
      descriptionClassName="break-words"
      confirmLabel={view?.confirmLabel ?? ''}
      onConfirm={() => invitation && mutation.mutate(invitation)}
      pending={mutation.isPending}
      failureTitle={view?.failureTitle ?? ''}
      failure={failure && messageOf(failure)}
    />
  );
}

function InvitationRow({
  invitation,
  now,
  resentAt,
  resending,
  resendDisabled,
  onResend,
  onRevoke,
}: {
  invitation: EventInvitation;
  now: Date;
  /** Lần "Gửi lại" gần nhất ở trang này (ms), nếu có. */
  resentAt: number | null;
  resending: boolean;
  /** Đang gửi lại một lời mời khác: nút của hàng này tắt (mỗi lúc một lệnh gửi lại). */
  resendDisabled: boolean;
  onResend: (i: EventInvitation) => void;
  onRevoke: (i: EventInvitation) => void;
}) {
  const view = invitationRowView(invitation, now, resentAt);
  return (
    <li className="flex min-w-0 flex-col gap-2 py-3" data-slot="event-invitation-row">
      <div className="flex min-w-0 flex-col gap-1">
        <span data-slot="event-invitation-email" className="text-body break-all">
          {view.email}
        </span>
        <PermissionBadges labels={view.permissions} />
        {view.emailStatus.note ? (
          <span
            data-slot="event-invitation-email-status"
            data-state={view.emailStatus.state}
            aria-live="polite"
            className={view.emailStatus.canResend ? 'text-meta text-warning-text' : 'text-meta text-muted-foreground'}
          >
            {view.emailStatus.note}
          </span>
        ) : null}
        <span data-slot="event-invitation-expires" className="text-meta text-muted-foreground tabular-nums">
          {view.expires} (giờ Việt Nam)
        </span>
      </div>
      <div className="flex min-w-0 flex-wrap items-start gap-2">
        {view.emailStatus.canResend ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={resending}
            disabled={resendDisabled}
            aria-label={`${INVITATION_RESEND_LABEL} email mời ${view.email}`}
            onClick={() => onResend(invitation)}
          >
            {INVITATION_RESEND_LABEL}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-label={`Thu hồi lời mời ${view.email}`}
          onClick={() => onRevoke(invitation)}
        >
          Thu hồi lời mời
        </Button>
      </div>
    </li>
  );
}

function ListSkeleton() {
  return (
    <div role="status" aria-busy="true" data-slot="event-members-skeleton" className={cardClass}>
      <span className="sr-only">Đang tải danh sách thành viên</span>
      <Skeleton className="h-6 w-56" />
      <Skeleton className="h-6 w-40" />
    </div>
  );
}

/** Tab "Thành viên" của Sự kiện. */
export function MembersTab({ orgId, event }: { orgId: string; event: EventDetail }) {
  const ids = useId();
  const eventId = event.id;
  const [editing, setEditing] = useState<EventMember | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [statusTarget, setStatusTarget] = useState<StatusTarget | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);
  const [revoking, setRevoking] = useState<EventInvitation | null>(null);
  const [revokeOpen, setRevokeOpen] = useState(false);

  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  /** Lần "Gửi lại" gần nhất của từng lời mời ở trang này (ms): trong 2 phút sau đó hàng hiện "Đang gửi email…". */
  const [resentAt, setResentAt] = useState<Readonly<Record<string, number>>>({});
  /** Còn lời mời "Đang gửi email…" ở lần vẽ trước: bật đồng hồ và tự tải lại danh sách để thấy kết quả. */
  const [sending, setSending] = useState(false);
  const now = useInvitationClock(sending);

  const query = useQuery({
    queryKey: eventMembersQueryKey(orgId, eventId),
    queryFn: ({ signal }) => fetchEventMembers(orgId, eventId, signal),
    refetchInterval: sending ? INVITATION_EMAIL_POLL_MS : false,
  });
  const anySending = anyInvitationSending(
    (query.data?.invitations ?? []).map((invitation) => invitationEmailView(invitation, now, resentAt[invitation.id] ?? null)),
  );
  if (anySending !== sending) setSending(anySending);

  const resend = useMutation({
    mutationFn: (target: EventInvitation) => resendEventInvitation(orgId, eventId, target.id),
    onSuccess: (_data, target) => {
      setResentAt((current) => ({ ...current, [target.id]: Date.now() }));
      toast.success(INVITATION_RESENT_TOAST);
      void queryClient.invalidateQueries({ queryKey: eventMembersQueryKey(orgId, eventId) });
    },
    onError: (error) => {
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) return goToLogin();
      if (handledElsewhere(error)) return;
      const failure = resendFailure(error);
      if (failure.kind === 'stale') {
        toast.info(failure.message);
        void queryClient.invalidateQueries({ queryKey: eventMembersQueryKey(orgId, eventId) });
      } else toast.error(INVITATION_RESEND_FAILED_TITLE, { description: failure.message });
    },
  });
  const eventState: MemberEventState = { cancelled: event.status === 'cancelled', ended: isEventEnded(event) };

  let body;
  if (query.data) {
    const { members, invitations } = query.data;
    body =
      members.length === 0 && invitations.length === 0 ? (
        <div className={cardClass} data-slot="event-members-empty">
          <EmptyState icon={UserPlus} title={NO_EVENT_MEMBERS} />
        </div>
      ) : (
        <>
          {members.length > 0 ? (
            <section aria-labelledby={`${ids}-members`} data-slot="event-member-list" className={cardClass}>
              <h2 id={`${ids}-members`} className="text-title">
                Thành viên
              </h2>
              <ul className="flex min-w-0 flex-col divide-y divide-border">
                {members.map((member) => (
                  <MemberRow
                    key={member.id}
                    member={member}
                    eventState={eventState}
                    onEdit={(next) => {
                      setEditing(next);
                      setEditOpen(true);
                    }}
                    onAction={(next) => {
                      setStatusTarget(next);
                      setStatusOpen(true);
                    }}
                  />
                ))}
              </ul>
            </section>
          ) : null}
          {invitations.length > 0 ? (
            <section aria-labelledby={`${ids}-invitations`} data-slot="event-invitation-list" className={cardClass}>
              <h2 id={`${ids}-invitations`} className="text-title">
                Lời mời đang chờ
              </h2>
              <ul className="flex min-w-0 flex-col divide-y divide-border">
                {invitations.map((invitation) => (
                  <InvitationRow
                    key={invitation.id}
                    invitation={invitation}
                    now={now}
                    resentAt={resentAt[invitation.id] ?? null}
                    resending={resend.isPending && resend.variables?.id === invitation.id}
                    resendDisabled={resend.isPending && resend.variables?.id !== invitation.id}
                    onResend={(next) => {
                      if (!resend.isPending) resend.mutate(next);
                    }}
                    onRevoke={(next) => {
                      setRevoking(next);
                      setRevokeOpen(true);
                    }}
                  />
                ))}
              </ul>
            </section>
          ) : null}
        </>
      );
  } else if (query.isError && !handledElsewhere(query.error)) {
    body = (
      <StatusBanner
        tone="danger"
        title="Chưa tải được danh sách thành viên"
        description={messageOf(query.error)}
        action={
          <Button type="button" variant="link" size="sm" loading={query.isFetching} onClick={() => void query.refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  } else {
    body = <ListSkeleton />;
  }

  return (
    <div className="flex min-w-0 flex-col gap-section" data-slot="event-members-tab">
      <InviteForm orgId={orgId} eventId={eventId} />
      {body}
      <EditPermissionsDialog
        orgId={orgId}
        eventId={eventId}
        member={editing}
        open={editOpen}
        onClose={() => setEditOpen(false)}
      />
      <MemberStatusDialog
        orgId={orgId}
        eventId={eventId}
        target={statusTarget}
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
      />
      <RevokeInvitationDialog
        orgId={orgId}
        eventId={eventId}
        invitation={revoking}
        open={revokeOpen}
        onClose={() => setRevokeOpen(false)}
      />
    </div>
  );
}
