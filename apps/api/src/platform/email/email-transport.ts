/**
 * Ảnh nhúng trong thân HTML của email: HTML tham chiếu bằng `<img src="cid:<cid>">`. `cid` chỉ gồm chữ, số, `.`, `-`,
 * `_`, `@` (người dựng email tự bảo đảm duy nhất trong một email).
 */
export interface EmailInlineImage {
  cid: string;
  filename: string;
  contentType: 'image/png';
  content: Buffer;
}

/** Một email đã dựng sẵn nội dung. */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Ảnh nhúng (vd. Mã QR vé trong email Vé); không có thì bỏ. */
  inlineImages?: readonly EmailInlineImage[];
}

/**
 * Cổng gửi email dùng chung (AD-19): SMTP mặc định, Mailpit ở local, transport giả trong test.
 * Không gắn với dịch vụ độc quyền của cloud nào. Không gọi bên trong transaction DB.
 */
export interface EmailTransport {
  send(message: EmailMessage): Promise<void>;
}

/** Token DI của `EmailTransport`; test thay bằng `overrideProvider(EMAIL_TRANSPORT)`. */
export const EMAIL_TRANSPORT = Symbol('EMAIL_TRANSPORT');
