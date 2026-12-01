import 'reflect-metadata';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JobQueue, SharedTicketView } from '@tickee/contracts';
import { Logger as PinoNestLogger } from 'nestjs-pino';
import pg from 'pg';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  TICKET_QR_KEY_MISSING_ALERT,
  TicketQrKeyCheck,
  TicketQrKeys,
  verifyTicketQr,
} from '../../src/modules/ticketing/index.js';
import { ticketQrPng } from '../../src/modules/ordering/buyer-email-jobs.js';
import { EMAIL_TRANSPORT } from '../../src/platform/email/index.js';
import { BOSS } from '../../src/platform/jobs/index.js';
import { REDACTED } from '../../src/platform/logging/index.js';
import { WorkerModule } from '../../src/worker.module.js';
import {
  migrationDatabaseUrl,
  TEST_TICKET_QR_KEY_V2,
  TEST_TICKET_QR_KEYS,
  TEST_WEB_ORIGIN,
  workerConfig,
} from '../helpers.js';
import { createHarness, FakeEmailTransport, signUp, type Harness } from '../identity/harness.js';
import {
  eventOnSale,
  orderBody,
  paidReadyOrg,
  parseOrder,
  postOrder,
  rejectingTingee,
  resetOrderRateLimit,
  type Org,
} from '../ordering/order-fixtures.js';

/*
 * E3-5 (retro Epic 3 D1), AD-16 + AD-29: Vé ký bằng khóa QR khác khóa của instance. Ba app api cùng DB, khác
 * `TICKET_QR_KEYS`:
 * - `hOld`: chỉ v1 (khóa test mặc định), phát Vé v1; cũng là instance "chưa có khóa mới" khi đang deploy dần;
 * - `hBoth`: v1 + v2 (đang xoay khóa): Vé mới ký v2, Vé v1 vẫn đọc đúng;
 * - `hNew`: chỉ v2 (khóa cũ đã gỡ).
 * Link chia sẻ của Vé có khóa không có trên instance → 404 chung + log `alert` + kênh cảnh báo vận hành (Story 4.6-b:
 * `hNew2` là api thứ hai chỉ có v2, cùng thiếu khóa v1 với `hNew`). Một worker v1 + v2 chạy suốt file, để
 * mọi job email Vé (kể cả Vé v2) xong trong file này, không để lại cho file sau (worker chỉ có v1).
 * Trang Đơn, Chi tiết Vé và email khi thiếu khóa vẫn là lỗi cấu hình (runbook Story 4.7), ngoài phạm vi.
 *
 * Kiểm khóa lúc khởi động (Story 4.7-g) tắt ở bốn app api: `hNew`/`hNew2` (chỉ v2) luôn thấy Vé v1 còn dùng, và lần raise
 * `1:2` lúc khởi động nằm trong bộ nhớ chống lặp của instance, chặn đúng email (và lỗi DB) của đường link chia sẻ mà file
 * này kiểm. Kiểm lúc khởi động có test riêng (`qr-key-check.test.ts`).
 */

const KEYS_BOTH = `${TEST_TICKET_QR_KEYS},${TEST_TICKET_QR_KEY_V2}`;
const qrKeysBoth = TicketQrKeys.parse(KEYS_BOTH);
const NOT_FOUND = {
  error: { code: 'SHARED_TICKET_NOT_FOUND', message: 'Link không đúng hoặc không còn hiệu lực.', details: null },
};

let hOld: Harness;
let hBoth: Harness;
let hNew: Harness;
let hNew2: Harness;
let org: Org;
let worker: INestApplicationContext;
let workerEmail: FakeEmailTransport;

/** App api của file này: Tingee luôn từ chối `create-link`, không kiểm khóa QR lúc khởi động (xem đầu file). */
const OVERRIDES = [rejectingTingee, { provide: TicketQrKeyCheck, useValue: {} }];

