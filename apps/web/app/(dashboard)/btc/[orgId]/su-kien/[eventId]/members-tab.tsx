'use client';

import { useQuery } from '@tanstack/react-query';
import type { EventDetail, EventMember } from '@tickee/contracts';
import { UserPlus } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

import { useCurrentOrganization } from '@/components/tickee/current-organization';
import { EmptyState } from '@/components/tickee/empty-state';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { eventMembersQueryKey, fetchEventMembers } from '@/lib/organizer/event-members-api';
import { ACCESS_WINDOW_CLOSED_NOTE, eventAccessPhase } from '@/lib/organizer/event-access-window';
import { CREATE_MEMBER_ACCOUNT_LINK, NO_EVENT_MEMBERS, type MemberEventState } from '@/lib/organizer/event-members-view';
import { fetchMemberAccounts, memberAccountCounter, memberAccountsQueryKey } from '@/lib/organizer/member-accounts';

import { MemberAccountForm } from '../../thanh-vien/member-account-form';

import { MemberAssignForm } from './member-assign-form';
import { EditPermissionsDialog, MemberStatusDialog, useRefreshMembers, type StatusTarget } from './member-dialogs';
import { MemberRow } from './member-row';

/*
 * Tab "Thành viên" của Sự kiện (Story 10.2, 11.3, chỉ Owner, mẫu `event-members`): form gán Tài khoản Thành viên
 * (`member-assign-form.tsx`), danh sách thành viên ("Sửa quyền", "Thu hồi" / "Khôi phục"; `member-row.tsx`) và các
 * `Dialog` (`member-dialogs.tsx`). Mọi thao tác xong thì tải lại danh sách (không tải lại trang). Nút "Tạo Tài khoản Thành
 * viên" mở hộp tạo tài khoản của BTC ngay tại tab (`member-account-form.tsx`), không phải sang trang Thành viên.
 */

const cardClass = 'flex min-w-0 flex-col gap-stack rounded-xl bg-card p-card-padding shadow-card';

function ListSkeleton() {
  return (
    <div role="status" aria-busy="true" data-slot="event-members-skeleton" className={cardClass}>
      <span className="sr-only">Đang tải danh sách thành viên</span>
      <Skeleton className="h-6 w-56" />
      <Skeleton className="h-6 w-40" />
    </div>
  );
}

