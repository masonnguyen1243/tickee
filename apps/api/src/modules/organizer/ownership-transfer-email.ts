import { formatVnDateTime } from '@tickee/contracts';
import { escapeHtml, type EmailMessage } from '../../platform/email/index.js';

const shell = (body: string): string => `<!doctype html>
<html lang="vi">
  <body style="margin:0;padding:24px;background:#F7F3F2;font-family:'Be Vietnam Pro',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1C1917">
    <div style="max-width:480px;margin:0 auto;background:#FFFFFF;border-radius:18px;padding:24px">
      <p style="margin:0 0 8px;font-size:17px;font-weight:700">tickee</p>
${body}
    </div>
  </body>
</html>`;

const p = (html: string) => `      <p style="margin:0 0 16px;font-size:15px;line-height:1.5">${html}</p>`;
const small = (html: string) => `      <p style="margin:0;font-size:13px;line-height:1.45;color:#5C5552">${html}</p>`;
const button = (href: string, label: string) =>
  `      <p style="margin:0 0 16px"><a href="${href}" style="display:inline-block;padding:12px 20px;border-radius:12px;background:#1C1917;color:#FFFFFF;font-size:15px;font-weight:700;text-decoration:none">${label}</a></p>`;

export interface OwnershipTransferInvitationEmailInput {
  organizationName: string;
  /** `{WEB_ORIGIN}/nhan-quyen-owner#{token}`. Không bao giờ vào log. */
  link: string;
  expiresAt: Date;
}

/**
 * Email mời nhận quyền Owner của một BTC (tiếng Việt, Story 10.5-a): tên BTC, việc Owner quản lý, hạn theo giờ Việt Nam
 * và link. Link chứa token nên chỉ nằm trong nội dung email. Dữ liệu người dùng nhập được escape trong HTML.
 */
export function buildOwnershipTransferInvitationEmail({
  organizationName,
  link,
  expiresAt,
}: OwnershipTransferInvitationEmailInput): Omit<EmailMessage, 'to'> {
  const organization = escapeHtml(organizationName);
  const href = escapeHtml(link);
  const scope = (org: string) => `Khi nhận, bạn sẽ quản lý tài khoản nhận tiền, Token và mọi Sự kiện của ${org}.`;
  // Chỉ nêu hạn tuyệt đối: hạn tính từ lúc mời, không từ lúc gửi (job có thể gửi lại sau nhiều giờ).
  const validity = `Link có hiệu lực tới ${formatVnDateTime(expiresAt)} (giờ Việt Nam) và chỉ dùng được một lần.`;
  const account = 'Bạn cần đăng nhập Tickee bằng đúng địa chỉ email nhận thư này.';
  const ignore = 'Nếu bạn không biết BTC này, hãy bỏ qua email.';
  return {
    subject: `Lời mời nhận quyền Owner của ${organizationName} trên Tickee`,
    text: [
      `Owner của ${organizationName} mời bạn nhận quyền Owner của BTC này trên Tickee.`,
      '',
      scope(organizationName),
      '',
      'Mở link sau để nhận quyền Owner:',
      link,
      '',
      validity,
      account,
      ignore,
    ].join('\n'),
    html: shell(
      [
        p(`Owner của <strong>${organization}</strong> mời bạn nhận quyền Owner của BTC này trên Tickee.`),
        p(scope(`<strong>${organization}</strong>`)),
        button(href, 'Nhận quyền Owner'),
        `      <p style="margin:0 0 16px;font-size:13px;line-height:1.45;color:#5C5552;word-break:break-all">Hoặc mở link: ${href}</p>`,
        p(`${escapeHtml(validity)} ${escapeHtml(account)}`),
        small(escapeHtml(ignore)),
      ].join('\n'),
    ),
  };
}

export interface OwnershipTransferStartedEmailInput {
  organizationName: string;
  /** Email người nhận quyền, đã che (`maskEmail`). */
  maskedEmail: string;
  expiresAt: Date;
  /** Trang Cài đặt của BTC (nơi hủy lời mời). */
  settingsUrl: string;
}

/**
 * Email gửi chính Owner đang mời ngay khi lời mời chuyển quyền được tạo (Story 10.5-a): tài khoản Owner bị lộ thì Owner
 * thật biết trong lúc còn hủy được. Nêu tên BTC, email người nhận đã che, hạn theo giờ Việt Nam, và cách hủy. Không có
 * token hay email đầy đủ của người nhận.
 */
