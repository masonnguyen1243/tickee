'use client';

import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ErrorCode,
  organizationDashboardPath,
  OWNERSHIP_TRANSFER_PATH,
  OwnershipTransferEmailMismatchDetails,
} from '@tickee/contracts';
import { Crown, Link2Off, MailX, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { messageOf } from '@/lib/api/message-of';
import { accountLabel, fetchMe, hasErrorCode, ME_QUERY_KEY } from '@/lib/auth/api';
import { tokenFromHash } from '@/lib/auth/hash-token';
import { CONSENT_PATH, LOGIN_PATH, REGISTER_PATH, withReturnTo } from '@/lib/auth/return-to';
import { useSignOut } from '@/lib/auth/use-sign-out';
import { MEMBERSHIPS_QUERY_KEY, organizationQueryKey } from '@/lib/organizer/api';
import {
  acceptOwnershipTransfer,
  OWNERSHIP_TRANSFER_PREVIEW_QUERY_PREFIX,
  ownershipTransferPreviewQueryKey,
  previewOwnershipTransfer,
} from '@/lib/organizer/ownership-transfer-api';
import {
  forgetOwnershipTransferToken,
  recallOwnershipTransferToken,
  rememberOwnershipTransferToken,
} from '@/lib/organizer/ownership-transfer-token';
import {
  acceptScope,
  CONTACT_PHONE_REMINDER,
  SIGN_UP_HINT,
  transferLinkProblem,
  transferLinkProblemOf,
  type TransferLinkProblem,
} from '@/lib/organizer/ownership-transfer-view';

/** `returnTo` luôn là `/nhan-quyen-owner`, không bao giờ kèm token. */
const LOGIN_TO_ACCEPT = withReturnTo(LOGIN_PATH, OWNERSHIP_TRANSFER_PATH);
const CONSENT_TO_ACCEPT = withReturnTo(CONSENT_PATH, OWNERSHIP_TRANSFER_PATH);

/** Lỗi do `Providers` xử lý (chuyển sang màn đồng ý): chờ, không báo lại tại chỗ. */
const handledByProviders = (error: unknown): boolean => hasErrorCode(error, ErrorCode.CONSENT_REQUIRED);

function Screen({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-section pt-2">
      <div className="flex min-w-0 flex-col gap-2">
        <Icon aria-hidden="true" strokeWidth={1.5} className="size-icon-button text-muted-foreground" />
        <h1 className="text-h2 break-words">{title}</h1>
        {description ? <div className="text-body break-words text-muted-foreground">{description}</div> : null}
      </div>
      {children}
    </div>
  );
}

function Loading() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-section pt-2">
      <span className="sr-only">Đang tải</span>
      <div aria-hidden="true" className="h-9 w-2/3 animate-pulse rounded-md bg-muted" />
      <div aria-hidden="true" className="h-24 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

/**
 * Đọc token một lần sau khi hydrate: `#token` của link, hoặc token đã giữ khi rời trang để đăng nhập. Giữ được token
 * trong tab thì bỏ `#token` khỏi URL (không còn trên thanh địa chỉ, lịch sử hay `returnTo`).
 */
function useOwnershipTransferToken(): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const fromHash = tokenFromHash(window.location.hash);
    if (fromHash && rememberOwnershipTransferToken(fromHash)) {
      window.history.replaceState(null, '', OWNERSHIP_TRANSFER_PATH);
    }
    setToken(fromHash ?? recallOwnershipTransferToken());
  }, []);
  return token;
}

/** Việc Owner mới quản lý và lời nhắc số điện thoại liên hệ của BTC. */
function Scope({ organizationName }: { organizationName: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p data-slot="ownership-transfer-scope" className="text-body break-words">
        {acceptScope(organizationName)}
      </p>
      <p data-slot="ownership-transfer-phone-reminder" className="text-body-sm break-words text-muted-foreground">
        {CONTACT_PHONE_REMINDER}
      </p>
    </div>
  );
}

