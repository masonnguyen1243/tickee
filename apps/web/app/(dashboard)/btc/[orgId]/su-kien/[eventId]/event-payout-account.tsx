'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorCode, type EventDetail, type PayoutAccount } from '@tickee/contracts';
import { useId, useState } from 'react';
import { toast } from 'sonner';

import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { isReauthRequired, withReauth } from '@/lib/auth/reauth';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { fetchTicketTypes, setEventPayoutAccount, ticketTypesQueryKey } from '@/lib/event/api';
import { isLockError } from '@/lib/event/lock';
import { fetchPayoutAccount, payoutAccountQueryKey } from '@/lib/organizer/api';
import { bankDisplayName } from '@/lib/organizer/bank-names';

import { useEventSaved } from './use-event-saved';

/*
 * Mục "Tài khoản nhận tiền" của tab Cài đặt: Đơn mới của Sự kiện nhận tiền vào tài khoản Owner chọn trong các tài khoản
 * BTC đang liên kết (hoặc tài khoản mặc định của BTC); Đơn đã tạo không đổi. Chỉ Owner đọc được danh sách tài khoản
 * (`GET …/payout-account` trả 403 cho người khác) và đổi (có xác nhận lại). Thành viên Sự kiện chỉ thấy một dòng chỉ đọc khi
 * Sự kiện đã chọn tài khoản riêng. `canManage` là khối `payout` của `eventViewOf` (contracts): chỉ Owner.
 *
 * Owner thấy mục khi BTC có từ hai tài khoản hoặc Sự kiện đã lưu một lựa chọn riêng (kể cả tài khoản đó đã bị hủy liên
 * kết: `payoutAccountId` còn, `payoutAccount` là `null` → báo cho Owner, chọn sẵn "Mặc định của BTC" và vẫn cho "Lưu"
 * để ghi `null`).
 */

const TITLE = 'Tài khoản nhận tiền';
const DESCRIPTION = 'Đơn mới của Sự kiện này nhận tiền vào tài khoản bạn chọn. Đơn đã tạo không đổi.';
const UNLINKED = 'Tài khoản đã chọn không còn liên kết. Sự kiện đang nhận tiền vào tài khoản mặc định.';
const SAVED = 'Đã đổi tài khoản nhận tiền của Sự kiện.';
const ACCOUNT_GONE = 'Tài khoản này không còn được liên kết. Chọn tài khoản khác.';

const labelOf = (account: { bankBin?: string; bankName: string; accountLast4: string }) =>
  `${bankDisplayName(account)} •••• ${account.accountLast4}`;

const sectionClass = 'flex min-w-0 flex-col gap-stack rounded-lg bg-card p-card-padding shadow-card';

/** `canManage`: người xem chọn được tài khoản nhận tiền của Sự kiện (khối `payout` của `eventViewOf`: chỉ Owner). */
type PayoutAccountProps = { orgId: string; event: EventDetail; canManage: boolean };

/**
 * Mục này ở bước "Xem trước & mở bán" của trình tạo Sự kiện: Owner chọn tài khoản nhận tiền ngay trước khi mở bán. Chỉ
 * hiện khi Sự kiện có Hạng vé có phí (vé miễn phí không cần tài khoản); BTC chỉ có một tài khoản thì `OwnerPicker` tự ẩn.
 */
export function WizardPayoutAccount({ orgId, event, canManage }: PayoutAccountProps) {
  const ticketTypes = useQuery({
    queryKey: ticketTypesQueryKey(orgId, event.id),
    queryFn: ({ signal }) => fetchTicketTypes(orgId, event.id, signal),
    enabled: canManage,
  });
  if (!canManage || !ticketTypes.data?.some((type) => type.price > 0)) return null;
  return <OwnerPicker orgId={orgId} event={event} />;
}

export function EventPayoutAccount({ orgId, event, canManage }: PayoutAccountProps) {
  if (canManage) return <OwnerPicker orgId={orgId} event={event} />;
  if (!event.payoutAccount) return null;
  return <ReadOnlyLine account={event.payoutAccount} />;
}

function ReadOnlyLine({ account }: { account: NonNullable<EventDetail['payoutAccount']> }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} data-slot="event-payout-account" className={sectionClass}>
      <h2 id={titleId} className="text-title">
        {TITLE}
      </h2>
      <p className="text-meta text-muted-foreground">{DESCRIPTION}</p>
      <p className="text-body tabular-nums" data-slot="event-payout-account-readonly">
        {labelOf(account)}
      </p>
    </section>
  );
}

