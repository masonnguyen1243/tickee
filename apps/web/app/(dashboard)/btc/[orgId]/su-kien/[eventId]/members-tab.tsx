'use client';

import { useQuery } from '@tanstack/react-query';
import type { EventDetail, EventMember } from '@tickee/contracts';
import { UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';

import { EmptyState } from '@/components/tickee/empty-state';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { eventMembersQueryKey, fetchEventMembers } from '@/lib/organizer/event-members-api';
import { ACCESS_WINDOW_CLOSED_NOTE, eventAccessPhase } from '@/lib/organizer/event-access-window';
import { CREATE_MEMBER_ACCOUNT_LINK, NO_EVENT_MEMBERS, type MemberEventState } from '@/lib/organizer/event-members-view';
import { fetchMemberAccounts, memberAccountsQueryKey } from '@/lib/organizer/member-accounts';

import { MemberAssignForm } from './member-assign-form';
import { EditPermissionsDialog, MemberStatusDialog, type StatusTarget } from './member-dialogs';
import { MemberRow } from './member-row';

/*
 * Tab "Thành viên" của Sự kiện (Story 10.2, 11.3, chỉ Owner, mẫu `event-members`): form gán Tài khoản Thành viên
 * (`member-assign-form.tsx`), danh sách thành viên ("Sửa quyền", "Thu hồi" / "Khôi phục"; `member-row.tsx`) và các
 * `Dialog` (`member-dialogs.tsx`). Lời mời email và danh sách lời mời đang chờ đã bỏ khỏi web (Story 11.3; route gỡ ở
 * Story 11.5). Mọi thao tác xong thì tải lại danh sách (không tải lại trang).
 */

const cardClass = 'flex min-w-0 flex-col gap-stack rounded-lg bg-card p-card-padding shadow-card';

/** Trang Thành viên cấp BTC (tạo Tài khoản Thành viên). */
export const memberAccountsPath = (orgId: string) => `/btc/${orgId}/thanh-vien`;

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
    // BTC chưa có Tài khoản Thành viên: chưa gán ai thì `empty-state` mang link; còn dòng cũ thì link ở chỗ form gán.
    if (members.length > 0) {
      form = (
        <div className={cardClass} data-slot="member-assign-no-accounts">
          <p className="text-body text-muted-foreground">BTC chưa có Tài khoản Thành viên nào để gán.</p>
          <Button asChild variant="link" className="self-start">
            <Link href={memberAccountsPath(orgId)}>{CREATE_MEMBER_ACCOUNT_LINK}</Link>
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
                <Button asChild variant="link">
                  <Link href={memberAccountsPath(orgId)}>{CREATE_MEMBER_ACCOUNT_LINK}</Link>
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
