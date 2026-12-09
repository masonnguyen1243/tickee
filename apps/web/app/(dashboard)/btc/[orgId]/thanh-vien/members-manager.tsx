'use client';

import { useQuery } from '@tanstack/react-query';
import type { OrganizationMember } from '@tickee/contracts';
import { UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useId } from 'react';

import { useCurrentOrganization } from '@/components/tickee/current-organization';
import { EmptyState } from '@/components/tickee/empty-state';
import { PageHeading } from '@/components/tickee/page-heading';
import { StatusBadge } from '@/components/tickee/status-badge';
import { StatusBanner } from '@/components/tickee/status-banner';
import type { StatusTone } from '@/components/tickee/tone';
import { Button } from '@/components/ui/button';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import {
  fetchMembers,
  fetchOrganizationEventMembers,
  membersQueryKey,
  organizationEventMembersQueryKey,
} from '@/lib/organizer/api';
import { memberRowLines } from '@/lib/organizer/member-label';
import {
  boardEventView,
  EVENT_MEMBERS_BOARD_DESCRIPTION,
  EVENT_MEMBERS_BOARD_TITLE,
  MANAGE_EVENT_MEMBERS_LABEL,
  NO_EVENT_MEMBERS_HINT,
  NO_EVENT_MEMBERS_IN_ORGANIZATION,
  type BoardEventView,
  type BoardMemberView,
} from '@/lib/organizer/members-view';
import { roleLabel } from '@/lib/organizer/nav';

import { assignedEventBadge } from '../su-kien/event-status';

const cardClass = 'flex min-w-0 flex-col gap-stack rounded-lg bg-card p-card-padding shadow-card';