/**
 * Nhận quyền Owner của một BTC (Story 10.5-a). Xem trước công khai: tên BTC, việc Owner quản lý, email được mời đã che,
 * lời nhắc cập nhật số điện thoại liên hệ. Chưa đăng nhập → "Đăng nhập" (quay lại đây); không có form đăng ký ở trang
 * này. Đã đăng nhập đúng email → "Nhận quyền Owner" rồi vào dashboard BTC; email khác → nêu email đã che kèm "Đăng xuất".
 * Link sai, hết hạn, đã dùng, đã hủy: mỗi trường hợp một màn với câu riêng, không nêu tên BTC.
 */
export function OwnershipTransferAcceptance() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const token = useOwnershipTransferToken();

  /** Link đã hết dùng (màn của trạng thái đó), hoặc vừa nhận xong (`'accepted'`): token đã quên, không xem trước nữa. */
  const [ended, setEnded] = useState<TransferLinkProblem | 'accepted' | null>(null);

  const me = useQuery({ queryKey: ME_QUERY_KEY, queryFn: ({ signal }) => fetchMe(signal) });
  // Chờ biết ai đang đăng nhập rồi mới xem trước: `emailMatches` theo tài khoản, nên khóa cache có cả id tài khoản.
  const preview = useQuery({
    queryKey: ownershipTransferPreviewQueryKey(token ?? '', me.data?.id ?? null),
    queryFn: token && !ended && !me.isPending ? ({ signal }) => previewOwnershipTransfer(token, signal) : skipToken,
  });

  /** Quên token: bỏ khỏi tab và bỏ mọi bản xem trước khỏi cache (khóa của chúng chứa token thô). */
  const forget = (state: TransferLinkProblem | 'accepted') => {
    setEnded(state);
    forgetOwnershipTransferToken();
    queryClient.removeQueries({ queryKey: OWNERSHIP_TRANSFER_PREVIEW_QUERY_PREFIX });
  };

  const accept = useMutation({
    mutationFn: acceptOwnershipTransfer,
    onSuccess: async ({ organizationId }) => {
      forget('accepted');
      // Quyền vừa đổi: bỏ bản cũ của memberships và BTC rồi vào dashboard BTC.
      queryClient.removeQueries({ queryKey: organizationQueryKey(organizationId) });
      await queryClient.invalidateQueries({ queryKey: MEMBERSHIPS_QUERY_KEY });
      router.replace(organizationDashboardPath(organizationId));
    },
    onError: (error) => {
      // Phiên hết giữa chừng: token vẫn giữ trong tab, đăng nhập xong quay lại nhận tiếp.
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) return router.replace(LOGIN_TO_ACCEPT);
      const problem = transferLinkProblemOf(error);
      if (problem) forget(problem);
    },
  });

  // Token vẫn giữ trong tab: đăng nhập đúng email xong quay lại nhận tiếp.
  const logout = useSignOut(() => router.replace(LOGIN_TO_ACCEPT));

  const signedOut = hasErrorCode(me.error, ErrorCode.UNAUTHENTICATED);
  const needsConsent = Boolean(me.data && !me.data.consentedAt);
  useEffect(() => {
    // Chưa đồng ý NĐ 13 thì chưa nhận được (api trả CONSENT_REQUIRED): sang màn đồng ý rồi quay lại.
    if (needsConsent) router.replace(CONSENT_TO_ACCEPT);
  }, [needsConsent, router]);

  const previewProblem = transferLinkProblemOf(preview.error);
  useEffect(() => {
    if (previewProblem) forget(previewProblem);
    // `forget` chỉ dùng setter và `queryClient` (ổn định): chạy lại theo loại lỗi là đủ.
  }, [previewProblem?.kind]);
  const problem = ended !== null && ended !== 'accepted' ? ended : previewProblem;

  if (token === undefined) return <Loading />;

  if (problem || token === null) {
    const shown = problem ?? transferLinkProblem('invalid');
    return (
      <div data-slot="ownership-transfer-problem" data-kind={shown.kind}>
        <Screen icon={Link2Off} title={shown.title} description={shown.description} />
      </div>
    );
  }

  // Lỗi tải (mạng, 5xx): banner + "Thử lại". 401 của `me` là "chưa đăng nhập", không phải lỗi.
  const previewError = preview.error && !handledByProviders(preview.error) ? preview.error : null;
  const meError = me.error && !signedOut && !handledByProviders(me.error) ? me.error : null;
  const loadError = previewError ?? meError;
  if (loadError) {
    return (
      <div className="pt-2">
        <StatusBanner
          tone="danger"
          title="Chưa tải được lời mời"
          description={messageOf(loadError)}
          action={
            <Button
              type="button"
              variant="link"
              size="sm"
              loading={preview.isFetching || me.isFetching}
              onClick={() => {
                if (previewError) void preview.refetch();
                if (meError) void me.refetch();
              }}
            >
              Thử lại
            </Button>
          }
        />
      </div>
    );
  }

  if (ended === 'accepted' || !preview.data || (!signedOut && !me.data) || needsConsent) return <Loading />;

  const { organizationName, maskedEmail } = preview.data;
  const title = `Bạn được mời nhận quyền Owner của ${organizationName}.`;
  const sentTo = <p data-slot="ownership-transfer-email">Lời mời gửi tới {maskedEmail}.</p>;

  if (signedOut || !me.data) {
    return (
      <Screen
        icon={Crown}
        title={title}
        description={
          <>
            {sentTo}
            <p className="mt-2">Đăng nhập bằng tài khoản có email này để nhận quyền Owner.</p>
          </>
        }
      >
        <Scope organizationName={organizationName} />
        <div className="flex flex-col gap-stack">
          <Button asChild variant="primary" className="w-full sm:w-auto sm:self-start">
            <Link href={LOGIN_TO_ACCEPT}>Đăng nhập</Link>
          </Button>
          <p data-slot="ownership-transfer-sign-up-hint" className="text-body-sm break-words text-muted-foreground">
            {SIGN_UP_HINT}{' '}
            <Link href={REGISTER_PATH} className="underline underline-offset-4">
              Đăng ký
            </Link>
          </p>
        </div>
      </Screen>
    );
  }

  // Sai email: xem trước đã báo (`emailMatches: false`), hoặc api từ chối lúc nhận.
  const mismatch = hasErrorCode(accept.error, ErrorCode.OWNERSHIP_TRANSFER_EMAIL_MISMATCH) ? accept.error : null;
  if (mismatch || preview.data.emailMatches === false) {
    const details = mismatch ? OwnershipTransferEmailMismatchDetails.safeParse(mismatch.details) : null;
    const masked = details?.success ? details.data.maskedEmail : maskedEmail;
    return (
      <Screen
        icon={MailX}
        title={`Lời mời này gửi tới ${masked}.`}
        description={`Bạn đang đăng nhập bằng ${accountLabel(me.data)}. Đăng xuất rồi đăng nhập bằng tài khoản có email nhận lời mời để nhận quyền Owner.`}
      >
        {logout.isError ? <StatusBanner tone="danger" title="Chưa đăng xuất được. Vui lòng thử lại." /> : null}
        <Button
          type="button"
          variant="primary"
          className="w-full sm:w-auto sm:self-start"
          loading={logout.isPending || logout.isSuccess}
          onClick={() => logout.mutate()}
        >
          Đăng xuất
        </Button>
      </Screen>
    );
  }

  const acceptFailure =
    accept.error && !handledByProviders(accept.error) && !hasErrorCode(accept.error, ErrorCode.UNAUTHENTICATED)
      ? accept.error
      : null;

  return (
    <Screen
      icon={Crown}
      title={title}
      description={<p>Bạn đang đăng nhập bằng {accountLabel(me.data)}.</p>}
    >
      <Scope organizationName={organizationName} />
      {acceptFailure ? (
        <StatusBanner tone="danger" title="Chưa nhận được quyền Owner" description={messageOf(acceptFailure)} />
      ) : null}
      <Button
        type="button"
        variant="primary"
        className="w-full sm:w-auto sm:self-start"
        loading={accept.isPending || accept.isSuccess}
        onClick={() => accept.mutate(token)}
      >
        Nhận quyền Owner
      </Button>
    </Screen>
  );
}
