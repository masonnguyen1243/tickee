'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ErrorCode } from '@tickee/contracts';
import { useRef, useState } from 'react';
import { toast } from 'sonner';

import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { createBankLinkSession, syncPayoutAccount } from '@/lib/organizer/api';
import { openBankLink, readPrimaryColor } from '@/lib/organizer/bank-link-sdk';

import {
  accountLabel,
  applyOverview,
  LINK_INCOMPLETE,
  PROVIDER_DOWN,
  refreshOverview,
  VIETINBANK,
  WINDOW_UNAVAILABLE,
} from './shared';

/** Vì sao lần liên kết gần nhất chưa xong (hiện tại chỗ, kèm "Thử lại"). */
type Failure =
  /** Đóng cửa sổ, ngân hàng từ chối, hoặc tài khoản chưa xác nhận được (`PAYOUT_ACCOUNT_UNAVAILABLE`). */
  | { kind: 'incomplete' }
  /** Script của cửa sổ không tải được. */
  | { kind: 'window' }
  | { kind: 'bank' }
  /** Nhà cung cấp tạm lỗi: nếu đã có số VA thì "Thử lại" chỉ đồng bộ lại số đó, không mở cửa sổ lần nữa. */
  | { kind: 'provider'; vaAccountNumber: string | null }
  | { kind: 'other'; message: string };

const FAILURE_TITLE: Record<Failure['kind'], string> = {
  incomplete: LINK_INCOMPLETE,
  window: WINDOW_UNAVAILABLE,
  bank: `${VIETINBANK}.`,
  provider: PROVIDER_DOWN,
  other: 'Chưa liên kết được tài khoản.',
};

/**
 * Nút "Liên kết tài khoản ngân hàng" / "Thêm tài khoản": xin phiên liên kết, mở cửa sổ của ngân hàng (SDK) và, khi
 * ngân hàng báo thành công, gửi số VA cho api đồng bộ rồi ghi tổng quan mới vào cache. Đang mở cửa sổ hoặc đồng bộ thì
 * nút ở trạng thái bận (bấm không có tác dụng); xong thì focus về nút. Kết quả báo bằng `StatusBanner` (`role=status`).
 */
export function LinkAccountButton({ orgId, hasAccounts }: { orgId: string; hasAccounts: boolean }) {
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  const run = async (resumeVa: string | null = null) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    let vaAccountNumber = resumeVa;
    try {
      if (!vaAccountNumber) {
        const session = await createBankLinkSession(orgId);
        let result;
        try {
          result = await openBankLink({
            scriptUrl: session.scriptUrl,
            url: session.url,
            primaryColor: readPrimaryColor(),
          });
        } catch {
          setFailure({ kind: 'window' });
          return;
        }
        if (result === 'closed' || 'failed' in result) {
          setFailure({ kind: 'incomplete' });
          return;
        }
        vaAccountNumber = result.vaAccountNumber;
      }
      const overview = await syncPayoutAccount(orgId, { vaAccountNumber });
      await applyOverview(queryClient, orgId, overview);
      const linked = overview.accounts.find((a) => a.vaAccountNumber === vaAccountNumber);
      toast.success(linked ? `Đã liên kết ${accountLabel(linked)}.` : 'Đã liên kết tài khoản.');
    } catch (error) {
      if (handledElsewhere(error)) {
        if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) goToLogin();
      } else if (hasErrorCode(error, ErrorCode.MERCHANT_NOT_READY) || hasErrorCode(error, ErrorCode.FORBIDDEN_ROLE)) {
        // Trạng thái đã đổi (merchant chưa sẵn sàng, hay vai vừa đổi): đọc lại để trang chuyển đúng trạng thái.
        refreshOverview(queryClient, orgId);
      } else if (hasErrorCode(error, ErrorCode.PAYOUT_ACCOUNT_UNAVAILABLE)) setFailure({ kind: 'incomplete' });
      else if (hasErrorCode(error, ErrorCode.BANK_NOT_SUPPORTED)) setFailure({ kind: 'bank' });
      else if (hasErrorCode(error, ErrorCode.PAYMENT_PROVIDER_UNAVAILABLE)) {
        setFailure({ kind: 'provider', vaAccountNumber });
      } else setFailure({ kind: 'other', message: messageOf(error) });
    } finally {
      busyRef.current = false;
      setBusy(false);
      // Cửa sổ của ngân hàng vừa đóng: trả focus về nút đã mở nó.
      buttonRef.current?.focus();
    }
  };

  return (
    <div className="flex flex-col items-start gap-3" data-slot="link-account">
      <Button
        ref={buttonRef}
        type="button"
        variant={hasAccounts ? 'secondary' : 'primary-on-light'}
        loading={busy}
        onClick={() => void run()}
      >
        {hasAccounts ? 'Thêm tài khoản' : 'Liên kết tài khoản ngân hàng'}
      </Button>
      {busy ? (
        <p role="status" className="sr-only">
          Đang liên kết tài khoản, hoàn tất trong cửa sổ ngân hàng.
        </p>
      ) : null}
      {failure ? (
        <div className="w-full">
          <StatusBanner
            tone="danger"
            title={FAILURE_TITLE[failure.kind]}
            description={failure.kind === 'other' ? failure.message : undefined}
            action={
              <Button
                type="button"
                variant="link"
                size="sm"
                onClick={() => void run(failure.kind === 'provider' ? failure.vaAccountNumber : null)}
              >
                Thử lại
              </Button>
            }
          />
        </div>
      ) : null}
    </div>
  );
}