function MemberRow({ member }: { member: OrganizationMember }) {
  const lines = memberRowLines(member);
  return (
    <li className="flex items-center gap-3 py-3" data-slot="member-row">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span data-slot="member-primary" className="text-body break-all">
          {lines.primary}
        </span>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <StatusBadge tone="success">{roleLabel(member.role)}</StatusBadge>
          {lines.secondary ? (
            <span data-slot="member-secondary" className="text-meta break-all text-muted-foreground">
              {lines.secondary}
            </span>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/** Một người ở một Sự kiện: tên, liên hệ, bộ quyền, trạng thái. Chỉ đọc, không có nút nào. */
function BoardMemberRow({ member }: { member: BoardMemberView }) {
  return (
    <li className="flex min-w-0 flex-col gap-1 py-3" data-slot="board-member-row">
      <span data-slot="board-member-name" className="text-body break-words">
        {member.label}
      </span>
      {member.contact ? (
        <span data-slot="board-member-contact" className="text-meta break-all text-muted-foreground">
          {member.contact}
        </span>
      ) : null}
      <div data-slot="board-member-permissions" className="flex min-w-0 flex-wrap gap-1">
        {member.permissions.map((label) => (
          <StatusBadge key={label} tone="neutral">
            {label}
          </StatusBadge>
        ))}
      </div>
      <div>
        <StatusBadge tone={member.badge.tone}>{member.badge.label}</StatusBadge>
      </div>
    </li>
  );
}

/** Một Sự kiện của bảng: tên, trạng thái, link sang tab Thành viên của Sự kiện, rồi từng người. */
function BoardEvent({ event, badge }: { event: BoardEventView; badge: { label: string; tone: StatusTone } }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} data-slot="board-event" className={cardClass}>
      <div className="flex min-w-0 flex-col gap-2">
        <h3 id={titleId} className="text-title break-words">
          {event.name}
        </h3>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
          <span data-slot="board-event-summary" className="text-meta text-muted-foreground tabular-nums">
            {event.summary}
          </span>
        </div>
        <Button asChild variant="link" size="sm" className="self-start">
          <Link href={event.href} aria-label={`${MANAGE_EVENT_MEMBERS_LABEL} của ${event.name}`}>
            {MANAGE_EVENT_MEMBERS_LABEL}
          </Link>
        </Button>
      </div>
      <ul className="flex min-w-0 flex-col divide-y divide-border">
        {event.members.map((member) => (
          <BoardMemberRow key={member.id} member={member} />
        ))}
      </ul>
    </section>
  );
}

function ListSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-stack">
      <span className="sr-only">Đang tải</span>
      <div aria-hidden="true" className="h-24 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}

/**
 * Trang Thành viên (chỉ Owner, FR-4): dòng Owner, rồi bảng chỉ đọc "ai đang ở Sự kiện nào" (Story 10.5-c): mỗi Sự kiện có
 * thành viên một thẻ với tên, trạng thái, từng người (tên, email hoặc số điện thoại, bộ quyền, "Đang hoạt động" / "Đã thu
 * hồi" / "Đã rời") và link sang tab Thành viên của Sự kiện đó. Không có thao tác nào ở đây: mời, sửa quyền, thu hồi, khôi
 * phục ở tab Thành viên của từng Sự kiện.
 */
export function MembersManager() {
  const organization = useCurrentOrganization();
  const orgId = organization.id;
  const titleId = useId();
  const boardTitleId = useId();

  const list = useQuery({ queryKey: membersQueryKey(orgId), queryFn: ({ signal }) => fetchMembers(orgId, signal) });
  const board = useQuery({
    queryKey: organizationEventMembersQueryKey(orgId),
    queryFn: ({ signal }) => fetchOrganizationEventMembers(orgId, signal),
  });

  let members;
  if (list.data) {
    members = (
      <section aria-labelledby={titleId} className="flex flex-col gap-2">
        <h2 id={titleId} className="text-title">
          Thành viên
        </h2>
        <ul className="flex flex-col divide-y divide-border rounded-lg bg-card px-card-padding shadow-card">
          {list.data.members.map((member) => (
            <MemberRow key={member.id} member={member} />
          ))}
        </ul>
      </section>
    );
  } else if (list.isError && !handledElsewhere(list.error)) {
    members = (
      <StatusBanner
        tone="danger"
        title="Chưa tải được danh sách thành viên"
        description={messageOf(list.error)}
        action={
          <Button type="button" variant="link" size="sm" onClick={() => void list.refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  } else {
    members = <ListSkeleton />;
  }

  let events;
  if (board.data) {
    events =
      board.data.events.length === 0 ? (
        <EmptyState
          icon={UserPlus}
          title={NO_EVENT_MEMBERS_IN_ORGANIZATION}
          description={NO_EVENT_MEMBERS_HINT}
          className="rounded-lg bg-card px-card-padding shadow-card"
        />
      ) : (
        <div className="flex min-w-0 flex-col gap-stack">
          {board.data.events.map((event) => (
            <BoardEvent key={event.eventId} event={boardEventView(orgId, event)} badge={assignedEventBadge(event)} />
          ))}
        </div>
      );
  } else if (board.isError && !handledElsewhere(board.error)) {
    events = (
      <StatusBanner
        tone="danger"
        title="Chưa tải được thành viên theo Sự kiện"
        description={messageOf(board.error)}
        action={
          <Button type="button" variant="link" size="sm" loading={board.isFetching} onClick={() => void board.refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  } else {
    events = <ListSkeleton />;
  }

  return (
    <div className="flex min-w-0 flex-col gap-section pt-2">
      <PageHeading eyebrow={organization.name} title="Thành viên" />
      {members}
      <section aria-labelledby={boardTitleId} data-slot="event-members-board" className="flex min-w-0 flex-col gap-2">
        <h2 id={boardTitleId} className="text-title">
          {EVENT_MEMBERS_BOARD_TITLE}
        </h2>
        <p className="text-meta text-muted-foreground">{EVENT_MEMBERS_BOARD_DESCRIPTION}</p>
        {events}
      </section>
    </div>
  );
}