beforeAll(async () => {
  hOld = await createHarness({}, { overrides: OVERRIDES });
  hBoth = await createHarness({ TICKET_QR_KEYS: KEYS_BOTH }, { overrides: OVERRIDES });
  hNew = await createHarness({ TICKET_QR_KEYS: TEST_TICKET_QR_KEY_V2 }, { overrides: OVERRIDES });
  hNew2 = await createHarness({ TICKET_QR_KEYS: TEST_TICKET_QR_KEY_V2 }, { overrides: OVERRIDES });
  org = await paidReadyOrg(hOld, { name: 'CLB Bóng bàn Quận 5' });
  workerEmail = new FakeEmailTransport();
  const moduleRef = await Test.createTestingModule({
    imports: [WorkerModule.forRoot(workerConfig({ TICKET_QR_KEYS: KEYS_BOTH }))],
  })
    .overrideProvider(EMAIL_TRANSPORT)
    .useValue(workerEmail)
    .compile();
  moduleRef.useLogger(moduleRef.get(PinoNestLogger));
  worker = await moduleRef.init();
});
beforeEach(async () => {
  await resetOrderRateLimit(hOld);
});
afterAll(async () => {
  // Vé ký khác v1 (Vé v2 của file này, kể cả của lần chạy trước) không được còn dùng sau file này: app và worker của file
  // khác chỉ có v1, nên kiểm khóa lúc khởi động (Story 4.7-g) sẽ báo thiếu khóa. Cho Sự kiện của các Vé đó kết thúc.
  await hOld?.db.pool.query(
    `UPDATE events SET effective_end_at = now() - interval '1 second'
      WHERE effective_end_at >= now()
        AND id IN (SELECT event_id FROM tickets WHERE status = 'valid' AND qr_key_version <> 1)`,
  );
  await worker?.close();
  await hNew2?.close();
  await hNew?.close();
  await hBoth?.close();
  await hOld?.close();
});

/**
 * Người mua mới nhận `quantity` Vé 0đ ở Sự kiện mới, gửi Đơn qua app `h` (Vé ký bằng khóa hiện hành của `h`). Chờ worker
 * gửi xong email Vé của Đơn, trả cả email đó.
 */
async function freeTickets(h: Harness, quantity = 1) {
  const buyer = await signUp(h);
  const sale = await eventOnSale(org, [{ name: 'Vé tham dự', price: 0, capacity: 10 }]);
  const res = await postOrder(h, buyer, sale.event.slug, orderBody([{ ticketTypeId: sale.tiers[0]!.id, quantity }]));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const order = parseOrder(res.body);
  expect(order.tickets).toHaveLength(quantity);
  const sentTo = () => workerEmail.sent.filter((m) => m.to === buyer.email);
  await expect.poll(() => sentTo().length, { timeout: 15_000, interval: 100 }).toBe(1);
  return { buyer, order, eventId: sale.event.id, email: sentTo()[0]! };
}

async function keyVersionOf(ticketId: string): Promise<number> {
  const { rows } = await hOld.db.pool.query<{ qr_key_version: number }>(
    'SELECT qr_key_version FROM tickets WHERE id = $1',
    [ticketId],
  );
  return rows[0]!.qr_key_version;
}

/** nestjs-pino giữ một logger gốc cho cả process, nên gom log của mọi app. */
const allLogs = () => [hOld, hBoth, hNew, hNew2].flatMap((h) => h.logs.lines);
const alertLines = (ticketId: string) =>
  allLogs().filter((l) => l.alert === TICKET_QR_KEY_MISSING_ALERT && l.ticketId === ticketId);
/** Dòng log request (pino-http) của các lần mở link chia sẻ trả 404; đường dẫn đã che token. */
const sharedNotFoundRequests = () =>
  allLogs().filter(
    (l) =>
      (l.req as { url?: string } | undefined)?.url === `/v1/shared-tickets/${REDACTED}` &&
      (l.res as { statusCode?: number } | undefined)?.statusCode === 404,
  ).length;