function OwnerPicker({ orgId, event }: { orgId: string; event: EventDetail }) {
  const titleId = useId();
  const groupName = useId();
  const goToLogin = useGoToLogin();
  const queryClient = useQueryClient();
  const cache = useEventSaved(orgId);
  const overview = useQuery({
    queryKey: payoutAccountQueryKey(orgId),
    queryFn: ({ signal }) => fetchPayoutAccount(orgId, signal),
  });
  /** Lựa chọn chưa lưu; `undefined`: theo giá trị đã lưu của Sự kiện. `null`: "Mặc định của BTC". */
  const [picked, setPicked] = useState<string | null | undefined>(undefined);

  const accounts: PayoutAccount[] = overview.data?.accounts ?? [];
  const stored = event.payoutAccount?.id ?? null;
  /** Đã chọn một tài khoản riêng nhưng nó không còn liên kết: Sự kiện đang dùng mặc định. */
  const unlinked = event.payoutAccountId !== null && event.payoutAccount === null;
  // Lựa chọn chưa lưu trỏ tới tài khoản vừa bị hủy liên kết (danh sách tải lại) thì coi như chưa chọn.
  const pickedAlive = picked === undefined || picked === null || accounts.some((a) => a.id === picked);
  const selected = picked !== undefined && pickedAlive ? picked : stored;
  const dirty = selected !== stored || unlinked;

  const save = useMutation({
    mutationFn: (target: string | null) =>
      withReauth((reauthToken) => setEventPayoutAccount(orgId, event.id, target, reauthToken)),
    onSuccess: (saved) => {
      cache.saved(saved);
      setPicked(undefined);
      toast.success(SAVED);
    },
    onError: (error) => {
      // Đóng dialog xác nhận lại: không đổi gì, không báo lỗi.
      if (isReauthRequired(error)) return;
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) goToLogin();
      else if (hasErrorCode(error, ErrorCode.NOT_FOUND)) {
        // Tài khoản vừa bị hủy liên kết ở nơi khác: đọc lại danh sách.
        void queryClient.invalidateQueries({ queryKey: payoutAccountQueryKey(orgId), exact: true });
      } else if (isLockError(error)) {
        toast.info(messageOf(error));
        cache.reload(event.id);
      }
    },
  });

  const defaultAccount = accounts.find((a) => a.isDefault) ?? null;
  const visible = accounts.length >= 2 || event.payoutAccountId !== null;
  if (!overview.data || !visible) return null;

  const failure =
    save.error && !handledElsewhere(save.error) && !isReauthRequired(save.error) && !isLockError(save.error)
      ? save.error
      : null;
  const defaultLabel = defaultAccount ? `Mặc định của BTC (${labelOf(defaultAccount)})` : 'Mặc định của BTC';

  const choose = (next: string | null) => {
    setPicked(next);
    save.reset();
  };
  const option = (key: string, value: string | null, children: React.ReactNode) => (
    <li key={key}>
      <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 py-3">
        <input
          type="radio"
          name={groupName}
          checked={selected === value}
          disabled={save.isPending}
          onChange={() => choose(value)}
          className="size-5 shrink-0 cursor-pointer accent-btn-on-light disabled:cursor-not-allowed"
        />
        <span className="min-w-0 flex-1">{children}</span>
      </label>
    </li>
  );

  return (
    <section aria-labelledby={titleId} data-slot="event-payout-account" className={sectionClass}>
      <h2 id={titleId} className="text-title">
        {TITLE}
      </h2>
      <p className="text-meta text-muted-foreground">{DESCRIPTION}</p>
      {unlinked ? <StatusBanner tone="warning" title={UNLINKED} /> : null}
      <ul className="flex flex-col divide-y divide-border" role="radiogroup" aria-labelledby={titleId}>
        {option('default', null, <span className="block text-body">{defaultLabel}</span>)}
        {accounts.map((account) =>
          option(
            account.id,
            account.id,
            <>
              <span className="block text-label">{labelOf(account)}</span>
              <span className="block text-meta break-words text-muted-foreground uppercase">{account.accountName}</span>
              {/* Mã VA phân biệt các tài khoản cùng ngân hàng, cùng số cuối (liên kết một tài khoản ngân hàng nhiều lần). */}
              <span className="block text-meta break-all text-muted-foreground" data-slot="event-payout-account-va">
                Mã VA <span className="font-mono text-foreground">{account.vaAccountNumber}</span>
              </span>
            </>,
          ),
        )}
      </ul>
      {failure ? (
        <StatusBanner
          tone="danger"
          title="Chưa đổi được tài khoản nhận tiền"
          description={hasErrorCode(failure, ErrorCode.NOT_FOUND) ? ACCOUNT_GONE : messageOf(failure)}
        />
      ) : null}
      <Button
        type="button"
        className="self-start"
        disabled={!dirty}
        loading={save.isPending}
        onClick={() => {
          if (!save.isPending) save.mutate(selected);
        }}
      >
        Lưu
      </Button>
    </section>
  );
}
