import { eventPermissionLabels, formatVnDateTime, type EventPermission } from '@tickee/contracts';
import { escapeHtml, type EmailMessage } from '../../platform/email/index.js';

export interface EventInvitationEmailInput {
  eventName: string;
  organizationName: string;
  permissions: readonly EventPermission[];
  /** `{WEB_ORIGIN}/loi-moi-su-kien#{token}`. Không bao giờ vào log. */
  link: string;
  expiresAt: Date;
}

/**
 * Email mời vào một Sự kiện (tiếng Việt, Story 10.2): tên Sự kiện, tên BTC, danh sách quyền, hạn theo giờ Việt Nam và
 * link. Link chứa token nên chỉ nằm trong nội dung email.
 */
export function buildEventInvitationEmail({
  eventName,
  organizationName,
  permissions,
  link,
  expiresAt,
}: EventInvitationEmailInput): Omit<EmailMessage, 'to'> {
  const expires = `${formatVnDateTime(expiresAt)} (giờ Việt Nam)`;
  const labels = eventPermissionLabels(permissions);
  const event = escapeHtml(eventName);
  const organization = escapeHtml(organizationName);
  const href = escapeHtml(link);
  // Chỉ nêu hạn tuyệt đối: hạn tính từ lúc mời, không từ lúc gửi (job có thể gửi lại sau nhiều giờ).
  const validity = `Link có hiệu lực tới ${expires} và chỉ dùng được một lần.`;
  return {
    subject: `Lời mời vào Sự kiện ${eventName} trên Tickee`,
    text: [
      `${organizationName} mời bạn vào Sự kiện ${eventName} trên Tickee.`,
      '',
      'Quyền của bạn ở Sự kiện này:',
      ...labels.map((label) => `- ${label}`),
      '',
      'Mở link sau để nhận lời mời:',
      link,
      '',
      validity,
      'Bạn cần đăng nhập Tickee bằng đúng địa chỉ email nhận thư này.',
      'Nếu bạn không biết Sự kiện này, hãy bỏ qua email.',
    ].join('\n'),
    html: `<!doctype html>
<html lang="vi">
  <body style="margin:0;padding:24px;background:#F7F3F2;font-family:'Be Vietnam Pro',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1C1917">
    <div style="max-width:480px;margin:0 auto;background:#FFFFFF;border-radius:18px;padding:24px">
      <p style="margin:0 0 8px;font-size:17px;font-weight:700">tickee</p>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.5"><strong>${organization}</strong> mời bạn vào Sự kiện <strong>${event}</strong> trên Tickee.</p>
      <p style="margin:0 0 4px;font-size:15px;line-height:1.5">Quyền của bạn ở Sự kiện này:</p>
      <ul style="margin:0 0 16px;padding-left:20px;font-size:15px;line-height:1.5">
${labels.map((label) => `        <li>${escapeHtml(label)}</li>`).join('\n')}
      </ul>
      <p style="margin:0 0 16px"><a href="${href}" style="display:inline-block;padding:12px 20px;border-radius:12px;background:#1C1917;color:#FFFFFF;font-size:15px;font-weight:700;text-decoration:none">Nhận lời mời</a></p>
      <p style="margin:0 0 16px;font-size:13px;line-height:1.45;color:#5C5552;word-break:break-all">Hoặc mở link: ${href}</p>
      <p style="margin:0 0 8px;font-size:15px;line-height:1.5">${escapeHtml(validity)} Bạn cần đăng nhập Tickee bằng đúng địa chỉ email nhận thư này.</p>
      <p style="margin:0;font-size:13px;line-height:1.45;color:#5C5552">Nếu bạn không biết Sự kiện này, hãy bỏ qua email.</p>
    </div>
  </body>
</html>`,
  };
}
