'use client';

import { EventMemberAction, type EventMember } from '@tickee/contracts';

import { StatusBadge } from '@/components/tickee/status-badge';
import { Button } from '@/components/ui/button';
import { memberRowView, type MemberEventState } from '@/lib/organizer/event-members-view';

import { ActionWithReason } from './action-with-reason';
import type { StatusTarget } from './member-dialogs';

/*
 * Một hàng của danh sách thành viên (Story 10.2, 11.3, mẫu `event-members`): tên hiển thị, tên đăng nhập (đơn cách), quyền
 * (`status-badge` neutral), trạng thái (không badge khi đang có quyền · "Đã thu hồi" · "Hết quyền" · "Tài khoản đã khóa"),
 * lúc gán, "Còn quyền tới {ngày}" khi Sự kiện đã kết thúc (Story 11.4), rồi
 * "Sửa quyền" và "Thu hồi" hoặc "Khôi phục". Dòng không phải Tài khoản Thành viên (dữ liệu lệch) hiện tên và liên hệ.
 */

export function PermissionBadges({ labels }: { labels: string[] }) {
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

export function MemberRow({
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
        {view.username ? (
          <span data-slot="event-member-username" className="font-mono text-body-sm break-all text-muted-foreground">
            {view.username}
          </span>
        ) : null}
        {view.contact ? (
          <span data-slot="event-member-contact" className="text-body-sm break-all text-muted-foreground">
            {view.contact}
          </span>
        ) : null}
        <PermissionBadges labels={view.permissions} />
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {view.badge ? (
            <span data-slot="event-member-status">
              <StatusBadge tone={view.badge.tone}>{view.badge.label}</StatusBadge>
            </span>
          ) : null}
          <span data-slot="event-member-joined" className="text-body-sm text-muted-foreground tabular-nums">
            {view.joined}
          </span>
          {view.accessUntil ? (
            <span data-slot="event-member-access-until" className="text-body-sm text-muted-foreground tabular-nums">
              {view.accessUntil}
            </span>
          ) : null}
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
