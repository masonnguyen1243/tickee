'use client';

import { usePathname, useRouter } from 'next/navigation';

import { loginPathAfter401 } from './session-ended';

/** 401 khi đang thao tác: sang đăng nhập rồi quay lại đúng trang này. */
export function useGoToLogin() {
  const router = useRouter();
  const pathname = usePathname();
  return () => router.replace(loginPathAfter401(pathname));
}
