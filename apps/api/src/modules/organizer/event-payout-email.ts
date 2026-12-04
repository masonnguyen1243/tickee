import { escapeHtml, type EmailMessage } from '../../platform/email/index.js';
import type { PayoutAccountLabel } from './payout-default-email.js';

export interface EventPayoutChangedEmailInput {
  eventName: string;
  /** `null`: trước thay đổi Sự kiện dùng tài khoản mặc định của BTC. */
  previous: PayoutAccountLabel | null;
  /** `null`: sau thay đổi Sự kiện dùng tài khoản mặc định của BTC. */
  next: PayoutAccountLabel | null;
}

const DEFAULT_ACCOUNT = 'tài khoản mặc định của BTC';
const WARNING =
  'Đơn mới của Sự kiện này nhận tiền vào tài khoản mới. Nếu bạn không thực hiện thay đổi này, hãy kiểm tra ngay trang Tài khoản nhận tiền.';

/** Cụm hiển thị một tài khoản, vd. `MB Bank •••• 4321`; `null` là tài khoản mặc định của BTC. */
const labelOf = (account: PayoutAccountLabel | null): string =>
  account ? `${account.bankName} •••• ${account.accountLast4}` : DEFAULT_ACCOUNT;

/**
 * Email cảnh báo tài khoản nhận tiền của một Sự kiện vừa đổi, gửi Owner và mọi Admin của BTC: ba dòng "Trước", "Sau" và
 * lời nhắc kiểm tra. Không có số tài khoản đầy đủ. Tên Sự kiện (người dùng nhập) được escape trong HTML.
 */
export function buildEventPayoutChangedEmail(input: EventPayoutChangedEmailInput): Omit<EmailMessage, 'to'> {
  const previous = `Trước: ${labelOf(input.previous)}`;
  const next = `Sau: ${labelOf(input.next)}`;
  const p = (html: string) => `      <p style="margin:0 0 16px;font-size:15px;line-height:1.5">${html}</p>`;
  return {
    subject: `Tài khoản nhận tiền của Sự kiện ${input.eventName} đã đổi`,
    text: [previous, next, WARNING].join('\n'),
    html: `<!doctype html>
<html lang="vi">
  <body style="margin:0;padding:24px;background:#F7F3F2;font-family:'Be Vietnam Pro',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1C1917">
    <div style="max-width:480px;margin:0 auto;background:#FFFFFF;border-radius:18px;padding:24px">
      <p style="margin:0 0 8px;font-size:17px;font-weight:700">tickee</p>
${p(`Tài khoản nhận tiền của Sự kiện <strong>${escapeHtml(input.eventName)}</strong> đã đổi.`)}
${p(`${escapeHtml(previous)}<br>${escapeHtml(next)}`)}
      <p style="margin:0;font-size:13px;line-height:1.45;color:#5C5552">${escapeHtml(WARNING)}</p>
    </div>
  </body>
</html>`,
  };
}