describe('khóa của Vé có trên instance', () => {
  it('Vé ký v1: Trang Đơn và link chia sẻ trên app có v1 + v2 trả đúng QR v1 và cùng token', async () => {
    const { buyer, order } = await freeTickets(hOld, 2);
    // Trang Đơn chỉ trả Vé một lần (response tạo Đơn đã dùng): trả lại lượt để đọc trên app có v1 + v2.
    await hOld.db.pool.query('UPDATE orders SET tickets_shown_at = NULL WHERE code = $1', [order.code]);
    const page = parseOrder(
      (await hBoth.http.get(`/v1/me/orders/${order.code}`).set('cookie', buyer.cookie).expect(200)).body,
    );
    expect(page.tickets.map(({ qr, shareToken }) => ({ qr, shareToken }))).toEqual(
      order.tickets.map(({ qr, shareToken }) => ({ qr, shareToken })),
    );
    for (const ticket of order.tickets) {
      expect(await keyVersionOf(ticket.id)).toBe(1);
      expect(verifyTicketQr(qrKeysBoth, ticket.qr)).toEqual({ ticketId: ticket.id, keyVersion: 1 });
      const shared = SharedTicketView.parse((await hBoth.http.get(`/v1/shared-tickets/${ticket.shareToken}`).expect(200)).body);
      expect(shared.qr).toBe(ticket.qr);
    }
  });

  it('Vé ký v1 → email Vé (worker v1 + v2) nhúng đúng ảnh Mã QR v1 của từng Vé; link chia sẻ của Vé mở ra đúng Vé', async () => {
    const { order, email } = await freeTickets(hOld, 2);
    expect(email.inlineImages).toHaveLength(2);
    for (const [i, image] of email.inlineImages!.entries()) {
      expect(image.content.equals(await ticketQrPng(order.tickets[i]!.qr))).toBe(true);
    }
    const tokens = order.tickets.map((t) => t.shareToken);
    for (const [i, token] of tokens.entries()) {
      const shared = SharedTicketView.parse((await hBoth.http.get(`/v1/shared-tickets/${token}`).expect(200)).body);
      expect(shared).toMatchObject({ seq: i + 1, count: 2, qr: order.tickets[i]!.qr });
    }
  });

  it('Vé mới phát trên app có v1 + v2 ký bằng v2 (phiên bản lớn nhất); email và link mở được cả khi chỉ còn v2', async () => {
    const { order, email } = await freeTickets(hBoth, 1);
    const ticket = order.tickets[0]!;
    expect(await keyVersionOf(ticket.id)).toBe(2);
    expect(ticket.qr.startsWith('t2.')).toBe(true);
    expect(verifyTicketQr(qrKeysBoth, ticket.qr)).toEqual({ ticketId: ticket.id, keyVersion: 2 });
    expect(email.inlineImages).toHaveLength(1);
    expect(email.inlineImages![0]!.content.equals(await ticketQrPng(ticket.qr))).toBe(true);
    for (const h of [hBoth, hNew]) {
      const shared = SharedTicketView.parse((await h.http.get(`/v1/shared-tickets/${ticket.shareToken}`).expect(200)).body);
      expect(shared.qr).toBe(ticket.qr);
    }
  });
});

/**
 * Job email cảnh báo vận hành (Story 4.6-b) cho cặp phiên bản khóa `pair` (`qrKeyVersion:currentVersion`) do link của Vé
 * `ticketId` gây ra (job của lần chạy trước không lẫn vào).
 */
const qrAlertJobs = async (pair: string, ticketId: string) =>
  hOld.app.get<PgBoss>(BOSS).findJobs(JobQueue.OPS_ALERT, {
    data: { kind: TICKET_QR_KEY_MISSING_ALERT, subjects: [pair], details: { ticketId } },
  });

