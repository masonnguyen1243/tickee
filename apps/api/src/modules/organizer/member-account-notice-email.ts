import { formatVnDateTime } from '@tickee/contracts';
import { escapeHtml, type EmailMessage } from '../../platform/email/index.js';

/** Một thao tác nhóm Tài khoản Thành viên trong email tóm tắt. */
export interface MemberAccountNoticeEntry {
  /** Tên đăng nhập của tài khoản (không bao giờ có mật khẩu). */
  username: string;
  action: 'created' | 'password_reset' | 'enabled' | 'event_assigned' | 'event_permissions_changed';
  at: Date;
  /** Tên người làm; `null` khi không còn tài khoản hay tên rỗng. */
  actorName: string | null;
}

const ACTION_LABEL: Record<MemberAccountNoticeEntry['action'], string> = {
  created: 'Tạo tài khoản',
  password_reset: 'Đặt lại mật khẩu',
  enabled: 'Mở khóa',
  event_assigned: 'Gán vào Sự kiện (quyền ngoài Soát vé)',
  event_permissions_changed: 'Sửa quyền ở Sự kiện (quyền ngoài Soát vé)',
};

const WARNING =
  'Nếu bạn không thực hiện các thao tác này, hãy khóa tài khoản liên quan ở trang Thành viên và đổi mật khẩu của bạn.';

/**
 * Email tóm tắt thao tác nhóm Tài khoản Thành viên (tạo, đặt lại mật khẩu, mở khóa; gán hay sửa quyền ngoài bộ Soát vé) của một BTC, gửi Owner (Story 11.2,
 * AD-12): mỗi dòng một thao tác (tên đăng nhập, thao tác, giờ Việt Nam, người làm). Không bao giờ có mật khẩu. Tên BTC,
 * tên đăng nhập và tên người làm được escape trong HTML.
 */
export function buildMemberAccountNoticeEmail(input: {
  organizationName: string;
  entries: readonly MemberAccountNoticeEntry[];
}): Omit<EmailMessage, 'to'> {
  const lines = input.entries.map(
    (entry) =>
      `${ACTION_LABEL[entry.action]}: ${entry.username} · ${formatVnDateTime(entry.at)} · ${entry.actorName ?? 'Không rõ'}`,
  );
  const intro = `Tài khoản Thành viên của ${input.organizationName} vừa có ${input.entries.length} thay đổi:`;
  const p = (html: string) => `      <p style="margin:0 0 16px;font-size:15px;line-height:1.5">${html}</p>`;
  return {
    subject: `Tài khoản Thành viên của ${input.organizationName} vừa thay đổi`,
    text: [intro, ...lines, WARNING].join('\n'),
    html: `<!doctype html>
<html lang="vi">
  <body style="margin:0;padding:24px;background:#F7F3F2;font-family:'Be Vietnam Pro',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1C1917">
    <div style="max-width:480px;margin:0 auto;background:#FFFFFF;border-radius:18px;padding:24px">
      <p style="margin:0 0 8px;font-size:17px;font-weight:700">tickee</p>
${p(escapeHtml(intro))}
${p(lines.map(escapeHtml).join('<br>'))}
      <p style="margin:0;font-size:13px;line-height:1.45;color:#5C5552">${escapeHtml(WARNING)}</p>
    </div>
  </body>
</html>`,
  };
}
