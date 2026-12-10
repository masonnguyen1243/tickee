'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ErrorCode, type EventMember, type EventPermission, type MemberAccountSummary } from '@tickee/contracts';
import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { FieldError } from '@/components/tickee/field-error';
import { ReauthStep } from '@/components/tickee/reauth-step';
import { StatusBadge } from '@/components/tickee/status-badge';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { hasErrorCode } from '@/lib/auth/api';
import { forgetGroupGrant, groupReauthToken, isReauthRequired } from '@/lib/auth/reauth';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { assignEventMember, eventMembersQueryKey, fetchEventMembers } from '@/lib/organizer/event-members-api';
import {
  ACCOUNT_LOCKED_BADGE,
  ACCOUNT_LOCKED_NOTE,
  ACCOUNT_REQUIRED,
  ASSIGN_LABEL,
  assignedMemberIdOf,
  assignedToast,
  assignFailure,
  assignOptionsOf,
  assignStateOf,
  defaultSelectionOf,
  needsGroupReauth,
  PERMISSIONS_REQUIRED,
  permissionLockOf,
  permissionsOf,
  RESTORE_WITH_PERMISSIONS_LABEL,
  type AssignFailure,
  type AssignState,
  type PermissionSelection,
} from '@/lib/organizer/event-members-view';
import type { EventAccessPhase } from '@/lib/organizer/event-access-window';
import { MEMBER_ACCOUNTS_REAUTH_SCOPE } from '@/lib/organizer/member-accounts';

import { useRefreshMembers } from './member-dialogs';
import { MemberPermissionsField } from './member-permissions-field';

/*
 * Form gán Tài khoản Thành viên vào Sự kiện (Story 11.3, mẫu `event-members`): `Combobox` mọi tài khoản chưa xóa của BTC
 * (tìm theo tên hiển thị hoặc tên đăng nhập; chữ phụ "Đã gán · {bộ quyền}" hoặc "Đã thu hồi"; badge "Đã khóa"), nhóm
 * quyền như "Sửa quyền", nút "Gán" ("Khôi phục với quyền này" với tài khoản đã thu hồi). Chọn tài khoản đã gán mở "Sửa
 * quyền" của dòng đó. Tập có quyền ngoài Soát vé: gửi kèm grant nhóm đang nhớ; api trả `REAUTH_REQUIRED` thì mở `Dialog`
 * "Nhập mật khẩu để tiếp tục", xác nhận xong gán luôn (form giữ nguyên dữ liệu). `409 EVENT_MEMBER_ASSIGNED` (dòng vừa
 * được gán với tập khác ở nơi khác): tải lại rồi mở "Sửa quyền" của dòng đó.
 */

const cardClass = 'flex min-w-0 flex-col gap-stack rounded-lg bg-card p-card-padding shadow-card';

type Request = { username: string; displayName: string; state: AssignState; permissions: EventPermission[] };

