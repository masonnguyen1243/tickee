import type { Metadata } from 'next';

import { SIGN_IN_REASON_DISABLED, SIGN_IN_REASON_SESSION_ENDED, safeReturnTo } from '@/lib/auth/return-to';

import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Đăng nhập · Tickee', robots: { index: false, follow: false } };

type LoginPageProps = {
  searchParams: Promise<{ returnTo?: string | string[]; reset?: string | string[]; 'ly-do'?: string | string[] }>;
};

/**
 * Đăng nhập bằng số điện thoại hoặc email và mật khẩu (ô vẫn nhận tên đăng nhập của Tài khoản Thành viên). `?reset=1`: vừa đặt lại mật khẩu xong.
 * `?ly-do=khoa`: Tài khoản Thành viên vừa bị BTC khóa giữa phiên (Story 11.1). `?ly-do=phien-ket-thuc`: phiên của Tài
 * khoản Thành viên vừa kết thúc (BTC đặt lại mật khẩu hoặc xóa tài khoản, Story 11.2).
 */
export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { returnTo: rawReturnTo, reset, 'ly-do': reason } = await searchParams;
  const returnTo = safeReturnTo(rawReturnTo);
  return (
    <div className="flex flex-col gap-section pt-2">
      <div className="flex flex-col gap-2">
        <h1 className="text-h2">Đăng nhập</h1>
        <p className="text-body text-muted-foreground">Nhập số điện thoại hoặc email và mật khẩu.</p>
      </div>
      <LoginForm returnTo={returnTo} passwordWasReset={reset === '1'} accountDisabled={reason === SIGN_IN_REASON_DISABLED}
        sessionEnded={reason === SIGN_IN_REASON_SESSION_ENDED}
      />
    </div>
  );
}
