'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MemberAccountStatus, type MemberAccountSummary } from '@tickee/contracts';
import { MoreHorizontal, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { useId, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import { CopyButton } from '@/components/tickee/copy-button';
import { useCurrentOrganization } from '@/components/tickee/current-organization';
import { EmptyState } from '@/components/tickee/empty-state';
import { PageHeading } from '@/components/tickee/page-heading';
import { StatusBadge } from '@/components/tickee/status-badge';
import { StatusBanner } from '@/components/tickee/status-banner';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { organizationCrumbs } from '@/lib/organizer/breadcrumb';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import {
  deleteMemberAccount,
  disableMemberAccount,
  enableMemberAccount,
  fetchMemberAccounts,
  filterMemberAccounts,
  lastSignedInLine,
  isMemberAccountGone,
  MEMBER_ACCOUNT_FILTERS,
  MEMBER_ACCOUNT_GONE_MESSAGE,
  MEMBER_ACCOUNT_LIMIT_MESSAGE,
  MEMBER_ACCOUNT_NOTICE_LINE,
  MEMBER_ACCOUNTS_NEAR_LIMIT,
  memberAccountBadge,
  memberAccountCounter,
  memberAccountsQueryKey,
  NO_MEMBER_ACCOUNTS,
  unlockMemberAccountSignIn,
  type MemberAccountFilter,
} from '@/lib/organizer/member-accounts';
import { eventTabPath } from '@/lib/organizer/viewer';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { cn } from '@/lib/utils';

import { MemberAccountForm } from './member-account-form';
import { ResetPasswordDialog } from './reset-password-dialog';

type Confirm = { kind: 'disable' | 'delete'; account: MemberAccountSummary };

const SEARCH_DEBOUNCE_MS = 200;

/** Nút mở menu thao tác đang hiện (bảng ≥ `md` hoặc thẻ < `md`) của tài khoản `id`. */
function visibleMenuButton(id: string): HTMLElement | null {
  const candidates = document.querySelectorAll<HTMLElement>(`[data-menu-for="${CSS.escape(id)}"]`);
  return [...candidates].find((el) => el.offsetParent !== null) ?? null;
}

/** Sự kiện đang gán còn quyền (Story 11.4: cột chỉ gồm dòng còn quyền; dòng đã hết quyền vẫn có ở tab Thành viên). */
const activeEventsOf = (account: MemberAccountSummary) => account.events.filter((event) => !event.expired);

function EventLinks({ orgId, account }: { orgId: string; account: MemberAccountSummary }) {
  const events = activeEventsOf(account);
  if (events.length === 0) return <span className="text-body-sm text-muted-foreground">Chưa gán Sự kiện nào</span>;
  return (
    <ul data-slot="member-account-events" className="flex min-w-0 flex-col gap-0.5">
      {events.map((event) => (
        <li key={event.id} className="min-w-0">
          <Link
            href={eventTabPath(orgId, event.id, 'thanh-vien')}
            className="text-body-sm wrap-break-word text-brand-text underline-offset-4 hover:underline"
          >
            {event.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function StatusCell({ account }: { account: MemberAccountSummary }) {
  const badge = memberAccountBadge(account.status);
  return badge ? <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge> : null;
}

type RowActions = {
  onReset: (account: MemberAccountSummary) => void;
  onDisable: (account: MemberAccountSummary) => void;
  onEnable: (account: MemberAccountSummary) => void;
  onUnlock: (account: MemberAccountSummary) => void;
  onDelete: (account: MemberAccountSummary) => void;
};

/** Menu thao tác của một dòng: "Xóa" là mục destructive cuối menu, tách bằng separator. */
function RowMenu({ account, actions }: { account: MemberAccountSummary; actions: RowActions }) {
  const disabled = account.status === MemberAccountStatus.DISABLED;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          data-menu-for={account.id}
          aria-label={`Thao tác cho ${account.username}`}
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => actions.onReset(account)}>Đặt lại mật khẩu</DropdownMenuItem>
        {disabled ? (
          <DropdownMenuItem onSelect={() => actions.onEnable(account)}>Mở khóa</DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => actions.onDisable(account)}>Khóa</DropdownMenuItem>
        )}
        {account.status === MemberAccountStatus.SIGN_IN_LOCKED ? (
          <DropdownMenuItem onSelect={() => actions.onUnlock(account)}>Gỡ tạm khóa</DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          data-variant="destructive"
          className="text-danger-text focus:text-danger-text"
          onSelect={() => actions.onDelete(account)}
        >
          Xóa
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NameLines({ account }: { account: MemberAccountSummary }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span data-slot="member-account-name" className="text-label wrap-break-word">
        {account.displayName}
      </span>
      <span data-slot="member-account-last-sign-in" className="text-body-sm text-muted-foreground tabular-nums">
        {lastSignedInLine(account.lastSignedInAt)}
      </span>
    </span>
  );
}

function UsernameCell({ account }: { account: MemberAccountSummary }) {
  const id = `username-${account.id}`;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2">
      <span id={id} data-slot="member-account-username" className="font-mono text-code break-all">
        {account.username}
      </span>
      <CopyButton
        text={account.username}
        label="Sao chép"
        ariaLabel={`Sao chép ${account.username}`}
        selectTargetId={id}
        variant="link"
      />
    </span>
  );
}

function AccountsTable({ orgId, accounts, actions }: { orgId: string; accounts: MemberAccountSummary[]; actions: RowActions }) {
  return (
    <div className="hidden md:block" data-slot="member-accounts-table">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Tên hiển thị</TableHead>
            <TableHead>Tên đăng nhập</TableHead>
            <TableHead>Trạng thái</TableHead>
            <TableHead>Sự kiện đang gán</TableHead>
            <TableHead>
              <span className="sr-only">Thao tác</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {accounts.map((account) => (
            <TableRow key={account.id} data-slot="member-account-row" className="hover:bg-transparent">
              <TableCell className="max-w-56 align-top whitespace-normal">
                <NameLines account={account} />
              </TableCell>
              <TableCell className="max-w-64 align-top whitespace-normal">
                <UsernameCell account={account} />
              </TableCell>
              <TableCell className="align-top">
                <StatusCell account={account} />
              </TableCell>
              <TableCell className="max-w-56 align-top whitespace-normal">
                <EventLinks orgId={orgId} account={account} />
              </TableCell>
              <TableCell className="text-right align-top">
                <RowMenu account={account} actions={actions} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function AccountsCards({ orgId, accounts, actions }: { orgId: string; accounts: MemberAccountSummary[]; actions: RowActions }) {
  return (
    <ul className="flex min-w-0 flex-col divide-y divide-border md:hidden" data-slot="member-accounts-list">
      {accounts.map((account) => (
        <li key={account.id} data-slot="member-account-card" className="flex min-w-0 items-start gap-2 py-stack">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <NameLines account={account} />
            <UsernameCell account={account} />
            <StatusCell account={account} />
            <EventLinks orgId={orgId} account={account} />
          </div>
          <RowMenu account={account} actions={actions} />
        </li>
      ))}
    </ul>
  );
}

function ListSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-stack">
      <span className="sr-only">Đang tải</span>
      <div aria-hidden="true" className="h-24 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

/**
 * Trang Thành viên cấp BTC (`member-accounts`, Story 11.2, chỉ Owner): danh sách Tài khoản Thành viên (bảng ≥ `md`, thẻ
 * < `md`) với tìm và lọc phía client, bộ đếm, dòng tiền tố, "Tạo tài khoản"; mỗi dòng có menu "Đặt lại mật khẩu", "Khóa" /
 * "Mở khóa", "Gỡ tạm khóa", "Xóa".
 */
export function MemberAccounts() {
  const organization = useCurrentOrganization();
  const orgId = organization.id;
  const queryClient = useQueryClient();
  const ids = useId();
  const listTitleRef = useRef<HTMLHeadingElement>(null);
  const createButtonRef = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState('');
  const query = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const [filter, setFilter] = useState<MemberAccountFilter>('all');
  const [creating, setCreating] = useState(false);
  const [resetting, setResetting] = useState<MemberAccountSummary | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  // Sau khi đóng `Dialog`/`AlertDialog`: focus về nút menu của dòng (hoặc dòng kế tiếp / tiêu đề bảng sau khi xóa).
  const focusAfterClose = useRef<string | null>(null);

  const list = useQuery({ queryKey: memberAccountsQueryKey(orgId), queryFn: ({ signal }) => fetchMemberAccounts(orgId, signal) });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: memberAccountsQueryKey(orgId) });

  const restoreFocus = (event: Event) => {
    const target = focusAfterClose.current;
    focusAfterClose.current = null;
    if (target === null) return;
    event.preventDefault();
    const element = target === 'heading' ? listTitleRef.current : target === 'create' ? createButtonRef.current : visibleMenuButton(target);
    (element ?? listTitleRef.current)?.focus();
  };

  // Tài khoản đã bị xóa ở nơi khác (`404 MEMBER_ACCOUNT_NOT_FOUND`): đóng hộp thoại đang mở, báo, tải lại danh sách.
  const onGone = () => {
    setConfirm(null);
    setResetting(null);
    toast.error(MEMBER_ACCOUNT_GONE_MESSAGE);
    refresh();
  };

  const reportError = (error: unknown) => {
    if (handledElsewhere(error)) return;
    if (isMemberAccountGone(error)) return onGone();
    toast.error(messageOf(error));
  };

  const enable = useMutation({
    mutationFn: (account: MemberAccountSummary) => enableMemberAccount(orgId, account.id),
    onSuccess: (_data, account) => {
      toast.success(
        `Đã mở khóa ${account.displayName}. Người này đăng nhập lại được bằng mật khẩu hiện tại; quyền còn hạn dùng lại ngay.`,
      );
      refresh();
    },
    onError: reportError,
  });

  const unlock = useMutation({
    mutationFn: (account: MemberAccountSummary) => unlockMemberAccountSignIn(orgId, account.id),
    onSuccess: (_data, account) => {
      toast.success(`Đã gỡ tạm khóa. ${account.displayName} đăng nhập lại được ngay.`);
      refresh();
    },
    onError: reportError,
  });

  const act = useMutation({
    mutationFn: ({ kind, account }: Confirm) =>
      kind === 'disable' ? disableMemberAccount(orgId, account.id) : deleteMemberAccount(orgId, account.id),
    onSuccess: (_data, { kind, account }) => {
      if (kind === 'delete') {
        const shown = list.data ? filterMemberAccounts(list.data.accounts, query, filter) : [];
        const index = shown.findIndex((a) => a.id === account.id);
        const next = shown[index + 1] ?? shown[index - 1];
        focusAfterClose.current = next ? next.id : 'heading';
        toast.success(`Đã xóa ${account.displayName}.`);
      } else {
        toast.success(`Đã khóa ${account.displayName}.`);
      }
      setConfirm(null);
      refresh();
    },
    onError: (error) => {
      if (handledElsewhere(error)) return;
      if (isMemberAccountGone(error)) return onGone();
      setConfirmError(messageOf(error));
    },
  });

  const actions: RowActions = {
    onReset: (account) => {
      focusAfterClose.current = account.id;
      setResetting(account);
    },
    onDisable: (account) => {
      focusAfterClose.current = account.id;
      setConfirmError(null);
      setConfirm({ kind: 'disable', account });
    },
    onDelete: (account) => {
      focusAfterClose.current = account.id;
      setConfirmError(null);
      setConfirm({ kind: 'delete', account });
    },
    onEnable: (account) => enable.mutate(account),
    onUnlock: (account) => unlock.mutate(account),
  };

  const counter = list.data ? memberAccountCounter(list.data.count, list.data.limit) : null;
  const openCreate = () => {
    focusAfterClose.current = 'create';
    setCreating(true);
  };

  let body: ReactNode;
  if (list.data) {
    const shown = filterMemberAccounts(list.data.accounts, query, filter);
    if (list.data.accounts.length === 0) {
      body = (
        <EmptyState
          icon={UserPlus}
          title={NO_MEMBER_ACCOUNTS}
          action={
            <Button type="button" variant="primary" size="sm" onClick={openCreate}>
              Tạo tài khoản
            </Button>
          }
        />
      );
    } else if (shown.length === 0) {
      body = <EmptyState icon={Users} title="Không có tài khoản nào khớp." />;
    } else {
      body = (
        <>
          <AccountsTable orgId={orgId} accounts={shown} actions={actions} />
          <AccountsCards orgId={orgId} accounts={shown} actions={actions} />
        </>
      );
    }
  } else if (list.isError && !handledElsewhere(list.error)) {
    body = (
      <StatusBanner
        tone="danger"
        title="Chưa tải được danh sách tài khoản"
        description={messageOf(list.error)}
        action={
          <Button type="button" variant="link" size="sm" loading={list.isFetching} onClick={() => void list.refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  } else {
    body = <ListSkeleton />;
  }

  const searchId = `${ids}-search`;
  const fullId = `${ids}-full`;
  const confirmAccount = confirm?.account;

  return (
    <div data-slot="member-accounts" className="flex min-w-0 flex-col gap-section pt-2">
      <PageHeading breadcrumb={organizationCrumbs(organization, [{ label: 'Thành viên' }])} title="Thành viên" />
      <p data-slot="member-accounts-notice" className="text-body-sm text-muted-foreground">
        {MEMBER_ACCOUNT_NOTICE_LINE}
      </p>
      <section aria-labelledby={`${ids}-title`} className="flex min-w-0 flex-col rounded-xl bg-card shadow-card">
        <div data-slot="member-accounts-toolbar" className="flex min-w-0 flex-col gap-3 border-b border-border p-card-padding md:p-5">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <h2 id={`${ids}-title`} ref={listTitleRef} tabIndex={-1} className="text-title outline-none">
              Tài khoản Thành viên
            </h2>
            {list.data && list.data.accounts.length > 0 ? (
              <Button
                ref={createButtonRef}
                type="button"
                variant="primary"
                onClick={openCreate}
                disabled={counter?.full}
                aria-describedby={counter?.full ? fullId : undefined}
              >
                <UserPlus aria-hidden="true" />
                Tạo tài khoản
              </Button>
            ) : null}
          </div>
          {counter?.full ? (
            <p id={fullId} data-slot="member-accounts-full" className="text-body-sm text-warning-text">
              {MEMBER_ACCOUNT_LIMIT_MESSAGE}
            </p>
          ) : null}
          {list.data?.prefix ? (
            <p data-slot="member-accounts-prefix" className="text-body-sm text-muted-foreground">
              Tiền tố tên đăng nhập: <span className="font-mono text-code">{list.data.prefix}</span> (không đổi được)
            </p>
          ) : null}
          {counter ? (
            <p
              data-slot="member-accounts-counter"
              data-warning={counter.warning}
              className={cn('text-body-sm tabular-nums', counter.warning ? 'text-warning-text' : 'text-muted-foreground')}
            >
              {counter.text}
              {counter.warning && !counter.full ? ` · ${MEMBER_ACCOUNTS_NEAR_LIMIT}` : null}
            </p>
          ) : null}
          {list.data && list.data.accounts.length > 0 ? (
            <div className="flex min-w-0 flex-col gap-2 md:flex-row md:items-center">
              <div className="flex min-w-0 flex-col md:max-w-sm md:flex-1">
                <Label htmlFor={searchId} className="sr-only">
                  Tìm theo tên hiển thị hoặc tên đăng nhập
                </Label>
                <Input
                  id={searchId}
                  type="search"
                  placeholder="Tìm theo tên hiển thị hoặc tên đăng nhập"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  autoComplete="off"
                />
              </div>
              {/*
                Chip cách nhau 8px để vòng focus (ra ngoài 6px) không đè chip bên cạnh (Story 12.14-b). `forced-colors`: chip
                bật (`primary`, không viền) nền `Highlight` chữ `HighlightText`; chip tắt (`secondary`) đã có viền.
              */}
              <div role="group" aria-label="Lọc theo trạng thái" data-slot="member-accounts-filter" className="flex flex-wrap gap-2">
                {MEMBER_ACCOUNT_FILTERS.map((option) => (
                  <Button
                    key={option.value}
                    type="button"
                    size="sm"
                    variant={filter === option.value ? 'primary' : 'secondary'}
                    aria-pressed={filter === option.value}
                    className={cn(filter === option.value && 'forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]')}
                    onClick={() => setFilter(option.value)}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        <div className="min-w-0 px-card-padding md:px-5">{body}</div>
      </section>

      <MemberAccountForm
        open={creating}
        onOpenChange={setCreating}
        orgId={orgId}
        organizationName={organization.name}
        prefix={list.data?.prefix ?? null}
        full={counter?.full ?? false}
        onChanged={refresh}
        onCloseAutoFocus={restoreFocus}
      />
      <ResetPasswordDialog
        orgId={orgId}
        account={resetting}
        onClose={() => setResetting(null)}
        onChanged={refresh}
        onGone={onGone}
        onCloseAutoFocus={restoreFocus}
      />
      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open && !act.isPending) setConfirm(null);
        }}
      >
        <AlertDialogContent data-slot="member-account-confirm" onCloseAutoFocus={restoreFocus}>
          {confirm && confirmAccount ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle className="wrap-break-word">
                  {confirm.kind === 'disable' ? `Khóa ${confirmAccount.displayName}?` : `Xóa ${confirmAccount.displayName}?`}
                </AlertDialogTitle>
                {confirm.kind === 'disable' ? (
                  <AlertDialogDescription>
                    Người này bị đăng xuất ngay và không đăng nhập được. Các Sự kiện đang gán được giữ lại.
                  </AlertDialogDescription>
                ) : (
                  <AlertDialogDescription asChild>
                    <div className="flex flex-col gap-2">
                      <p>
                        Đang gán ở {activeEventsOf(confirmAccount).length} Sự kiện. Người này mất quyền ở mọi Sự kiện; tên vẫn hiện
                        trong lịch sử check-in. Tên đăng nhập không dùng lại được.
                      </p>
                      <p className="font-bold text-foreground">Không hoàn tác được.</p>
                    </div>
                  </AlertDialogDescription>
                )}
              </AlertDialogHeader>
              {confirmError ? <StatusBanner tone="danger" title={confirmError} /> : null}
              <AlertDialogFooter>
                <Button
                  type="button"
                  variant="destructive"
                  className="w-full"
                  loading={act.isPending}
                  onClick={() => {
                    setConfirmError(null);
                    act.mutate(confirm);
                  }}
                >
                  {confirm.kind === 'disable' ? 'Khóa tài khoản' : 'Xóa tài khoản'}
                </Button>
                <AlertDialogCancel disabled={act.isPending}>
                  {confirm.kind === 'disable' ? 'Không khóa' : 'Giữ tài khoản'}
                </AlertDialogCancel>
              </AlertDialogFooter>
            </>
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
