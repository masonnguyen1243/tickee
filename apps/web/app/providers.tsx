'use client';

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorCode } from '@tickee/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { ReauthDialog } from '@/components/tickee/reauth-dialog';
import { hasErrorCode } from '@/lib/auth/api';
import { CONSENT_PATH, withReturnTo } from '@/lib/auth/return-to';
import { shouldRetryQuery } from '@/lib/api/retry';

function makeQueryClient(onConsentRequired: () => void): QueryClient {
  const handle = (error: unknown) => {
    if (hasErrorCode(error, ErrorCode.CONSENT_REQUIRED)) onConsentRequired();
  };
  return new QueryClient({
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

  const [queryClient] = useState(() =>
    makeQueryClient(() => {
      if (window.location.pathname === CONSENT_PATH) return;
      // `replace`: Back từ màn đồng ý không quay lại trang vừa báo CONSENT_REQUIRED (tránh vòng lặp).
      routerRef.current.replace(withReturnTo(CONSENT_PATH, currentLocation()));
    }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      {/* Xác nhận lại trước thao tác nhạy cảm (Story 2.13): mở khi `withReauth` gặp `REAUTH_REQUIRED`. */}
      <ReauthDialog />
    </QueryClientProvider>
  );
}
