'use client';

import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CHECKER_INVITE_PATH, checkinScanPath, ErrorCode, type RegisterInvitedResponse } from '@tickee/contracts';
import { Link2Off, ScanLine, UserRoundX, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

import { InvitedRegisterForm } from '@/components/tickee/invited-register-form';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { messageOf } from '@/lib/api/message-of';
import { accountLabel, fetchMe, hasErrorCode, ME_QUERY_KEY } from '@/lib/auth/api';
import { tokenFromHash } from '@/lib/auth/hash-token';
import { CONSENT_PATH, LOGIN_PATH, withReturnTo } from '@/lib/auth/return-to';
import { acceptCheckerInvite, checkerInvitePreviewQueryKey, previewCheckerInvite } from '@/lib/checkin/api';
import {
  forgetCheckerInviteToken,
  recallCheckerInviteToken,
  rememberCheckerInviteToken,
} from '@/lib/checkin/invite-token';

/** Link hết hạn, bị thu hồi, token sai hoặc thiếu (UX-DR27): không lộ tên Sự kiện. */
const INVALID_TITLE = 'Link mời đã hết hạn.';
const INVALID_DESCRIPTION = 'Liên hệ BTC để nhận link mới.';
/** Người đã bị thu hồi ở Sự kiện không tự nhận lại bằng link (UX-DR33): câu của `403 EVENT_ACCESS_REVOKED`. */
const REVOKED_TITLE = 'Bạn không còn quyền ở Sự kiện này.';
/** Đã là Thành viên Sự kiện nhưng không có quyền Soát vé (`canScan: false`, Story 10.3): link không cấp thêm quyền. */
const MEMBER_WITHOUT_SCAN_TITLE = 'Bạn đã là thành viên của Sự kiện này.';
const MEMBER_WITHOUT_SCAN_DESCRIPTION = 'Nhờ Owner cấp thêm quyền Soát vé.';

/** `returnTo` luôn là `/loi-moi-ctv`, không bao giờ kèm token. */
const LOGIN_TO_ACCEPT = withReturnTo(LOGIN_PATH, CHECKER_INVITE_PATH);
const CONSENT_TO_ACCEPT = withReturnTo(CONSENT_PATH, CHECKER_INVITE_PATH);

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
    <div className="flex flex-col gap-section pt-2">
      <div className="flex flex-col gap-2">
        <Icon aria-hidden="true" strokeWidth={1.5} className="size-icon-button text-muted-foreground" />
        <h1 className="text-headline break-words">{title}</h1>
        {description ? <div className="text-body text-muted-foreground break-words">{description}</div> : null}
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
      <div aria-hidden="true" className="h-24 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}

/**
 * Đọc token một lần sau khi hydrate: `#token` của link, hoặc token đã giữ khi rời trang để đăng nhập. Giữ được token
 * trong tab thì bỏ `#token` khỏi URL: không còn trên thanh địa chỉ/lịch sử, và không lọt vào `returnTo` mà `Providers`
 * dựng từ URL hiện tại (chuyển sang màn đồng ý). Không giữ được thì để nguyên `#`.
 */
function useCheckerInviteToken(): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const fromHash = tokenFromHash(window.location.hash);
    if (fromHash && rememberCheckerInviteToken(fromHash)) {
      window.history.replaceState(null, '', CHECKER_INVITE_PATH);
    }
    setToken(fromHash ?? recallCheckerInviteToken());
  }, []);
  return token;
}

/**
 * Nhận lời mời CTV soát vé (FR-26, UX-DR27, UX-DR33). Xem trước công khai: tên Sự kiện, tên BTC, "Nhận soát vé". Chưa
 * đăng nhập → "Đăng nhập" (quay lại đây, bấm "Nhận soát vé") hoặc "Tạo tài khoản" (form, xong thì vào thẳng Màn quét);
 * đã đăng nhập → gọi accept → Màn quét.
 * Người đã quét được Sự kiện (Thành viên Sự kiện `active` có quyền Soát vé, Owner) được xem trước trả `scanEventId` →
 * vào thẳng Màn quét, không gọi accept. Thành viên `active` không có quyền Soát vé bấm "Nhận soát vé" nhận `canScan:
 * false` → màn "Bạn đã là thành viên của Sự kiện này.", không vào Màn quét; token vẫn giữ trong tab (tải lại thì về
 * xem trước, nhận lại được khi Owner đã cấp quyền). Token bị bỏ khỏi tab khi nhận xong với `canScan: true`, khi vào
 * thẳng Màn quét, khi link hỏng và khi người nhận đã bị thu hồi.
 */
