import type { AddressInfo } from 'node:net';
import { SMTPServer, type SMTPServerSession } from 'smtp-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SmtpEmailTransport } from '../../src/platform/email/index.js';

interface Received {
  mailFrom: string | false;
  rcptTo: string[];
  raw: string;
}

/** SMTP thật trong tiến trình (cổng 0): kiểm transport nodemailer gửi đúng envelope và nội dung. */
describe('SmtpEmailTransport', () => {
  const received: Received[] = [];
  let server: SMTPServer;
  let port: number;

  beforeAll(async () => {
    server = new SMTPServer({
      authOptional: true,
      disabledCommands: ['STARTTLS'],
      logger: false,
      onData(stream, session: SMTPServerSession, callback) {
        const chunks: Buffer[] = [];
        stream.on('data', (c: Buffer) => chunks.push(c));
        stream.on('end', () => {
          received.push({
            mailFrom: session.envelope.mailFrom && session.envelope.mailFrom.address,
            rcptTo: session.envelope.rcptTo.map((r) => r.address),
            raw: Buffer.concat(chunks).toString('utf8'),
          });
          callback();
        });
      },
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('gửi một email: envelope from/to, subject, text và html tới máy chủ SMTP', async () => {
    const transport = new SmtpEmailTransport({ url: `smtp://127.0.0.1:${port}`, from: 'Tickee <no-reply@tickee.test>' });
    try {
      // Nội dung ASCII, dòng ngắn: nodemailer giữ nguyên (7bit) nên đọc được trong thư thô mà không cần giải MIME.
      await transport.send({
        to: 'nguoi-nhan@vidu.vn',
        subject: 'Ma dang nhap Tickee',
        text: 'Ma cua ban: 123456',
        html: '<p>Ma cua ban: <b>123456</b></p>',
      });
    } finally {
      transport.close();
    }

    expect(received).toHaveLength(1);
    const [mail] = received;
    expect(mail!.mailFrom).toBe('no-reply@tickee.test');
    expect(mail!.rcptTo).toEqual(['nguoi-nhan@vidu.vn']);
    expect(mail!.raw).toMatch(/^From: Tickee <no-reply@tickee\.test>\r?$/m);
    expect(mail!.raw).toMatch(/^To: nguoi-nhan@vidu\.vn\r?$/m);
    expect(mail!.raw).toMatch(/^Subject: Ma dang nhap Tickee\r?$/m);
    expect(mail!.raw).toMatch(/Content-Type: text\/plain[\s\S]*Ma cua ban: 123456/);
    expect(mail!.raw).toMatch(/Content-Type: text\/html[\s\S]*<p>Ma cua ban: <b>123456<\/b><\/p>/);
  });

  it('inlineImages: mỗi ảnh là một phần MIME inline có Content-ID, HTML tham chiếu bằng cid; không có ảnh thì không có phần đính kèm', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const transport = new SmtpEmailTransport({ url: `smtp://127.0.0.1:${port}`, from: 'Tickee <no-reply@tickee.test>' });
    const before = received.length;
    try {
      await transport.send({
        to: 'nguoi-nhan@vidu.vn',
        subject: 'Ve cua ban',
        text: 'Ve 1/1',
        html: '<p>Ve 1/1</p><img src="cid:ve-1@tickee">',
        inlineImages: [{ cid: 've-1@tickee', filename: 've-1.png', contentType: 'image/png', content: png }],
      });
      await transport.send({ to: 'nguoi-nhan@vidu.vn', subject: 'Khong anh', text: 'a', html: '<p>a</p>', inlineImages: [] });
    } finally {
      transport.close();
    }

    expect(received).toHaveLength(before + 2);
    const withImage = received[before]!.raw;
    expect(withImage).toMatch(/^Content-Type: multipart\/related;/m);
    expect(withImage).toMatch(/^Content-Type: image\/png; name=ve-1\.png\r?$/m);
    expect(withImage).toMatch(/^Content-ID: <ve-1@tickee>\r?$/m);
    expect(withImage).toMatch(/^Content-Disposition: inline; filename=ve-1\.png\r?$/m);
    expect(withImage).toContain('src="cid:ve-1@tickee"');
    // Nội dung ảnh đi nguyên vẹn (base64).
    expect(withImage.replace(/\r?\n/g, '')).toContain(png.toString('base64'));
    const plain = received[before + 1]!.raw;
    expect(plain).not.toMatch(/Content-ID|image\/png|multipart\/related/);
  });
});
