'use client';

import { useEffect, useId, useRef } from 'react';

import { CopyButton } from '@/components/tickee/copy-button';
import { Button } from '@/components/ui/button';
import { DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { credentialsText } from '@/lib/organizer/member-accounts';

export const PASSWORD_ONCE_REMINDER = 'Mật khẩu chỉ hiện một lần. Gửi riêng cho từng người, không gửi vào nhóm chung.';
export const UNCOPIED_CLOSE_WARNING = 'Bạn chưa sao chép mật khẩu. Đóng rồi sẽ không xem lại được.';

type CredentialResultProps = {
  title: string;
  username: string;
  /** Mật khẩu lấy từ form trên máy Owner (không bao giờ từ response). */
  password: string;
  /** Câu thêm (vd. "Người này đã bị đăng xuất ở mọi thiết bị."). */
  note?: string;
  /** Đã bấm một nút sao chép. */
  onCopied: () => void;
  /** Hiện cảnh báo đóng khi chưa sao chép (sau lần Esc/bấm ra ngoài đầu tiên). */
  warnUncopied: boolean;
  onDone: () => void;
};

/**
 * Bước kết quả của tạo tài khoản và đặt lại mật khẩu (Story 11.2): tiêu đề nhận focus; tên đăng nhập và mật khẩu (mono);
 * ba nút sao chép (tên, mật khẩu, cả hai kèm URL đăng nhập); nhắc mật khẩu chỉ hiện một lần; "Xong".
 */
export function CredentialResult({ title, username, password, note, onCopied, warnUncopied, onDone }: CredentialResultProps) {
  const ids = useId();
  const usernameId = `${ids}-username`;
  const passwordId = `${ids}-password`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => titleRef.current?.focus(), []);
  const origin = typeof window === 'undefined' ? '' : window.location.origin;

  return (
    <div data-slot="credential-result" className="flex min-w-0 flex-col gap-4">
      <DialogHeader>
        <DialogTitle ref={titleRef} tabIndex={-1} className="break-all outline-none">
          {title}
        </DialogTitle>
      </DialogHeader>
      <dl className="flex min-w-0 flex-col gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <dt className="text-body-sm text-muted-foreground">Tên đăng nhập</dt>
          <dd id={usernameId} data-slot="result-username" className="font-mono text-code break-all">
            {username}
          </dd>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <dt className="text-body-sm text-muted-foreground">Mật khẩu</dt>
          <dd id={passwordId} data-slot="result-password" className="font-mono text-code break-all">
            {password}
          </dd>
        </div>
      </dl>
      <div className="flex min-w-0 flex-col gap-2">
        <CopyButton text={username} label="Sao chép tên đăng nhập" selectTargetId={usernameId} onCopied={onCopied} />
        <CopyButton text={password} label="Sao chép mật khẩu" selectTargetId={passwordId} onCopied={onCopied} />
        {/* Clipboard bị chặn: nút tự hiện khối tên đăng nhập, mật khẩu, URL đăng nhập (mỗi thứ một dòng) và chọn sẵn. */}
        <CopyButton
          text={credentialsText(username, password, origin)}
          label="Sao chép cả tên đăng nhập và mật khẩu"
          onCopied={onCopied}
        />
      </div>
      {note ? <p className="text-body">{note}</p> : null}
      <p className="text-body text-muted-foreground">{PASSWORD_ONCE_REMINDER}</p>
      {warnUncopied ? (
        <p role="alert" data-slot="uncopied-warning" className="text-body text-warning-text">
          {UNCOPIED_CLOSE_WARNING}
        </p>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="primary" className="w-full" onClick={onDone}>
          Xong
        </Button>
      </DialogFooter>
    </div>
  );
}
