import type { Logger } from '@nestjs/common';
import type { Response } from 'express';
import { dbErrorSummary, isDatabaseError } from '../../platform/logging/index.js';

/*
 * Gửi một file CSV đã mở (Story 6.3; Story 7.2 dùng lại cho danh sách hoàn tiền): header tải về, rồi từng phần theo
 * backpressure. Bên gọi đã kiểm quyền, Sự kiện và ghi audit trước byte đầu tiên.
 */

/** Một lần xuất CSV đã kiểm và đã ghi audit: tên file và các phần của file theo thứ tự. */
export interface CsvExport {
  filename: string;
  /**
   * Phần đầu (BOM + hàng tiêu đề), rồi mỗi lô một phần. Chỉ đọc DB khi được kéo phần kế tiếp: thôi lặp (`return`) là thôi
   * đọc DB.
   */
  chunks: AsyncGenerator<string, void, undefined>;
}

/**
 * Ghi `chunk` vào response theo backpressure: `write` trả `false` thì chờ `drain`. Trả `false` khi kết nối đã đóng (client
 * ngắt) trước hoặc trong lúc chờ: người gọi thôi đọc tiếp.
 */
function writeChunk(res: Response, chunk: string): Promise<boolean> {
  if (res.destroyed || res.writableEnded) return Promise.resolve(false);
  if (res.write(chunk)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const settle = (open: boolean) => {
      res.off('drain', onDrain);
      res.off('close', onClose);
      resolve(open);
    };
    const onDrain = () => settle(!res.destroyed);
    const onClose = () => settle(false);
    res.on('drain', onDrain);
    res.on('close', onClose);
  });
}

/** Nơi ghi log khi file dừng giữa chừng: logger của controller, id (không dữ liệu cá nhân) và câu log. */
export interface CsvSendContext {
  logger: Logger;
  ids: Record<string, string>;
  failureMessage: string;
}

/**
 * Gửi file CSV: header (`text/csv; charset=utf-8`, `attachment; filename="…"`, `no-store`), rồi từng phần theo
 * backpressure. Client ngắt → thôi kéo phần kế tiếp (thôi đọc DB), không lỗi, không log lỗi. Lỗi giữa chừng → log (chỉ
 * loại lỗi và id, không dữ liệu cá nhân) rồi `destroy` kết nối: client nhận file cụt thành lỗi, không có dòng lỗi trong
 * file. Lỗi trước byte đầu tiên → ném lại cho `ErrorFilter` (JSON).
 */
export async function sendCsv(res: Response, csv: CsvExport, context: CsvSendContext): Promise<void> {
  if (res.destroyed) {
    await csv.chunks.return();
    return;
  }
  res.status(200);
  res.setHeader('content-type', 'text/csv; charset=utf-8');
  res.setHeader('content-disposition', `attachment; filename="${csv.filename}"`);
  res.setHeader('cache-control', 'no-store');
  try {
    for await (const chunk of csv.chunks) {
      // `return` trong `for await` gọi `chunks.return()`: không đọc lô nào nữa.
      if (!(await writeChunk(res, chunk))) return;
    }
    res.end();
  } catch (err) {
    if (!res.headersSent) {
      // `ErrorFilter` trả JSON: gỡ mọi header CSV (Express giữ `content-type` đã đặt khi `res.json`).
      for (const header of ['content-type', 'content-disposition', 'cache-control']) res.removeHeader(header);
      throw err;
    }
    context.logger.error(
      { err: isDatabaseError(err) ? dbErrorSummary(err) : err, ...context.ids },
      context.failureMessage,
    );
    res.destroy();
  }
}
