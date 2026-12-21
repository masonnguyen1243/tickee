'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorCode, type PayoutAccount } from '@tickee/contracts';
import { Check, Copy } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/tickee/confirm-dialog';
import { StatusBadge } from '@/components/tickee/status-badge';
import { Button } from '@/components/ui/button';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { isReauthRequired, withReauth } from '@/lib/auth/reauth';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { eventsQueryKey, fetchEvents } from '@/lib/event/api';
import { setDefaultPayoutAccount, unlinkPayoutAccount } from '@/lib/organizer/api';
import { bankDisplayName, bankInitials } from '@/lib/organizer/bank-names';
import { filterPayoutAccounts, isFiltering, NO_FILTER, type PayoutAccountFilter } from '@/lib/organizer/payout-account-filter';
import { cn } from '@/lib/utils';

import { AccountFilters } from './account-filters';
import { affectedEventsSentence, orderEffectSentence, type AffectedState } from './affected-events';
import { LinkAccountButton } from './link-account-button';
import { accountLabel, applyOverview, cardClass, refreshOverview } from './shared';

/** Từ số tài khoản này trở lên thì hiện bộ lọc (ít hơn thì nhìn một lượt là thấy hết). */
const MIN_ACCOUNTS_FOR_FILTERS = 3;

/** Mã VA kèm nút sao chép. Mã VA phân biệt các dòng khi cùng một tài khoản ngân hàng được liên kết nhiều lần. */
function VaCode({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      toast.error('Chưa sao chép được. Bạn chọn và sao chép mã bằng tay nhé.');
    }
  };
  return (
    <div className="flex min-w-0 items-center gap-1" data-slot="payout-account-va">
      <span className="shrink-0 text-body-sm text-muted-foreground">Mã VA</span>
      <code className="min-w-0 rounded-xs bg-muted px-2 py-0.5 font-mono text-body-sm break-all text-foreground">{value}</code>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="shrink-0"
        aria-label={copied ? 'Đã sao chép mã VA' : `Sao chép mã VA ${value}`}
        onClick={() => void copy()}
      >
        {copied ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
      </Button>
    </div>
  );
}

