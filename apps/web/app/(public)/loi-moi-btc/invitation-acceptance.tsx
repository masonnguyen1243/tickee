'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ErrorCode,
  InvitationEmailMismatchDetails,
  ORGANIZATION_INVITATION_PATH,
  organizationDashboardPath,
  type RegisterInvitedResponse,
} from '@tickee/contracts';
import { Link2Off, UserRoundPlus, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

import { InvitedRegisterForm } from '@/components/tickee/invited-register-form';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api/errors';
import { accountLabel, fetchMe, hasErrorCode, ME_QUERY_KEY } from '@/lib/auth/api';
import { CONSENT_PATH, LOGIN_PATH, withReturnTo } from '@/lib/auth/return-to';
import { useSignOut } from '@/lib/auth/use-sign-out';
import { acceptInvitation, MEMBERSHIPS_QUERY_KEY, previewInvitation } from '@/lib/organizer/api';
import {
  forgetInvitationToken,
  recallInvitationToken,
  rememberInvitationToken,
  tokenFromHash,
} from '@/lib/organizer/invitation-token';

/** Lỗi khiến link không dùng được nữa (xem trước hoặc nhận). */
const UNUSABLE: Partial<Record<ErrorCode, string>> = {
  [ErrorCode.INVITATION_INVALID]: 'Link mời không hợp lệ.',
  [ErrorCode.INVITATION_EXPIRED]: 'Link mời đã hết hạn.',
  [ErrorCode.INVITATION_USED]: 'Link mời đã được dùng.',
};

const unusableTitle = (error: unknown): string | null =>
  error instanceof ApiError ? (UNUSABLE[error.code] ?? null) : null;

/** Tài khoản chưa có email nhận lời mời mà email của lời mời đã thuộc tài khoản khác (409 `EMAIL_IN_USE`). */
const EMAIL_TAKEN_MESSAGE = 'Email của lời mời đã thuộc tài khoản khác.';

const LOGIN_TO_ACCEPT = withReturnTo(LOGIN_PATH, ORGANIZATION_INVITATION_PATH);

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
function useInvitationToken(): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const fromHash = tokenFromHash(window.location.hash);
    if (fromHash && rememberInvitationToken(fromHash)) {
      window.history.replaceState(null, '', ORGANIZATION_INVITATION_PATH);
    }
    setToken(fromHash ?? recallInvitationToken());
  }, []);
  return token;
}

/**
 * Nhận lời mời làm Admin (FR-2). Xem trước công khai (tên BTC, email lời mời đã che, hoặc lý do link không dùng được);
 * chưa đăng nhập → "Đăng nhập" (quay lại đây sau đăng nhập) hoặc "Tạo tài khoản" (form, xong thì vào thẳng dashboard
 * của BTC); đã đăng nhập → "Nhận lời mời" → dashboard của BTC. Email khác email lời mời → email đã che + "Đăng xuất".
 */