function LoadError({ title, error, retrying, onRetry }: { title: string; error: unknown; retrying: boolean; onRetry: () => void }) {
  return (
    <StatusBanner
      tone="danger"
      title={title}
      description={messageOf(error)}
      action={
        <Button type="button" variant="link" size="sm" loading={retrying} onClick={onRetry}>
          Thử lại
        </Button>
      }
    />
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
  // Hộp "Tạo tài khoản" của trang Thành viên cấp BTC, mở ngay tại tab (29/12/2026): tạo xong thì danh sách tải lại và
  // tài khoản mới được chọn sẵn ở form gán.
  const organization = useCurrentOrganization();
  const refresh = useRefreshMembers(orgId, eventId);
  const [creating, setCreating] = useState(false);
  const [createdUsername, setCreatedUsername] = useState<string | null>(null);
  const openCreate = () => setCreating(true);

  const query = useQuery({
    queryKey: eventMembersQueryKey(orgId, eventId),
    queryFn: ({ signal }) => fetchEventMembers(orgId, eventId, signal),
  });
  const accountsQuery = useQuery({
    queryKey: memberAccountsQueryKey(orgId),
    queryFn: ({ signal }) => fetchMemberAccounts(orgId, signal),
  });
  // Story 11.4: pha cửa sổ quyền của người không phải Owner (đã kết thúc hoặc đã hủy → `ended`, quá ân hạn → `closed`).
  const eventState: MemberEventState = { phase: eventAccessPhase(event) };
  const openEdit = (member: EventMember) => {
    setEditing(member);
    setEditOpen(true);
  };

  const members = query.data?.members ?? null;
  const accounts = accountsQuery.data?.accounts ?? null;

  const noAccounts = accounts !== null && accounts.length === 0;
  let form: ReactNode = null;
  if (eventState.phase === 'closed') {
    // Sau ân hạn mọi quyền đã hết: form gán ẩn.
    form = (
      <div className={cardClass} data-slot="member-assign-closed">
        <p className="text-body text-muted-foreground">{ACCESS_WINDOW_CLOSED_NOTE}</p>
      </div>
    );
  } else if (members && noAccounts) {
    // BTC chưa có Tài khoản Thành viên: chưa gán ai thì `empty-state` mang nút tạo; còn dòng cũ thì nút ở chỗ form gán.
    if (members.length > 0) {
      form = (
        <div className={cardClass} data-slot="member-assign-no-accounts">
          <p className="text-body text-muted-foreground">BTC chưa có Tài khoản Thành viên nào để gán.</p>
          <Button type="button" variant="link" className="self-start" onClick={openCreate}>
            {CREATE_MEMBER_ACCOUNT_LINK}
          </Button>
        </div>
      );
    }
  } else if (members && accounts) {
    form = (
      <MemberAssignForm
        orgId={orgId}
        eventId={eventId}
        phase={eventState.phase}
        accounts={accounts}
        members={members}
        onEditMember={openEdit}
        onCreateAccount={openCreate}
        createdUsername={createdUsername}
        onCreatedUsernameUsed={() => setCreatedUsername(null)}
      />
    );
  } else if (accountsQuery.isError && !handledElsewhere(accountsQuery.error)) {
    form = (
      <LoadError
        title="Chưa tải được danh sách tài khoản"
        error={accountsQuery.error}
        retrying={accountsQuery.isFetching}
        onRetry={() => void accountsQuery.refetch()}
      />
    );
  } else if (members && accountsQuery.isPending) {
    form = (
      <div role="status" aria-busy="true" data-slot="member-assign-skeleton" className={cardClass}>
        <span className="sr-only">Đang tải danh sách tài khoản</span>
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-control-height w-full" />
      </div>
    );
  }

  let body;
  if (members) {
    body =
      members.length === 0 ? (
        <div className={cardClass} data-slot="event-members-empty">
          <EmptyState
            icon={UserPlus}
            title={NO_EVENT_MEMBERS}
            action={
              noAccounts ? (
                <Button type="button" variant="link" onClick={openCreate}>
                  {CREATE_MEMBER_ACCOUNT_LINK}
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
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
                onEdit={openEdit}
                onAction={(next) => {
                  setStatusTarget(next);
                  setStatusOpen(true);
                }}
              />
            ))}
          </ul>
        </section>
      );
  } else if (query.isError && !handledElsewhere(query.error)) {
    body = (
      <LoadError
        title="Chưa tải được danh sách thành viên"
        error={query.error}
        retrying={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    );
  } else {
    body = <ListSkeleton />;
  }

  return (
    <div className="flex min-w-0 flex-col gap-section" data-slot="event-members-tab">
      {form}
      {body}
      <EditPermissionsDialog
        orgId={orgId}
        eventId={eventId}
        member={editing}
        phase={eventState.phase}
        open={editOpen}
        onClose={() => setEditOpen(false)}
      />
      <MemberAccountForm
        open={creating}
        onOpenChange={setCreating}
        orgId={orgId}
        organizationName={organization.name}
        prefix={accountsQuery.data?.prefix ?? null}
        full={accountsQuery.data ? memberAccountCounter(accountsQuery.data.count, accountsQuery.data.limit).full : false}
        onChanged={refresh}
        onCreated={setCreatedUsername}
        // Đóng hộp: focus về ô "Tài khoản" của form gán nếu có (nút đã mở hộp có thể không còn sau khi tạo xong).
        onCloseAutoFocus={(closeEvent) => {
          const combobox = document.querySelector<HTMLElement>('[data-slot="event-member-assign"] [role="combobox"]');
          if (!combobox) return;
          closeEvent.preventDefault();
          combobox.focus();
        }}
      />
      <MemberStatusDialog
        orgId={orgId}
        eventId={eventId}
        eventName={event.name}
        target={statusTarget}
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
      />
    </div>
  );
}
