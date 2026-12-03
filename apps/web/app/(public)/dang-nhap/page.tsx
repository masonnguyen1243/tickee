import type { Metadata } from 'next';

import { safeReturnTo } from '@/lib/auth/return-to';

import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Đăng nhập · Tickee', robots: { index: false, follow: false } };

type LoginPageProps = { searchParams: Promise<{ returnTo?: string | string[]; reset?: string | string[] }> };

/** Đăng nhập bằng số điện thoại hoặc email và mật khẩu. `?reset=1`: vừa đặt lại mật khẩu xong. */
export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { returnTo: rawReturnTo, reset } = await searchParams;
  const returnTo = safeReturnTo(rawReturnTo);
  return (
    <div className="flex flex-col gap-section pt-2">
      <div className="flex flex-col gap-2">
        <h1 className="text-headline">Đăng nhập</h1>
        <p className="text-body text-muted-foreground">Nhập số điện thoại hoặc email và mật khẩu của tài khoản Tickee.</p>
      </div>
      <LoginForm returnTo={returnTo} passwordWasReset={reset === '1'} />
    </div>
  );
}