export function CheckerInviteAcceptance() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const token = useCheckerInviteToken();
  // Chưa đăng nhập: chọn "Đăng nhập" hoặc "Tạo tài khoản" (form). `registered`: đã tạo xong, đang vào Màn quét.
  const [creating, setCreating] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [registerError, setRegisterError] = useState<unknown>(null);

  const me = useQuery({ queryKey: ME_QUERY_KEY, queryFn: ({ signal }) => fetchMe(signal) });
  const preview = useQuery({
    queryKey: checkerInvitePreviewQueryKey(token ?? ''),
    queryFn: token ? ({ signal }) => previewCheckerInvite(token, signal) : skipToken,
  });

  const accept = useMutation({
    mutationFn: acceptCheckerInvite,
    onSuccess: ({ eventId, canScan }) => {
      // Thiếu quyền Soát vé: ở lại trang, hiện màn "Nhờ Owner…" (Màn quét sẽ trả 403). Token vẫn giữ: link không hỏng,
      // tải lại thì thấy lại xem trước và nhận được ngay khi Owner cấp quyền.
      if (!canScan) return;
      forgetCheckerInviteToken();
      router.replace(checkinScanPath(eventId));
    },
    onError: (error) => {
      // Phiên hết giữa chừng: token vẫn giữ trong tab, đăng nhập xong quay lại nhận tiếp.
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) router.replace(LOGIN_TO_ACCEPT);
      else if (
        hasErrorCode(error, ErrorCode.CHECKER_INVITE_INVALID) ||
        hasErrorCode(error, ErrorCode.EVENT_ACCESS_REVOKED)
      ) {
        forgetCheckerInviteToken();
      }
    },
  });

  const signedOut = hasErrorCode(me.error, ErrorCode.UNAUTHENTICATED);
  const needsConsent = Boolean(me.data && !me.data.consentedAt);
  useEffect(() => {
    // Chưa đồng ý NĐ 13 thì chưa nhận được (api trả CONSENT_REQUIRED): sang màn đồng ý rồi quay lại.
    if (needsConsent) router.replace(CONSENT_TO_ACCEPT);
  }, [needsConsent, router]);

  // Đã quét được Sự kiện này (Thành viên Sự kiện có quyền Soát vé, Owner): vào thẳng Màn quét, không gọi accept.
  const scanEventId = preview.data?.scanEventId ?? null;
  useEffect(() => {
    if (!scanEventId) return;
    forgetCheckerInviteToken();
    router.replace(checkinScanPath(scanEventId));
  }, [scanEventId, router]);

  const onRegisterFailure = (error: unknown) => {
    // Link hết hạn hay đã thu hồi giữa chừng: bỏ token khỏi tab như các đường nhận khác.
    if (hasErrorCode(error, ErrorCode.CHECKER_INVITE_INVALID)) forgetCheckerInviteToken();
    setRegisterError(error);
  };

  const onRegistered = async (result: RegisterInvitedResponse) => {
    setRegistered(true);
    forgetCheckerInviteToken();
    // Phiên mới: tải lại `me` cho Màn quét.
    await queryClient.resetQueries({ queryKey: ME_QUERY_KEY });
    router.replace(checkinScanPath(result.eventId));
  };

  const previewInvalid = hasErrorCode(preview.error, ErrorCode.CHECKER_INVITE_INVALID);
  useEffect(() => {
    if (previewInvalid) forgetCheckerInviteToken();
  }, [previewInvalid]);

  if (token === undefined || registered) return <Loading />;

  if (accept.data && !accept.data.canScan) {
    return <Screen icon={UserRoundX} title={MEMBER_WITHOUT_SCAN_TITLE} description={MEMBER_WITHOUT_SCAN_DESCRIPTION} />;
  }

  if (
    token === null ||
    previewInvalid ||
    hasErrorCode(accept.error, ErrorCode.CHECKER_INVITE_INVALID) ||
    hasErrorCode(registerError, ErrorCode.CHECKER_INVITE_INVALID)
  ) {
    return <Screen icon={Link2Off} title={INVALID_TITLE} description={INVALID_DESCRIPTION} />;
  }

  if (hasErrorCode(accept.error, ErrorCode.EVENT_ACCESS_REVOKED)) {
    return <Screen icon={UserRoundX} title={REVOKED_TITLE} />;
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

  if (!preview.data || scanEventId || (!signedOut && !me.data) || needsConsent) return <Loading />;

  const { eventName, organizationName } = preview.data;
  const title = `Bạn được mời soát vé cho ${eventName}.`;
  const organizer = <p data-slot="checker-invite-organization">BTC: {organizationName}</p>;

  if (signedOut || !me.data) {
    if (creating) {
      return (
        <Screen icon={ScanLine} title={title} description={organizer}>
          <InvitedRegisterForm
            token={token}
            returnTo={CHECKER_INVITE_PATH}
            onRegistered={onRegistered}
            onFailure={onRegisterFailure}
            onCancel={() => setCreating(false)}
          />
        </Screen>
      );
    }
    return (
      <Screen icon={ScanLine} title={title} description={organizer}>
        <div className="flex flex-col gap-stack sm:flex-row">
          <Button asChild className="w-full sm:w-auto">
            <Link href={LOGIN_TO_ACCEPT}>Đăng nhập</Link>
          </Button>
          <Button type="button" variant="secondary" className="w-full sm:w-auto" onClick={() => setCreating(true)}>
            Tạo tài khoản
          </Button>
        </div>
      </Screen>
    );
  }

  const acceptFailure =
    accept.error &&
    !handledByProviders(accept.error) &&
    !hasErrorCode(accept.error, ErrorCode.UNAUTHENTICATED)
      ? accept.error
      : null;

  return (
    <Screen
      icon={ScanLine}
      title={title}
      description={
        <>
          {organizer}
          <p className="mt-2">Bạn đang đăng nhập bằng {accountLabel(me.data)}.</p>
        </>
      }
    >
      {acceptFailure ? (
        <StatusBanner tone="danger" title="Chưa nhận được lời mời" description={messageOf(acceptFailure)} />
      ) : null}
      <Button
        type="button"
        className="w-full sm:w-auto sm:self-start"
        loading={accept.isPending || accept.isSuccess}
        onClick={() => accept.mutate(token)}
      >
        Nhận soát vé
      </Button>
    </Screen>
  );
}