function AccountRow({
  account,
  settingDefault,
  onSetDefault,
  onUnlink,
}: {
  account: PayoutAccount;
  settingDefault: boolean;
  onSetDefault: () => void;
  onUnlink: () => void;
}) {
  const infoId = useId();
  return (
    <li
      className={cn(
        'flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4',
        account.isDefault ? 'border-foreground/25 bg-muted/40' : 'border-border',
      )}
      data-slot="payout-account-row"
      data-default={account.isDefault}
      data-blocked={account.blocked || undefined}
    >
      <div id={infoId} className="flex min-w-0 flex-col gap-2">
        <div className="flex min-w-0 items-start gap-3">
        <span
          aria-hidden="true"
          className="flex size-11 shrink-0 items-center justify-center rounded-sm bg-muted text-label font-bold text-muted-foreground"
        >
          {bankInitials(account)}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-label">{bankDisplayName(account)}</p>
            {account.isDefault ? <StatusBadge tone="neutral">Mặc định</StatusBadge> : null}
            {account.blocked ? <StatusBadge tone="danger">Không nhận được tiền</StatusBadge> : null}
          </div>
          <p className="text-body break-words">
            <span className="tabular-nums">•••• {account.accountLast4}</span>
            <span aria-hidden="true" className="text-muted-foreground">
              {' · '}
            </span>
            <span className="text-muted-foreground uppercase">{account.accountName}</span>
          </p>
          {account.isDefault ? (
            <p className="text-body-sm text-muted-foreground">Đơn mới nhận tiền vào tài khoản này.</p>
          ) : null}
        </div>
        </div>
        <VaCode value={account.vaAccountNumber} />
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-stretch">
        {account.isDefault ? null : (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={settingDefault}
            aria-describedby={infoId}
            onClick={onSetDefault}
          >
            Đặt làm mặc định
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          aria-describedby={infoId}
          onClick={onUnlink}
        >
          Hủy liên kết
        </Button>
      </div>
    </li>
  );
}

/**
 * Xác nhận hủy liên kết, nêu hậu quả. Api đòi xác nhận lại danh tính thì `Dialog` này đóng, dialog xác nhận mở; nhập mã
 * đúng thì hủy liên kết chạy tiếp mà không phải bấm lại (lỗi sau đó báo bằng toast vì `Dialog` này đã đóng). Chỉ giữ
 * id: tài khoản và hậu quả đọc từ tổng quan hiện tại, nên đổi mặc định ở tab khác thì câu chữ đổi theo.
 */
function UnlinkDialog({
  orgId,
  accountId,
  accounts,
  onClose,
}: {
  orgId: string;
  accountId: string | null;
  /** Các tài khoản hiện hành, theo thứ tự liên kết. */
  accounts: PayoutAccount[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const account = accounts.find((a) => a.id === accountId) ?? null;
  // Chỉ tải khi hộp xác nhận mở (cùng cache với trang Sự kiện); lỗi hay đang tải thì hộp vẫn như cũ, không có đoạn này.
  const events = useQuery({
    queryKey: eventsQueryKey(orgId),
    queryFn: ({ signal }) => fetchEvents(orgId, signal),
    enabled: account !== null,
  });
  const affectedEvents = account && events.data ? affectedEventsSentence(events.data, account.id) : null;
  /** Lần bấm hiện tại đã qua dialog xác nhận lại (`Dialog` này đã đóng): lỗi báo bằng toast thay vì banner. */
  const prompted = useRef(false);
  const unlink = useMutation({
    mutationFn: (target: PayoutAccount) => {
      prompted.current = false;
      return withReauth((reauthToken) => unlinkPayoutAccount(orgId, target.id, reauthToken), {
        onPrompt: () => {
          prompted.current = true;
          onClose();
        },
      });
    },
    onSuccess: async (overview, target) => {
      onClose();
      await applyOverview(queryClient, orgId, overview);
      toast.success(`Đã hủy liên kết ${accountLabel(target)}.`);
    },
    onError: (error) => {
      // Đóng dialog xác nhận lại: không hủy gì, không báo lỗi.
      if (isReauthRequired(error)) return;
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) goToLogin();
      else if (hasErrorCode(error, ErrorCode.NOT_FOUND)) {
        onClose();
        toast.info('Tài khoản này đã được hủy liên kết.');
        refreshOverview(queryClient, orgId);
      } else if (prompted.current && !handledElsewhere(error)) {
        toast.error(`Chưa hủy liên kết được. ${messageOf(error)}`);
      }
    },
  });
  const failure =
    unlink.error &&
    !prompted.current &&
    !handledElsewhere(unlink.error) &&
    !isReauthRequired(unlink.error) &&
    !hasErrorCode(unlink.error, ErrorCode.NOT_FOUND)
      ? unlink.error
      : null;

  const others = account ? accounts.filter((a) => a.id !== account.id) : [];
  const nextDefault = others[0];
  let consequence: string | null = null;
  if (account && others.length === 0) {
    consequence =
      'BTC sẽ không còn tài khoản nhận tiền nào và chưa bán được Vé có phí cho tới khi liên kết một tài khoản khác.';
  } else if (account?.isDefault && nextDefault) {
    consequence = `${accountLabel(nextDefault)} sẽ thành tài khoản mặc định.`;
  }
  // Tài khoản không mặc định vẫn nhận tiền của Đơn mới nếu có Sự kiện chọn nó: chỉ nói "không ảnh hưởng" khi biết chắc không có.
  const affected: AffectedState = !events.data ? 'unknown' : affectedEvents ? 'some' : 'none';
  const orderEffect = account
    ? orderEffectSentence({ label: accountLabel(account), isDefault: account.isDefault, affected })
    : null;

  const close = () => {
    if (unlink.isPending) return;
    unlink.reset();
    onClose();
  };

  return (
    <ConfirmDialog
      open={account !== null}
      onOpenChange={(open) => !open && close()}
      title="Hủy liên kết tài khoản này?"
      descriptionAsChild
      description={
        <div className="flex flex-col gap-2 break-words" data-slot="unlink-consequences">
          {account ? (
            <>
              <p>{[orderEffect, 'Tickee chỉ ngừng dùng tài khoản này, không xóa gì ở ngân hàng.'].filter(Boolean).join(' ')}</p>
              {affectedEvents ? <p>{affectedEvents}</p> : null}
              {consequence ? <p>{consequence}</p> : null}
            </>
          ) : null}
        </div>
      }
      confirmLabel="Hủy liên kết"
      cancelLabel="Giữ tài khoản"
      onConfirm={() => account && unlink.mutate(account)}
      pending={unlink.isPending}
      failureTitle="Chưa hủy liên kết được"
      failure={failure && messageOf(failure)}
    />
  );
}

/**
 * Thẻ tài khoản nhận tiền: danh sách tài khoản (mặc định, đặt mặc định, hủy liên kết) hoặc trạng thái trống, và nút liên
 * kết ngân hàng khi merchant của BTC đã sẵn sàng (`canLink`). Đơn mới nhận tiền vào tài khoản mặc định.
 */
export function LinkedView({
  orgId,
  accounts,
  canLink,
}: {
  orgId: string;
  accounts: PayoutAccount[];
  canLink: boolean;
}) {
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<PayoutAccountFilter>(NO_FILTER);
  // Bộ lọc chỉ có khi đủ nhiều tài khoản để cần; còn một tài khoản thì bỏ lọc (không để danh sách trống vì lọc cũ).
  const filterable = accounts.length >= MIN_ACCOUNTS_FOR_FILTERS;
  const activeFilter = filterable ? filter : NO_FILTER;
  // Mặc định lên đầu, còn lại giữ thứ tự liên kết (chỉ đổi thứ tự hiển thị).
  const ordered = [...accounts.filter((a) => a.isDefault), ...accounts.filter((a) => !a.isDefault)];
  const visible = filterPayoutAccounts(ordered, activeFilter);
  // Ngân hàng đang lọc không còn tài khoản nào (vừa hủy liên kết): bỏ chip đó.
  useEffect(() => {
    if (filter.bank !== null && !accounts.some((a) => bankDisplayName(a) === filter.bank)) setFilter((f) => ({ ...f, bank: null }));
  }, [filter.bank, accounts]);
  // Tài khoản đang hỏi hủy không còn trong tổng quan (tab khác đã hủy): đóng `Dialog`.
  useEffect(() => {
    if (unlinkingId !== null && !accounts.some((a) => a.id === unlinkingId)) setUnlinkingId(null);
  }, [unlinkingId, accounts]);

  const makeDefault = useMutation({
    mutationFn: (target: PayoutAccount) =>
      withReauth((reauthToken) => setDefaultPayoutAccount(orgId, target.id, reauthToken)),
    onSuccess: async (overview, target) => {
      await applyOverview(queryClient, orgId, overview);
      toast.success(`${accountLabel(target)} là tài khoản mặc định.`);
    },
    onError: (error) => {
      // Đóng dialog xác nhận lại: không đổi gì, không báo lỗi.
      if (isReauthRequired(error)) return;
      if (handledElsewhere(error)) {
        if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) goToLogin();
        return;
      }
      if (hasErrorCode(error, ErrorCode.NOT_FOUND)) toast.info('Tài khoản này không còn được liên kết.');
      else toast.error(messageOf(error));
      refreshOverview(queryClient, orgId);
    },
  });

  return (
    <>
      <section className={cardClass} data-slot="payout-account-card">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="text-title">Tài khoản nhận tiền</h2>
            {accounts.length > 0 ? (
              <p className="text-body-sm text-muted-foreground" data-slot="payout-account-count" aria-live="polite">
                {isFiltering(activeFilter) ? `${visible.length} / ${accounts.length} tài khoản` : `${accounts.length} tài khoản`}
              </p>
            ) : null}
          </div>
          <p className="text-body-sm text-muted-foreground">
            Đơn mới nhận tiền vào tài khoản mặc định (trừ Sự kiện đã chọn tài khoản riêng). Tickee không giữ tiền của
            BTC.
          </p>
        </div>
        {accounts.length === 0 ? (
          <p className="text-body" data-slot="payout-account-empty">
            BTC chưa liên kết tài khoản ngân hàng nào.
          </p>
        ) : (
          <>
            {filterable ? <AccountFilters accounts={accounts} filter={filter} onChange={setFilter} /> : null}
            {visible.length === 0 ? (
              <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-border p-4" data-slot="payout-account-no-match">
                <p className="text-body">Không có tài khoản nào khớp bộ lọc.</p>
                <Button type="button" variant="link" size="sm" onClick={() => setFilter(NO_FILTER)}>
                  Bỏ lọc
                </Button>
              </div>
            ) : (
              <ul className="flex flex-col gap-3" data-slot="payout-account-list">
                {visible.map((account) => (
                  <AccountRow
                    key={account.id}
                    account={account}
                    settingDefault={makeDefault.isPending && makeDefault.variables?.id === account.id}
                    onSetDefault={() => {
                      if (!makeDefault.isPending) makeDefault.mutate(account);
                    }}
                    onUnlink={() => setUnlinkingId(account.id)}
                  />
                ))}
              </ul>
            )}
          </>
        )}
        {canLink ? <LinkAccountButton orgId={orgId} hasAccounts={accounts.length > 0} /> : null}
      </section>
      <UnlinkDialog orgId={orgId} accountId={unlinkingId} accounts={accounts} onClose={() => setUnlinkingId(null)} />
    </>
  );
}
