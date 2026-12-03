import type { Metadata } from 'next';

import { RegisterForm } from './register-form';

export const metadata: Metadata = { title: 'Đăng ký · Tickee', robots: { index: false, follow: false } };

/** Đăng ký: tạo tài khoản và ban tổ chức (BTC) trong một bước. */
export default function RegisterPage() {
  return (
    <div className="flex flex-col gap-section pt-2">
      <div className="flex flex-col gap-2">
        <h1 className="text-headline">Đăng ký</h1>
        <p className="text-body text-muted-foreground">
          Tạo tài khoản và ban tổ chức (BTC) của bạn. Số điện thoại là số bạn dùng để đăng nhập.
        </p>
      </div>
      <RegisterForm />
    </div>
  );
}
