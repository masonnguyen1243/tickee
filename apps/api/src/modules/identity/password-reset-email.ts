import type { EmailMessage } from '../../platform/email/index.js';

/**
 * Email bảo mật của tài khoản: tiêu đề + các đoạn, rồi lời dặn khi không phải người dùng làm. Các đoạn chèn thẳng vào
 * HTML: người gọi chỉ truyền chữ cố định hoặc đã an toàn (không có dữ liệu người dùng).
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
 * Email "Mã đặt lại mật khẩu". Mã (chỉ gồm chữ số) chỉ nằm trong nội dung email, không bao giờ vào log; là dãy số đầu
 * tiên trong phần chữ.
 */
export function buildPasswordResetEmail(code: string, expiresInSeconds: number): Omit<EmailMessage, 'to'> {
  if (!/^\d+$/.test(code)) throw new Error('Mã đặt lại mật khẩu phải toàn chữ số');
  const minutes = Math.ceil(expiresInSeconds / 60);
  return securityEmail(
    'Mã đặt lại mật khẩu Tickee của bạn',
    [
      `Mã đặt lại mật khẩu của bạn là: ${code}`,
      `Nhập mã này trên trang Quên mật khẩu để đặt mật khẩu mới. Mã có hiệu lực trong ${minutes} phút và chỉ dùng được một lần.`,
      'Không chia sẻ mã này cho bất kỳ ai, kể cả người tự xưng là nhân viên Tickee.',
    ],
    'Nếu không phải bạn yêu cầu, hãy bỏ qua email này: mật khẩu của bạn không thay đổi.',
  );
}