export function buildOwnershipTransferStartedEmail({
  organizationName,
  maskedEmail,
  expiresAt,
  settingsUrl,
}: OwnershipTransferStartedEmailInput): Omit<EmailMessage, 'to'> {
  const org = escapeHtml(organizationName);
  const href = escapeHtml(settingsUrl);
  const summary = (o: string, email: string) =>
    `Bạn vừa mời ${email} nhận quyền Owner của ${o} trên Tickee. Bạn vẫn là Owner cho tới khi người đó nhận.`;
  const validity = `Lời mời hết hạn lúc ${formatVnDateTime(expiresAt)} (giờ Việt Nam).`;
  const warning = 'Không phải bạn? Hủy lời mời ở Cài đặt BTC và đổi mật khẩu ngay.';
  return {
    subject: `Bạn vừa bắt đầu chuyển quyền Owner của ${organizationName}`,
    text: [summary(organizationName, maskedEmail), '', validity, '', warning, settingsUrl].join('\n'),
    html: shell(
      [
        p(summary(`<strong>${org}</strong>`, `<strong>${escapeHtml(maskedEmail)}</strong>`)),
        p(escapeHtml(validity)),
        p(`<strong>${escapeHtml(warning)}</strong>`),
        button(href, 'Mở Cài đặt BTC'),
      ].join('\n'),
    ),
  };
}

export interface OwnershipTransferredEmailInput {
  organizationName: string;
  /** Tên của Owner cũ; tài khoản chưa có tên thì email đã che hoặc nhãn chung (không bao giờ email hay số điện thoại thô). */
  previousOwner: string;
  /** Tên của Owner mới, cùng luật với `previousOwner`. */
  newOwner: string;
  /** Người nhận email này là Owner cũ hay Owner mới. */
  recipient: 'previous' | 'new';
  /** Trang "Tài khoản nhận tiền" của BTC (nơi sửa số điện thoại liên hệ), chỉ dùng trong email gửi Owner mới. */
  contactPhoneUrl: string;
}

/**
 * Email báo quyền Owner của BTC vừa chuyển (Story 10.5-a). Gửi Owner cũ: "{tên mới} là Owner mới của {BTC}. Bạn không còn
 * quyền gì ở BTC này." Gửi Owner mới: việc mình quản lý từ nay và lời nhắc cập nhật số điện thoại liên hệ của BTC (số đó
 * giữ nguyên khi chuyển quyền). Dữ liệu người dùng nhập (tên BTC, tên người) được escape trong HTML.
 */
export function buildOwnershipTransferredEmail(input: OwnershipTransferredEmailInput): Omit<EmailMessage, 'to'> {
  const org = escapeHtml(input.organizationName);
  if (input.recipient === 'previous') {
    const warning =
      'Nếu bạn không thực hiện thay đổi này, có thể tài khoản của bạn đã bị lộ: hãy đổi mật khẩu và liên hệ hỗ trợ Tickee ngay.';
    const summary = (o: string, next: string) => `${next} là Owner mới của ${o}. Bạn không còn quyền gì ở BTC này.`;
    const effect =
      'Sự kiện, Đơn, tài khoản nhận tiền và Token vẫn thuộc BTC. Kết nối Google Sheets do bạn cấp ở BTC này đã ngừng đồng bộ.';
    return {
      subject: `${input.organizationName} đã có Owner mới`,
      text: [summary(input.organizationName, input.newOwner), '', effect, '', warning].join('\n'),
      html: shell(
        [
          p(summary(`<strong>${org}</strong>`, `<strong>${escapeHtml(input.newOwner)}</strong>`)),
          p(escapeHtml(effect)),
          small(escapeHtml(warning)),
        ].join('\n'),
      ),
    };
  }
  const warning =
    'Nếu bạn không biết về thay đổi này, có thể tài khoản của Owner cũ đã bị lộ: hãy liên hệ hỗ trợ Tickee ngay.';
  const summary = (o: string, previous: string) => `Bạn là Owner mới của ${o}. ${previous} không còn quyền gì ở BTC này.`;
  const effect = (o: string) => `Từ nay bạn quản lý tài khoản nhận tiền, Token và mọi Sự kiện của ${o}.`;
  const phone =
    'Số điện thoại liên hệ của BTC vẫn là số cũ. Hãy cập nhật số của bạn ở trang "Tài khoản nhận tiền" của BTC:';
  const href = escapeHtml(input.contactPhoneUrl);
  return {
    subject: `Bạn là Owner mới của ${input.organizationName}`,
    text: [
      summary(input.organizationName, input.previousOwner),
      '',
      effect(input.organizationName),
      '',
      phone,
      input.contactPhoneUrl,
      '',
      warning,
    ].join('\n'),
    html: shell(
      [
        p(summary(`<strong>${org}</strong>`, `<strong>${escapeHtml(input.previousOwner)}</strong>`)),
        p(effect(`<strong>${org}</strong>`)),
        p(escapeHtml(phone)),
        button(href, 'Cập nhật số điện thoại'),
        small(escapeHtml(warning)),
      ].join('\n'),
    ),
  };
}
