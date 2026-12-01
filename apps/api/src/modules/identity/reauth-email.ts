import type { EmailMessage } from '../../platform/email/index.js';

/**
 * Email bảo mật của tài khoản (mã xác nhận lại): tiêu đề + các đoạn, rồi lời dặn khi không phải người dùng làm. Các
 * đoạn chèn thẳng vào HTML: người gọi chỉ truyền chữ cố định hoặc đã an toàn (không có dữ liệu người dùng).
 */
function securityEmail(subject: string, paragraphs: readonly string[], warning: string): Omit<EmailMessage, 'to'> {
  return {
    subject,
    text: [...paragraphs.flatMap((p) => [p, '']), warning].join('\n'),
    html: `<!doctype html>
<html lang="vi">
  <body style="margin:0;padding:24px;background:#F7F3F2;font-family:'Be Vietnam Pro',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1C1917">
    <div style="max-width:480px;margin:0 auto;background:#FFFFFF;border-radius:18px;padding:24px">
      <p style="margin:0 0 8px;font-size:17px;font-weight:700">tickee</p>
${paragraphs.map((p) => `      <p style="margin:0 0 16px;font-size:15px;line-height:1.5">${p}</p>`).join('\n')}
      <p style="margin:0;font-size:13px;line-height:1.45;color:#5C5552">${warning}</p>
    </div>
  </body>
</html>`,
  };
}

/**
 * Email "Mã xác nhận" để xác nhận lại trước thao tác nhạy cảm (Story 2.13). Mã (chỉ gồm chữ số) chỉ nằm trong nội dung
 * email, không bao giờ vào log; là dãy số đầu tiên trong phần chữ.
 */
export function buildReauthCodeEmail(code: string, expiresInSeconds: number): Omit<EmailMessage, 'to'> {
  if (!/^\d+$/.test(code)) throw new Error('Mã xác nhận phải toàn chữ số');
  const minutes = Math.ceil(expiresInSeconds / 60);
  return securityEmail(
    'Mã xác nhận Tickee của bạn',
    [
      `Mã xác nhận của bạn là: ${code}`,
      `Bạn vừa yêu cầu xác nhận lại để làm một thao tác quan trọng (như đổi tài khoản nhận tiền của BTC). Mã có hiệu lực trong ${minutes} phút và chỉ dùng được một lần.`,
      'Không chia sẻ mã này cho bất kỳ ai, kể cả người tự xưng là nhân viên Tickee.',
    ],
    'Nếu không phải bạn yêu cầu, có thể ai đó đang dùng tài khoản của bạn: hãy đăng xuất khỏi mọi thiết bị và liên hệ hỗ trợ Tickee ngay.',
  );
}
