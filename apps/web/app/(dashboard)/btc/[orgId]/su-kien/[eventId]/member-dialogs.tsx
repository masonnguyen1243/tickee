'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ErrorCode, EventMemberAction, type EventMember, type EventPermission } from '@tickee/contracts';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/tickee/confirm-dialog';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { eventQueryKey, eventsQueryKey } from '@/lib/event/api';
import type { EventAccessPhase } from '@/lib/organizer/event-access-window';
import { eventMembersQueryKey, setEventMemberStatus, updateEventMember } from '@/lib/organizer/event-members-api';
import {
  isEventStale,
  LOSES_EDIT_NOTE,
  losesEventEdit,
  memberDialogView,
  memberName,
  memberStaleMessage,
  PERMISSIONS_REQUIRED,
  permissionLockOf,
  permissionsOf,
  samePermissions,
  selectionOf,
  validationFieldOf,
  type PermissionSelection,
} from '@/lib/organizer/event-members-view';
import { memberAccountsQueryKey } from '@/lib/organizer/member-accounts';

import { MemberPermissionsField } from './member-permissions-field';

/*
 * Các `Dialog` của tab "Thành viên" (Story 10.2, 11.3): "Thu hồi" / "Khôi phục" (copy theo EXPERIENCE.md) và "Sửa quyền"
 * (cùng nhóm radio + checkbox như form gán; không cần xác nhận lại, 11/12/2026).
 */

export type StatusTarget = { member: EventMember; action: EventMemberAction };

/** Tải lại danh sách thành viên của Sự kiện và danh sách Tài khoản Thành viên của BTC (Sự kiện đang gán đổi theo). */
export function useRefreshMembers(orgId: string, eventId: string) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: eventMembersQueryKey(orgId, eventId) });
    void queryClient.invalidateQueries({ queryKey: memberAccountsQueryKey(orgId) });
  };
}

/** Dùng chung: đóng hộp, toast và tải lại khi dữ liệu trên trang đã cũ; trả `true` khi đã xử lý. */
export function useStaleHandler(orgId: string, eventId: string) {
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const refresh = useRefreshMembers(orgId, eventId);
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
    refresh();
    return true;
  };
}

export function MemberStatusDialog({
  orgId,
  eventId,
  eventName,
  target,
  open,
  onClose,
}: {
  orgId: string;
  eventId: string;
  eventName: string;
  target: StatusTarget | null;
  open: boolean;
  onClose: () => void;
}) {
  const refresh = useRefreshMembers(orgId, eventId);
  const handleStale = useStaleHandler(orgId, eventId);
  const mutation = useMutation({
    mutationFn: ({ member, action }: StatusTarget) => setEventMemberStatus(orgId, eventId, member.id, action),
    onSuccess: (_data, { member, action }) => {
      onClose();
      toast.success(memberDialogView(action, memberName(member), eventName).success);
      refresh();
    },
    onError: (error) => void handleStale(error, onClose),
  });
  const error = mutation.error;
  const failure = error && !handledElsewhere(error) && !memberStaleMessage(error) ? error : null;
  const view = target ? memberDialogView(target.action, memberName(target.member), eventName) : null;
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
      cancelLabel={view?.cancelLabel}
      confirmVariant={view?.confirmVariant}
      onConfirm={() => target && mutation.mutate(target)}
      pending={mutation.isPending}
      failureTitle={view?.failureTitle ?? ''}
      failure={failure && messageOf(failure)}
    />
  );
}

/**
 * Hộp "Sửa quyền": cùng nhóm chọn quyền với form gán. Không đổi gì thì chỉ đóng. Lưu gửi thẳng, không xác nhận lại
 * (11/12/2026), kể cả tập có quyền ngoài Soát vé.
 */
export function EditPermissionsDialog({
  orgId,
  eventId,
  member,
  phase,
  open,
  onClose,
}: {
  orgId: string;
  eventId: string;
  member: EventMember | null;
  /** Pha cửa sổ quyền (Story 11.4): không cấp thêm quyền đã khóa; quyền đang có vẫn giữ hoặc bỏ được. */
  phase: EventAccessPhase;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open && member !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent data-slot="edit-permissions-dialog">
        {open && member ? (
          <EditPermissionsFlow
            key={member.id}
            orgId={orgId}
            eventId={eventId}
            member={member}
            phase={phase}
            onClose={onClose}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function EditPermissionsFlow({
  orgId,
  eventId,
  member,
  phase,
  onClose,
}: {
  orgId: string;
  eventId: string;
  member: EventMember;
  phase: EventAccessPhase;
  onClose: () => void;
}) {
  const refresh = useRefreshMembers(orgId, eventId);
  const handleStale = useStaleHandler(orgId, eventId);
  const [selection, setSelection] = useState<PermissionSelection>(() => selectionOf(member.permissions));
  const [permissionsError, setPermissionsError] = useState<string | null>(null);
  const name = memberName(member);

  const mutation = useMutation({
    mutationFn: (permissions: EventPermission[]) => updateEventMember(orgId, eventId, member.id, { permissions }),
    onSuccess: () => {
      onClose();
      toast.success(`Đã cập nhật quyền của ${name}.`);
      refresh();
    },
    onError: (error) => {
      if (handleStale(error, onClose)) return;
      // Chỉ lỗi api chỉ đúng vào `permissions` mới hiện tại nhóm quyền; lỗi kiểm dữ liệu khác báo chung trong hộp.
      if (validationFieldOf(error) === 'permissions') setPermissionsError(PERMISSIONS_REQUIRED);
    },
  });

  const permissions = permissionsOf(selection);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mutation.isPending) return;
    if (permissions.length === 0) {
      setPermissionsError(PERMISSIONS_REQUIRED);
      mutation.reset();
      return;
    }
    if (samePermissions(permissions, member.permissions)) {
      onClose();
      return;
    }
    mutation.mutate(permissions);
  };

  const error = mutation.error;
  const failure =
    error &&
    !handledElsewhere(error) &&
    !memberStaleMessage(error) &&
    validationFieldOf(error) !== 'permissions'
      ? error
      : null;
  return (
    <>
      <DialogHeader>
        <DialogTitle className="break-words">{`Sửa quyền của ${name}`}</DialogTitle>
        <DialogDescription>Quyền mới có hiệu lực từ thao tác kế tiếp của người này.</DialogDescription>
      </DialogHeader>
      <form noValidate onSubmit={submit} className="flex flex-col gap-stack">
        <MemberPermissionsField
          value={selection}
          onChange={(next) => {
            setSelection(next);
            if (permissionsError) setPermissionsError(null);
          }}
          error={permissionsError}
          disabled={mutation.isPending}
          lock={permissionLockOf(phase, member.permissions)}
        />
        {permissions.length > 0 && losesEventEdit(member.permissions, permissions) ? (
          <p data-slot="member-loses-edit" className="text-body-sm text-muted-foreground">
            {LOSES_EDIT_NOTE}
          </p>
        ) : null}
        {failure ? <StatusBanner tone="danger" title="Chưa lưu được quyền" description={messageOf(failure)} /> : null}
        <DialogFooter>
          <Button type="submit" variant="primary" className="w-full" loading={mutation.isPending}>
            Lưu quyền
          </Button>
          <Button type="button" variant="secondary" className="w-full" disabled={mutation.isPending} onClick={onClose}>
            Hủy
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
