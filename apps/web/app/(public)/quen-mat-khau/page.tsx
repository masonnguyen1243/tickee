import type { Metadata } from 'next';

import { safeReturnTo } from '@/lib/auth/return-to';

import { ResetForm } from './reset-form';

export const metadata: Metadata = { title: 'Quên mật khẩu · Tickee', robots: { index: false, follow: false } };

type ForgotPasswordPageProps = { searchParams: Promise<{ returnTo?: string | string[] }> };

/** Quên mật khẩu, hai bước: nhập email để nhận mã, rồi nhập mã và mật khẩu mới. */
export default async function ForgotPasswordPage({ searchParams }: ForgotPasswordPageProps) {
  const { returnTo: rawReturnTo } = await searchParams;
  return (
    <div className="flex flex-col gap-section pt-2">
      <div className="flex flex-col gap-2">
        <h1 className="text-headline">Quên mật khẩu</h1>
        <p className="text-body text-muted-foreground">
          Nhập email của tài khoản để nhận mã đặt lại mật khẩu.
        </p>
      </div>
      <ResetForm returnTo={safeReturnTo(rawReturnTo)} />
    </div>
  );
}
