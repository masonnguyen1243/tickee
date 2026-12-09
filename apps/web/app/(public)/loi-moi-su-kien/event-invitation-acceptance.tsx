'use client';

import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  checkinScanPath,
  ErrorCode,
  EVENT_INVITATION_PATH,
  EventInvitationEmailMismatchDetails,
  eventEntryOf,
  eventPermissionLabels,
  isScannerOnly,
  Permission,
  type AcceptedEventInvitation,
  type EventPermission,
  type RegisterInvitedResponse,
} from '@tickee/contracts';
import { CircleCheck, Link2Off, MailX, UserRoundPlus, UserRoundX, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

import { InvitedRegisterForm } from '@/components/tickee/invited-register-form';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { messageOf } from '@/lib/api/message-of';
import { accountLabel, fetchMe, hasErrorCode, ME_QUERY_KEY } from '@/lib/auth/api';
import { tokenFromHash } from '@/lib/auth/hash-token';
import { CONSENT_PATH, LOGIN_PATH, ORGANIZATIONS_PATH, withReturnTo } from '@/lib/auth/return-to';
import { useSignOut } from '@/lib/auth/use-sign-out';
import { MEMBERSHIPS_QUERY_KEY } from '@/lib/organizer/api';
import {
  forgetEventInvitationToken,
  recallEventInvitationToken,
  rememberEventInvitationToken,
} from '@/lib/organizer/event-invitation-token';
import {
  acceptEventInvitation,
  eventInvitationPreviewQueryKey,
  previewEventInvitation,
} from '@/lib/organizer/event-members-api';
import { eventEntryPath } from '@/lib/organizer/viewer';

/** Link sai, hết hạn, đã nhận, đã thu hồi: một màn, không lộ tên Sự kiện. */
const INVALID_TITLE = 'Lời mời đã hết hạn.';
const INVALID_DESCRIPTION = 'Liên hệ người mời để nhận lời mời mới.';
/** Người đã bị thu hồi ở Sự kiện không vào lại được bằng lời mời. */
const REVOKED_TITLE = 'Bạn không còn quyền ở Sự kiện này.';
const REVOKED_DESCRIPTION = 'Liên hệ Owner của BTC nếu bạn cần vào lại.';

/** `returnTo` luôn là `/loi-moi-su-kien`, không bao giờ kèm token. */
const LOGIN_TO_ACCEPT = withReturnTo(LOGIN_PATH, EVENT_INVITATION_PATH);
const CONSENT_TO_ACCEPT = withReturnTo(CONSENT_PATH, EVENT_INVITATION_PATH);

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

/** Danh sách quyền của lời mời, bằng nhãn tiếng Việt của contracts. */
function PermissionList({ permissions }: { permissions: readonly EventPermission[] }) {
  return (
    <div data-slot="event-invitation-permissions" className="flex min-w-0 flex-col gap-1">
      <p className="text-label">Quyền của bạn ở Sự kiện này</p>
      <ul className="list-disc pl-5 text-body">
        {eventPermissionLabels(permissions).map((label) => (
          <li key={label} className="break-words">
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Đọc token một lần sau khi hydrate: `#token` của link, hoặc token đã giữ khi rời trang để đăng nhập. Giữ được token
 * trong tab thì bỏ `#token` khỏi URL (không còn trên thanh địa chỉ, lịch sử hay `returnTo`).
 */
function useEventInvitationToken(): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const fromHash = tokenFromHash(window.location.hash);
    if (fromHash && rememberEventInvitationToken(fromHash)) {
      window.history.replaceState(null, '', EVENT_INVITATION_PATH);
    }
    setToken(fromHash ?? recallEventInvitationToken());
  }, []);
  return token;
}

/** Lời mời vừa nhận, cho màn xác nhận; `organizationId` vắng khi dựng từ bản xem trước. */
type AcceptedState = Omit<AcceptedEventInvitation, 'organizationId'> & { organizationId?: string };

/** Tập quyền chỉ gồm quyền Soát vé: không có tab dashboard nào. */
const canScanOnly = (accepted: AcceptedState): boolean => isScannerOnly(accepted.permissions);

/**
 * Nhận lời mời vào một Sự kiện (Story 10.2). Xem trước công khai: tên Sự kiện, tên BTC, danh sách quyền, email được mời
 * đã che. Chưa đăng nhập → "Đăng nhập" (quay lại đây) hoặc "Tạo tài khoản" (form, tài khoản dùng email của lời mời); đã
 * đăng nhập đúng email → "Nhận lời mời"; email khác → nêu email đã che kèm "Đăng xuất". Nhận xong hiện màn xác nhận:
 * "Vào Sự kiện" mở tab đầu tiên có quyền (Story 10.4); có quyền Soát vé thì thêm "Mở Màn quét" (người chỉ Soát vé chỉ có
 * nút này), không thì "Về trang chủ".
 */
export function EventInvitationAcceptance() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const token = useEventInvitationToken();
  const [creating, setCreating] = useState(false);
  // `organizationId` có thể vắng (bản dựng từ xem trước không có id BTC).
  const [accepted, setAccepted] = useState<AcceptedState | null>(null);
  const [registerError, setRegisterError] = useState<unknown>(null);

  const me = useQuery({ queryKey: ME_QUERY_KEY, queryFn: ({ signal }) => fetchMe(signal) });
  // Chờ biết ai đang đăng nhập rồi mới xem trước: `emailMatches` theo tài khoản, nên khóa cache có cả id tài khoản.
  const preview = useQuery({
    queryKey: eventInvitationPreviewQueryKey(token ?? '', me.data?.id ?? null),
    queryFn: token && !accepted && !me.isPending ? ({ signal }) => previewEventInvitation(token, signal) : skipToken,
  });

  const unusable = (error: unknown): boolean =>
    hasErrorCode(error, ErrorCode.EVENT_INVITATION_INVALID) || hasErrorCode(error, ErrorCode.EVENT_ACCESS_REVOKED);

  const accept = useMutation({
    mutationFn: acceptEventInvitation,
    onSuccess: (result) => {
      forgetEventInvitationToken();
      setAccepted(result);
      void queryClient.invalidateQueries({ queryKey: MEMBERSHIPS_QUERY_KEY });
    },
    onError: (error) => {
      // Phiên hết giữa chừng: token vẫn giữ trong tab, đăng nhập xong quay lại nhận tiếp.
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) router.replace(LOGIN_TO_ACCEPT);
      else if (unusable(error)) forgetEventInvitationToken();
    },
  });

  // Token vẫn giữ trong tab: đăng nhập đúng email xong quay lại nhận tiếp.
  const logout = useSignOut(() => router.replace(LOGIN_TO_ACCEPT));

  const signedOut = hasErrorCode(me.error, ErrorCode.UNAUTHENTICATED);
  const needsConsent = Boolean(me.data && !me.data.consentedAt) && !accepted;
  useEffect(() => {
    // Chưa đồng ý NĐ 13 thì chưa nhận được (api trả CONSENT_REQUIRED): sang màn đồng ý rồi quay lại.
    if (needsConsent) router.replace(CONSENT_TO_ACCEPT);
  }, [needsConsent, router]);

  const onRegisterFailure = (error: unknown) => {
    if (unusable(error)) forgetEventInvitationToken();
    setRegisterError(error);
  };

  const onRegistered = (result: RegisterInvitedResponse) => {
    forgetEventInvitationToken();
    // Api luôn kèm `eventInvitation` cho dạng này; thiếu thì vẫn không kẹt ở form.
    setAccepted(
      result.eventInvitation ?? {
        eventId: result.eventId,
        eventName: preview.data?.eventName ?? 'Sự kiện',
        organizationName: preview.data?.organizationName ?? '',
        permissions: preview.data?.permissions ?? [],
      },
    );
    // Phiên mới: tải lại `me` và danh sách Sự kiện được giao cho các trang sau.
    void queryClient.resetQueries({ queryKey: ME_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: MEMBERSHIPS_QUERY_KEY });
  };

  const previewInvalid = hasErrorCode(preview.error, ErrorCode.EVENT_INVITATION_INVALID);
  useEffect(() => {
    if (previewInvalid) forgetEventInvitationToken();
  }, [previewInvalid]);

  if (accepted) {
    const canScan = accepted.permissions.includes(Permission.CHECKIN_SCAN);
    // Lối vào dashboard của Sự kiện (Story 10.4): tab đầu tiên có quyền (người chỉ có quyền Xử lý "Cần xử lý": trang Cần
    // xử lý). Người chỉ Soát vé không có tab nào: chỉ còn "Mở Màn quét". Không biết id BTC (bản dựng từ xem trước) thì
    // qua trang đích `/btc`.
    const entry = accepted.organizationId
      ? eventEntryOf({ ...accepted, organizationId: accepted.organizationId })
      : null;
    let eventHref: string | null;
    if (entry) eventHref = entry.kind === 'scan' ? null : eventEntryPath(entry);
    else eventHref = canScanOnly(accepted) ? null : ORGANIZATIONS_PATH;
    return (
      <Screen
        icon={CircleCheck}
        title={`Bạn đã vào ${accepted.eventName}.`}
        description={
          accepted.organizationName ? (
            <p data-slot="event-invitation-organization">BTC: {accepted.organizationName}</p>
          ) : undefined
        }
      >
        <PermissionList permissions={accepted.permissions} />
        <div className="flex flex-col gap-stack sm:flex-row sm:flex-wrap sm:items-center">
          {eventHref ? (
            <Button asChild className="w-full sm:w-auto">
              <Link href={eventHref}>Vào Sự kiện</Link>
            </Button>
          ) : null}
          {canScan ? (
            <Button asChild variant={eventHref ? 'secondary' : undefined} className="w-full sm:w-auto">
              <Link href={checkinScanPath(accepted.eventId)}>Mở Màn quét</Link>
            </Button>
          ) : (
            <Button asChild variant={eventHref ? 'secondary' : undefined} className="w-full sm:w-auto">
              <Link href="/">Về trang chủ</Link>
            </Button>
          )}
        </div>
      </Screen>
    );
  }

  if (token === undefined) return <Loading />;

  if (
    token === null ||
    previewInvalid ||
    hasErrorCode(accept.error, ErrorCode.EVENT_INVITATION_INVALID) ||
    hasErrorCode(registerError, ErrorCode.EVENT_INVITATION_INVALID)
  ) {
    return <Screen icon={Link2Off} title={INVALID_TITLE} description={INVALID_DESCRIPTION} />;
  }

  if (hasErrorCode(accept.error, ErrorCode.EVENT_ACCESS_REVOKED)) {
    return <Screen icon={UserRoundX} title={REVOKED_TITLE} description={REVOKED_DESCRIPTION} />;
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

  if (!preview.data || (!signedOut && !me.data) || needsConsent) return <Loading />;

  const { eventName, organizationName, permissions, maskedEmail } = preview.data;
  const title = `Bạn được mời vào ${eventName}.`;
  const organizer = <p data-slot="event-invitation-organization">BTC: {organizationName}</p>;
  const sentTo = <p data-slot="event-invitation-email">Lời mời gửi tới {maskedEmail}.</p>;

  if (signedOut || !me.data) {
    if (creating) {
      return (
        <Screen icon={UserRoundPlus} title={title} description={organizer}>
          <InvitedRegisterForm
            token={token}
            eventInvitation={{ maskedEmail }}
            returnTo={EVENT_INVITATION_PATH}
            onRegistered={onRegistered}
            onFailure={onRegisterFailure}
            onCancel={() => setCreating(false)}
          />
        </Screen>
      );
    }
    return (
      <Screen
        icon={UserRoundPlus}
        title={title}
        description={
          <>
            {organizer}
            <div className="mt-2">{sentTo}</div>
            <p className="mt-2">Đăng nhập bằng tài khoản có email này, hoặc tạo tài khoản để nhận lời mời.</p>
          </>
        }
      >
        <PermissionList permissions={permissions} />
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

  // Sai email: xem trước đã báo (`emailMatches: false`), hoặc api từ chối lúc nhận.
  const mismatch = hasErrorCode(accept.error, ErrorCode.EVENT_INVITATION_EMAIL_MISMATCH) ? accept.error : null;
  if (mismatch || preview.data.emailMatches === false) {
    const details = mismatch ? EventInvitationEmailMismatchDetails.safeParse(mismatch.details) : null;
    const masked = details?.success ? details.data.maskedEmail : maskedEmail;
    return (
      <Screen
        icon={MailX}
        title={`Lời mời này gửi tới ${masked}.`}
        description={`Bạn đang đăng nhập bằng ${accountLabel(me.data)}. Đăng xuất rồi đăng nhập bằng tài khoản có email nhận lời mời để nhận.`}
      >
        {logout.isError ? <StatusBanner tone="danger" title="Chưa đăng xuất được. Vui lòng thử lại." /> : null}
        <Button
          type="button"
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
      icon={UserRoundPlus}
      title={title}
      description={
        <>
          {organizer}
          <p className="mt-2">Bạn đang đăng nhập bằng {accountLabel(me.data)}.</p>
        </>
      }
    >
      <PermissionList permissions={permissions} />
      {acceptFailure ? (
        <StatusBanner tone="danger" title="Chưa nhận được lời mời" description={messageOf(acceptFailure)} />
      ) : null}
      <Button
        type="button"
        className="w-full sm:w-auto sm:self-start"
        loading={accept.isPending}
        onClick={() => accept.mutate(token)}
      >
        Nhận lời mời
      </Button>
    </Screen>
  );
}
