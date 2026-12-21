'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorCode } from '@tickee/contracts';
import Link from 'next/link';
import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { FieldError } from '@/components/tickee/field-error';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import {
  assignableCheckersQueryKey,
  assignChecker,
  checkersQueryKey,
  fetchAssignableCheckers,
} from '@/lib/checkin/api';
import {
  ALL_ACCOUNTS_ASSIGNED,
  ASSIGN_CHECKER_FAILED_TITLE,
  ASSIGN_CHECKER_LABEL,
  ASSIGNABLE_STALE_MESSAGE,
  assignableViewOf,
  assignEventStaleMessage,
  CHECKER_ACCOUNT_REQUIRED,
  CREATE_MEMBER_ACCOUNT_LINK,
  isAssignableStale,
  NO_MEMBER_ACCOUNTS_ASK,
} from '@/lib/checkin/checker-view';
import { eventQueryKey, eventsQueryKey } from '@/lib/event/api';
import { memberAccountsQueryKey } from '@/lib/organizer/member-accounts';

/*
 * Gán người soát vé ở tab Check-in (Story 11.3, mẫu `checkin-progress`): ô chọn (`Combobox`) Tài khoản Thành viên của BTC
 * chưa có dòng nào ở Sự kiện này (mỗi mục chỉ tên hiển thị và tên đăng nhập, tìm theo cả hai) + "Gán soát vé" (đúng bộ
 * Soát vé, không hỏi mật khẩu). BTC chưa có tài khoản nào: Owner thấy link "Tạo Tài khoản Thành viên", người có Quản lý
 * CTV thấy "Nhờ BTC tạo tài khoản."; mọi tài khoản đã có dòng: "Mọi tài khoản của BTC đã có trong Sự kiện này."
 */

export function CheckerAssign({ orgId, eventId, owner }: { orgId: string; eventId: string; owner: boolean }) {
  const ids = useId();
  const comboboxId = `${ids}-account`;
  const errorId = `${ids}-account-error`;
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const [username, setUsername] = useState<string | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);
  const listKey = assignableCheckersQueryKey(orgId, eventId);

  const query = useQuery({ queryKey: listKey, queryFn: ({ signal }) => fetchAssignableCheckers(orgId, eventId, signal) });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: listKey });
    void queryClient.invalidateQueries({ queryKey: checkersQueryKey(orgId, eventId) });
    if (owner) void queryClient.invalidateQueries({ queryKey: memberAccountsQueryKey(orgId) });
  };

  const assign = useMutation({
    mutationFn: (target: { username: string; displayName: string }) => assignChecker(orgId, eventId, { username: target.username }),
    onSuccess: (_checker, target) => {
      toast.success(`Đã gán ${target.displayName} soát vé cho Sự kiện.`);
      setUsername(null);
      refresh();
    },
    onError: (error) => {
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) return goToLogin();
      if (isAssignableStale(error)) {
        setUsername(null);
        toast.info(ASSIGNABLE_STALE_MESSAGE);
        refresh();
        return;
      }
      // Sự kiện vừa hủy / vừa kết thúc ở server (như "Khôi phục" ở danh sách CTV): toast, tải lại Sự kiện.
      const stale = assignEventStaleMessage(error);
      if (stale) {
        setUsername(null);
        toast.info(stale);
        void queryClient.invalidateQueries({ queryKey: eventQueryKey(orgId, eventId) });
        void queryClient.invalidateQueries({ queryKey: eventsQueryKey(orgId) });
        refresh();
      }
    },
  });

  if (!query.data) {
    if (query.isError && !handledElsewhere(query.error)) {
      return (
        <StatusBanner
          tone="danger"
          title="Chưa tải được danh sách tài khoản"
          description={messageOf(query.error)}
          action={
            <Button type="button" variant="link" size="sm" loading={query.isFetching} onClick={() => void query.refetch()}>
              Thử lại
            </Button>
          }
        />
      );
    }
    return (
      <div role="status" aria-busy="true" data-slot="checker-assign-skeleton">
        <span className="sr-only">Đang tải danh sách tài khoản</span>
        <Skeleton className="h-control-height w-full" />
      </div>
    );
  }

  const view = assignableViewOf(query.data, owner);
  if (view.kind === 'no-accounts') {
    return (
      <p data-slot="checker-assign-empty" className="text-body text-muted-foreground">
        {view.owner ? (
          <Button asChild variant="link">
            <Link href={`/btc/${orgId}/thanh-vien`}>{CREATE_MEMBER_ACCOUNT_LINK}</Link>
          </Button>
        ) : (
          NO_MEMBER_ACCOUNTS_ASK
        )}
      </p>
    );
  }
  if (view.kind === 'all-assigned') {
    return (
      <p data-slot="checker-assign-empty" className="text-body text-muted-foreground">
        {ALL_ACCOUNTS_ASSIGNED}
      </p>
    );
  }

  const { accounts } = query.data;
  const selected = accounts.find((account) => account.username === username) ?? null;
  const failure =
    assign.error &&
    !handledElsewhere(assign.error) &&
    !isAssignableStale(assign.error) &&
    !assignEventStaleMessage(assign.error)
      ? assign.error
      : null;
  const submit = (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (assign.isPending) return;
    if (!selected) {
      setAccountError(CHECKER_ACCOUNT_REQUIRED);
      document.getElementById(comboboxId)?.focus();
      return;
    }
    assign.mutate({ username: selected.username, displayName: selected.displayName });
  };

  return (
    <form noValidate onSubmit={submit} data-slot="checker-assign" className="flex min-w-0 flex-col gap-stack">
      <div className="flex min-w-0 flex-col gap-2">
        <Label htmlFor={comboboxId}>Tài khoản soát vé</Label>
        <Combobox
          id={comboboxId}
          options={accounts.map((account) => ({
            value: account.username,
            label: account.displayName,
            detail: account.username,
            keywords: [account.username],
          }))}
          value={username}
          onValueChange={(next) => {
            setUsername(next);
            setAccountError(null);
            assign.reset();
          }}
          placeholder="Chọn tài khoản"
          searchPlaceholder="Tìm theo tên hoặc tên đăng nhập"
          emptyText="Không có tài khoản khớp."
          aria-describedby={errorId}
          aria-invalid={accountError ? true : undefined}
        />
        <FieldError id={errorId} message={accountError} />
      </div>
      {failure ? (
        <StatusBanner tone="danger" title={ASSIGN_CHECKER_FAILED_TITLE} description={messageOf(failure)} role="alert" />
      ) : null}
      <Button type="submit" variant="primary" className="self-start" loading={assign.isPending}>
        {ASSIGN_CHECKER_LABEL}
      </Button>
    </form>
  );
}