export function InvitationAcceptance() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const token = useInvitationToken();
  // Chưa đăng nhập: chọn "Đăng nhập" hoặc "Tạo tài khoản" (form). `registered`: đã tạo xong, đang chuyển vào dashboard.
  const [creating, setCreating] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [registerError, setRegisterError] = useState<unknown>(null);

  const me = useQuery({ queryKey: ME_QUERY_KEY, queryFn: ({ signal }) => fetchMe(signal) });
  const preview = useQuery({
    queryKey: ['organizer', 'invitation-preview', token],
    queryFn: () => previewInvitation(token!),
    enabled: Boolean(token),
  });

  const accept = useMutation({
    mutationFn: acceptInvitation,
    onSuccess: (result) => {
      forgetInvitationToken();
      void queryClient.invalidateQueries({ queryKey: MEMBERSHIPS_QUERY_KEY });
      router.replace(organizationDashboardPath(result.organizationId));
    },
    onError: (error) => {
      if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) router.replace(LOGIN_TO_ACCEPT);
      else if (unusableTitle(error)) forgetInvitationToken();
    },
  });

  // Token vẫn giữ trong tab: đăng nhập đúng email xong quay lại nhận tiếp.
  const logout = useSignOut(() => router.replace(LOGIN_TO_ACCEPT));

  const signedOut = hasErrorCode(me.error, ErrorCode.UNAUTHENTICATED);
  const needsConsent = Boolean(me.data && !me.data.consentedAt);
  useEffect(() => {
    // Chưa đồng ý NĐ 13 thì chưa nhận được (api trả CONSENT_REQUIRED): sang màn đồng ý rồi quay lại.
    if (needsConsent) router.replace(withReturnTo(CONSENT_PATH, ORGANIZATION_INVITATION_PATH));
  }, [needsConsent, router]);

  const onRegisterFailure = (error: unknown) => {
    // Link hết hạn, đã dùng hay đã thu hồi giữa chừng: bỏ token khỏi tab như các đường nhận khác.
    if (unusableTitle(error)) forgetInvitationToken();
    setRegisterError(error);
  };

  const onRegistered = async (result: RegisterInvitedResponse) => {
    if (!('organizationId' in result)) return;
    setRegistered(true);
    forgetInvitationToken();
    // Phiên mới: tải lại `me` và danh sách BTC cho trang đích (không đụng tới xem trước: lời mời đã nhận rồi).
    await queryClient.resetQueries({ queryKey: ME_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: MEMBERSHIPS_QUERY_KEY });
    router.replace(organizationDashboardPath(result.organizationId));
  };

  const previewUnusable = unusableTitle(preview.error);
  useEffect(() => {
    if (previewUnusable) forgetInvitationToken();
  }, [previewUnusable]);

  if (token === undefined || registered) return <Loading />;

  const unusable = token === null ? UNUSABLE.INVITATION_INVALID : (previewUnusable ?? unusableTitle(accept.error) ?? unusableTitle(registerError));
  if (token === null || unusable) {
    return (
      <Screen icon={Link2Off} title={unusable ?? 'Link mời không hợp lệ.'} description="Liên hệ Owner để nhận link mới." />
    );
  }

  if (hasErrorCode(accept.error, ErrorCode.INVITATION_EMAIL_MISMATCH)) {
    const details = InvitationEmailMismatchDetails.safeParse(accept.error.details);
    const masked = details.success ? details.data.maskedEmail : 'một email khác';
    return (
      <Screen
        icon={Link2Off}
        title={`Lời mời này gửi tới ${masked}.`}
        description={
          me.data
            ? `Bạn đang đăng nhập bằng ${accountLabel(me.data)}. Đăng xuất rồi đăng nhập bằng email nhận lời mời để nhận.`
            : 'Đăng xuất rồi đăng nhập bằng email nhận lời mời để nhận.'
        }
      >
        {logout.isError ? <StatusBanner tone="danger" title="Chưa đăng xuất được. Vui lòng thử lại." /> : null}
        <Button
          type="button"
          className="self-start"
          loading={logout.isPending || logout.isSuccess}
          onClick={() => logout.mutate()}
        >
          Đăng xuất
        </Button>
      </Screen>
    );
  }

  // Lỗi tải (mạng, 5xx): banner + "Thử lại". 401 của `me` là "chưa đăng nhập", không phải lỗi.
  const loadError = preview.error ?? (signedOut ? null : me.error);
  if (loadError) {
    return (
      <div className="pt-2">
        <StatusBanner
          tone="danger"
          title="Chưa tải được lời mời"
          description={loadError instanceof ApiError ? loadError.message : 'Vui lòng thử lại.'}
          action={
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => {
                void preview.refetch();
                void me.refetch();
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

  const title = `Bạn được mời làm Admin của ${preview.data.organizationName}.`;
  const role = 'Admin cùng Owner tạo và quản lý Sự kiện, xem Đơn và doanh thu của BTC.';

  if (signedOut || !me.data) {
    if (creating) {
      return (
        <Screen icon={UserRoundPlus} title={title} description={`${role} Tạo tài khoản để nhận lời mời.`}>
          <InvitedRegisterForm
            mode={{ kind: 'admin', token, maskedEmail: preview.data.maskedEmail }}
            returnTo={ORGANIZATION_INVITATION_PATH}
            onRegistered={onRegistered}
            onFailure={onRegisterFailure}
            onCancel={() => setCreating(false)}
          />
        </Screen>
      );
    }
    return (
      <Screen icon={UserRoundPlus} title={title} description={`${role} Đăng nhập hoặc tạo tài khoản để nhận lời mời.`}>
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

  const acceptFailure = accept.error && !hasErrorCode(accept.error, ErrorCode.CONSENT_REQUIRED) ? accept.error : null;

  return (
    <Screen
      icon={UserRoundPlus}
      title={title}
      description={
        <>
          <p>{role}</p>
          <p className="mt-2">Bạn đang đăng nhập bằng {accountLabel(me.data)}.</p>
        </>
      }
    >
      {acceptFailure && !hasErrorCode(acceptFailure, ErrorCode.UNAUTHENTICATED) ? (
        <StatusBanner
          tone="danger"
          title="Chưa nhận được lời mời"
          description={
            hasErrorCode(acceptFailure, ErrorCode.EMAIL_IN_USE)
              ? EMAIL_TAKEN_MESSAGE
              : acceptFailure instanceof ApiError
                ? acceptFailure.message
                : 'Vui lòng thử lại.'
          }
        />
      ) : null}
      <Button
        type="button"
        className="self-start"
        loading={accept.isPending || accept.isSuccess}
        onClick={() => accept.mutate(token)}
      >
        Nhận lời mời
      </Button>
    </Screen>
  );
}
