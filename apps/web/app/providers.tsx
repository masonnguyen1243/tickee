'use client';

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorCode, isMemberAccountMe, type Me } from '@tickee/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { ReauthDialog } from '@/components/tickee/reauth-dialog';
import { hasErrorCode, ME_QUERY_KEY } from '@/lib/auth/api';
import {
  ACCOUNT_DISABLED_LOGIN_PATH,
  CONSENT_PATH,
  LOGIN_PATH,
  sessionEndedLoginPath,
  withReturnTo,
} from '@/lib/auth/return-to';
import { clearGroupGrants } from '@/lib/auth/reauth';
import { markMemberSessionEnded } from '@/lib/auth/session-ended';
import { shouldRetryQuery } from '@/lib/api/retry';

function makeQueryClient(
  onConsentRequired: () => void,
  onAccountDisabled: () => void,
  onMemberSessionEnded: () => void,
): QueryClient {
  const handle = (error: unknown) => {
    if (hasErrorCode(error, ErrorCode.CONSENT_REQUIRED)) onConsentRequired();
    // Tài khoản Thành viên bị BTC khóa giữa phiên (Story 11.1): api đã xóa phiên; bỏ cache, về đăng nhập.
    if (hasErrorCode(error, ErrorCode.ACCOUNT_DISABLED)) onAccountDisabled();
    // `401` khi `Me` đang cache là Tài khoản Thành viên (Story 11.2): BTC vừa đặt lại mật khẩu hoặc xóa tài khoản.
    if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) {
      // Session đã mất: grant nhóm (gắn session) không còn dùng được, không để sang phiên sau.
      clearGroupGrants();
      const me = client.getQueryData<Me>(ME_QUERY_KEY);
      if (me && isMemberAccountMe(me)) onMemberSessionEnded();
    }
  };
  const client = new QueryClient({
    // Tài khoản chưa đồng ý NĐ 13 gọi API nào (ngoài me/consent/sign-out) cũng nhận CONSENT_REQUIRED → màn đồng ý.
    queryCache: new QueryCache({ onError: handle }),
    mutationCache: new MutationCache({ onError: handle }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: shouldRetryQuery,
      },
    },
  });
  return client;
}

const currentLocation = () => `${window.location.pathname}${window.location.search}${window.location.hash}`;

export function Providers({ children }: { children: ReactNode }) {
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  // Effect của cha chạy sau mọi effect con: tới đây cả cây đã hydrate. e2e chờ dấu này rồi mới gõ/bấm
  // (gõ trước khi hydrate thì React ghi đè ô bằng state rỗng; bấm thì chưa có handler).
  useEffect(() => {
    document.documentElement.dataset.hydrated = '';
  }, []);

  const clientRef = useRef<QueryClient | null>(null);
  const [queryClient] = useState(() => {
    const client = makeQueryClient(
      () => {
        if (window.location.pathname === CONSENT_PATH) return;
        // `replace`: Back từ màn đồng ý không quay lại trang vừa báo CONSENT_REQUIRED (tránh vòng lặp).
        routerRef.current.replace(withReturnTo(CONSENT_PATH, currentLocation()));
      },
      () => {
        clientRef.current?.clear();
        clearGroupGrants();
        if (window.location.pathname === LOGIN_PATH) return;
        routerRef.current.replace(ACCOUNT_DISABLED_LOGIN_PATH);
      },
      () => {
        // Đánh dấu trước khi bỏ cache: các nơi khác đang xử lý cùng `401` đọc dấu này (`loginPathAfter401`).
        markMemberSessionEnded();
        clientRef.current?.clear();
        clearGroupGrants();
        if (window.location.pathname === LOGIN_PATH) return;
        routerRef.current.replace(sessionEndedLoginPath(currentLocation()));
      },
    );
    clientRef.current = client;
    return client;
  });

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      {/* Xác nhận lại trước thao tác nhạy cảm (Story 2.13): mở khi `withReauth` gặp `REAUTH_REQUIRED`. */}
      <ReauthDialog />
    </QueryClientProvider>
  );
}