describe('khóa của Vé không có trên instance', () => {
  beforeAll(async () => {
    // Dấu chống lặp `cooldown` của lần chạy trước (30 phút) không được chặn email của file này.
    await hOld.db.pool.query("DELETE FROM ops_alert_marks WHERE kind = 'ticket_qr_key_missing'");
  });

  it('DB lỗi khi raise (Story 4.6-b): link vẫn 404 chung, vẫn có marker; raise chỉ log warn, không ghi dấu, không email', async () => {
    const { order } = await freeTickets(hOld, 1);
    const ticket = order.tickets[0]!;
    const migrator = new pg.Client({ connectionString: migrationDatabaseUrl() });
    await migrator.connect();
    try {
      await migrator.query('REVOKE INSERT ON TABLE ops_alert_marks FROM tickee_app');
      const res = await hNew2.http.get(`/v1/shared-tickets/${ticket.shareToken}`);
      expect(res.status).toBe(404);
      expect(res.body).toEqual(NOT_FOUND);
    } finally {
      await migrator.query('GRANT INSERT ON TABLE ops_alert_marks TO tickee_app');
      await migrator.end();
    }
    await expect.poll(() => alertLines(ticket.id).length).toBe(1);
    const warn = allLogs().find(
      (l) => l.kind === TICKET_QR_KEY_MISSING_ALERT && l.msg === 'Không ghi được cảnh báo vận hành; bỏ qua lần báo này',
    );
    expect(warn).toMatchObject({ level: 40, context: 'OpsAlerts', error: { code: '42501' } });
    expect(await qrAlertJobs('1:2', ticket.id)).toEqual([]);
    const { rows } = await hOld.db.pool.query("SELECT 1 FROM ops_alert_marks WHERE kind = 'ticket_qr_key_missing'");
    expect(rows).toEqual([]);
  });

  it('khóa cũ đã gỡ: link của Vé v1 trên app chỉ có v2 → 404 chung; log error có marker, Vé, Sự kiện, hai phiên bản, không có token', async () => {
    const { order, eventId } = await freeTickets(hOld, 1);
    const ticket = order.tickets[0]!;
    const res = await hNew.http.get(`/v1/shared-tickets/${ticket.shareToken}`);
    expect(res.status).toBe(404);
    expect(res.body).toEqual(NOT_FOUND);
    await expect.poll(() => alertLines(ticket.id).length).toBe(1);
    expect(alertLines(ticket.id)[0]).toMatchObject({
      level: 50,
      context: 'TicketsService',
      ticketId: ticket.id,
      eventId,
      qrKeyVersion: 1,
      currentVersion: 2,
      alert: TICKET_QR_KEY_MISSING_ALERT,
    });
    expect(JSON.stringify(allLogs())).not.toContain(ticket.shareToken);

    // Story 4.6-b: marker đi qua kênh cảnh báo vận hành: một email cho cặp phiên bản 1:2.
    const jobs = await qrAlertJobs('1:2', ticket.id);
    expect(jobs.map((job) => job.data)).toEqual([
      {
        kind: TICKET_QR_KEY_MISSING_ALERT,
        count: 1,
        subjects: ['1:2'],
        details: { ticketId: ticket.id, eventId, qrKeyVersion: 1, currentVersion: 2 },
      },
    ]);
    // Hai instance cùng thiếu khóa của cùng cặp phiên bản (api thứ hai, rồi lại api đầu): vẫn 404 và marker, một email.
    for (const h of [hNew2, hNew]) {
      expect((await h.http.get(`/v1/shared-tickets/${ticket.shareToken}`)).status).toBe(404);
    }
    await expect.poll(() => alertLines(ticket.id).length).toBe(3);
    expect(await qrAlertJobs('1:2', ticket.id)).toHaveLength(1);
  });

  it('instance chưa có khóa mới (deploy dần, rollback): link của Vé v2 trên app chỉ có v1 → 404 chung + log alert', async () => {
    const { order } = await freeTickets(hBoth, 1);
    const ticket = order.tickets[0]!;
    const res = await hOld.http.get(`/v1/shared-tickets/${ticket.shareToken}`);
    expect(res.status).toBe(404);
    expect(res.body).toEqual(NOT_FOUND);
    await expect.poll(() => alertLines(ticket.id).length).toBe(1);
    expect(alertLines(ticket.id)[0]).toMatchObject({ qrKeyVersion: 2, currentVersion: 1 });
    expect((await qrAlertJobs('2:1', ticket.id)).map((job) => job.data)).toMatchObject([
      { subjects: ['2:1'], details: { ticketId: ticket.id, qrKeyVersion: 2, currentVersion: 1 } },
    ]);
  });

  it('Vé đã hủy, Sự kiện đã kết thúc → vẫn 404 chung nhưng không log alert (các lý do 404 khác được xét trước)', async () => {
    const cancelled = (await freeTickets(hOld, 1)).order.tickets[0]!;
    await hOld.db.pool.query("UPDATE tickets SET status = 'cancelled' WHERE id = $1", [cancelled.id]);
    const ended = await freeTickets(hOld, 1);
    await hOld.db.pool.query("UPDATE events SET effective_end_at = now() - interval '1 second' WHERE id = $1", [
      ended.eventId,
    ]);
    const endedTicket = ended.order.tickets[0]!;

    const before = sharedNotFoundRequests();
    for (const ticket of [cancelled, endedTicket]) {
      const res = await hNew.http.get(`/v1/shared-tickets/${ticket.shareToken}`);
      expect(res.status).toBe(404);
      expect(res.body).toEqual(NOT_FOUND);
    }
    // Đối chứng dương: log của hai request đã vào capture, nên "không có alert" dưới đây không rỗng nghĩa.
    await expect.poll(() => sharedNotFoundRequests() - before).toBe(2);
    expect(alertLines(cancelled.id)).toEqual([]);
    expect(alertLines(endedTicket.id)).toEqual([]);
  });
});