export function MemberAssignForm({
  orgId,
  eventId,
  phase,
  accounts,
  members,
  onEditMember,
}: {
  orgId: string;
  eventId: string;
  /** Pha cửa sổ quyền của Sự kiện (Story 11.4): sau mốc kết thúc tắt Soát vé, Quản lý CTV. */
  phase: EventAccessPhase;
  accounts: readonly MemberAccountSummary[];
  members: readonly EventMember[];
  /** Mở "Sửa quyền" của dòng. */
  onEditMember: (member: EventMember) => void;
}) {
  const ids = useId();
  const titleId = `${ids}-title`;
  const comboboxId = `${ids}-account`;
  const accountErrorId = `${ids}-account-error`;
  const lockedNoteId = `${ids}-locked`;
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const refresh = useRefreshMembers(orgId, eventId);
  const [username, setUsername] = useState<string | null>(null);
  const [selection, setSelection] = useState<PermissionSelection>(() => defaultSelectionOf(phase));
  const [accountError, setAccountError] = useState<string | null>(null);
  const [permissionsError, setPermissionsError] = useState<string | null>(null);
  const [banner, setBanner] = useState<Extract<AssignFailure, { at: 'banner' }> | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [lastRequest, setLastRequest] = useState<Request | null>(null);

  const options = assignOptionsOf(accounts, members);
  const comboboxOptions: ComboboxOption[] = options.map((option) => ({
    value: option.username,
    label: option.displayName,
    detail: option.username,
    keywords: [option.username],
    ...(option.hint ? { hint: option.hint } : {}),
    ...(option.locked ? { badge: <StatusBadge tone="neutral">{ACCOUNT_LOCKED_BADGE}</StatusBadge> } : {}),
  }));
  const selected = options.find((option) => option.username === username) ?? null;
  const state = selected ? assignStateOf(selected.username, members) : null;

  /** Mở "Sửa quyền" của dòng `memberId`, đọc danh sách mới nhất nếu trang chưa có dòng đó. */
  const openEditOf = async (memberId: string) => {
    const fresh = await queryClient
      .fetchQuery({
        queryKey: eventMembersQueryKey(orgId, eventId),
        queryFn: ({ signal }) => fetchEventMembers(orgId, eventId, signal),
        staleTime: 0,
      })
      .catch(() => null);
    const member = (fresh?.members ?? members).find((m) => m.id === memberId);
    if (member) onEditMember(member);
  };

  const assign = useMutation({
    mutationFn: ({ request, token }: { request: Request; token?: string }) =>
      assignEventMember(orgId, eventId, { username: request.username, permissions: request.permissions }, token),
    onSuccess: (_member, { request }) => {
      setReauthOpen(false);
      toast.success(assignedToast(request.displayName, request.state));
      setUsername(null);
      refresh();
    },
    onError: (error) => {
      if (isReauthRequired(error)) {
        forgetGroupGrant(MEMBER_ACCOUNTS_REAUTH_SCOPE);
        setReauthOpen(true);
        return;
      }
      setReauthOpen(false);
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) return goToLogin();
      if (handledElsewhere(error)) return;
      const memberId = assignedMemberIdOf(error);
      if (memberId) {
        setUsername(null);
        void openEditOf(memberId);
        return;
      }
      const failure = assignFailure(error);
      if (failure.at === 'account') {
        setAccountError(failure.message);
        refresh();
      } else if (failure.at === 'permissions') setPermissionsError(failure.message);
      else setBanner(failure);
    },
  });

  const send = (request: Request, token?: string) => {
    setBanner(null);
    const reauth = needsGroupReauth(request.permissions)
      ? (token ?? groupReauthToken(MEMBER_ACCOUNTS_REAUTH_SCOPE))
      : undefined;
    assign.mutate({ request, token: reauth });
  };

  const submit = (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (assign.isPending) return;
    const permissions = permissionsOf(selection);
    const nextAccountError = selected ? null : ACCOUNT_REQUIRED;
    const nextPermissionsError = permissions.length === 0 ? PERMISSIONS_REQUIRED : null;
    setAccountError(nextAccountError);
    setPermissionsError(nextPermissionsError);
    setBanner(null);
    if (!selected || !state || nextPermissionsError) {
      if (!selected) document.getElementById(comboboxId)?.focus();
      return;
    }
    if (state.kind === 'assigned') {
      onEditMember(state.member);
      return;
    }
    const request: Request = { username: selected.username, displayName: selected.displayName, state, permissions };
    setLastRequest(request);
    send(request);
  };

  const describedBy = [accountErrorId, selected?.locked ? lockedNoteId : null].filter(Boolean).join(' ');

  return (
    <section aria-labelledby={titleId} data-slot="event-member-assign" className={cardClass}>
      <h2 id={titleId} className="text-title">
        Gán Tài khoản Thành viên
      </h2>
      <form noValidate onSubmit={submit} aria-labelledby={titleId} className="flex min-w-0 flex-col gap-section">
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor={comboboxId}>Tài khoản</Label>
          <Combobox
            id={comboboxId}
            options={comboboxOptions}
            value={username}
            onValueChange={(next) => {
              setAccountError(null);
              setBanner(null);
              const nextState = assignStateOf(next, members);
              if (nextState.kind === 'assigned') {
                // "Đã gán · {bộ quyền}": mở "Sửa quyền" của dòng đó thay vì gán lại.
                setUsername(null);
                onEditMember(nextState.member);
                return;
              }
              setUsername(next);
            }}
            placeholder="Chọn tài khoản"
            searchPlaceholder="Tìm theo tên hoặc tên đăng nhập"
            emptyText={accounts.length === 0 ? 'Chưa có tài khoản nào.' : 'Không có tài khoản khớp.'}
            aria-describedby={describedBy || undefined}
            aria-invalid={accountError ? true : undefined}
          />
          {selected?.locked ? (
            <p id={lockedNoteId} data-slot="event-member-assign-locked" className="text-meta text-muted-foreground">
              {ACCOUNT_LOCKED_NOTE}
            </p>
          ) : null}
          <FieldError id={accountErrorId} message={accountError} />
        </div>
        <MemberPermissionsField
          value={selection}
          onChange={(next) => {
            setSelection(next);
            if (permissionsError) setPermissionsError(null);
          }}
          error={permissionsError}
          lock={permissionLockOf(phase)}
        />
        {banner ? (
          <StatusBanner
            tone={banner.tone}
            title={banner.title}
            description={banner.message}
            role="alert"
            action={
              banner.tone === 'danger' ? (
                <Button type="button" variant="link" size="sm" onClick={() => submit()}>
                  Thử lại
                </Button>
              ) : undefined
            }
          />
        ) : null}
        <Button type="submit" className="self-start" loading={assign.isPending && !reauthOpen}>
          {state?.kind === 'revoked' ? RESTORE_WITH_PERMISSIONS_LABEL : ASSIGN_LABEL}
        </Button>
      </form>
      <Dialog
        open={reauthOpen}
        onOpenChange={(next) => {
          if (!next && !assign.isPending) setReauthOpen(false);
        }}
      >
        <DialogContent data-slot="event-member-assign-reauth">
          {reauthOpen ? (
            <ReauthStep
              onConfirmed={(token) => lastRequest && send(lastRequest, token)}
              onBack={() => setReauthOpen(false)}
              pending={assign.isPending}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
