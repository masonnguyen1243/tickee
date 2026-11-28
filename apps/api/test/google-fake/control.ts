import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { z } from 'zod';
import type { FakeCell, FakeSheetTab, FakeSpreadsheet, GoogleFake } from './server.js';

/*
 * Cổng điều khiển của Google fake (E6-7): server HTTP JSON riêng, chỉ nghe loopback, bọc một `GoogleFake` đang chạy để
 * người kiểm tay (curl) hay script đổi knob của fake từ ngoài tiến trình: `pnpm dev` (task `dev:google`, cổng 4021) và
 * `e2e:stack` (cùng cổng). Tách khỏi cổng của fake (4020) để mặt "Google" của fake chỉ có các đường Google thật có.
 *
 * - `GET /state`: `consent`, `account`, số phản hồi đang chờ của từng hàng, các spreadsheet (id, tiêu đề, URL xem, tab, số
 *   dòng có dữ liệu). Không trả token, `code` hay chủ sở hữu (refresh token) của spreadsheet.
 * - `POST /consent {value: 'allow'|'deny'}`, `POST /account {value: string|null}`.
 * - `POST /replies/{token|refresh|sheets} {replies: [...]}`: nối thêm vào `tokenReplies` / `refreshReplies` /
 *   `sheetsReplies` (dạng `FakeTokenReply` / `FakeSheetsReply`).
 * - `POST /revoke-all`, `POST /reset`.
 * - `GET /spreadsheets/:id/values?tab=<tên tab>` (mặc định tab đầu).
 * - `POST /spreadsheets/:id/<thao tác>` với tham số như hàm cùng tên của `GoogleFake` (đếm từ 0, trên tab đầu): `delete`,
 *   `insert-rows {row, count?}`, `delete-rows {row, count?}`, `set-cell {row, column, value}`,
 *   `insert-columns {column, count?}` (`count` tối đa 1000), `delete-column {column}`, `move-column {from, to}`,
 *   `sort-rows {column, direction?: 'asc'|'desc'}` (dòng 2 trở đi; ô trống luôn xuống cuối, số đứng trước chữ như Google),
 *   `rename-tab {sheetId, title}`, `add-tab {title}` (trả `sheetId`), `delete-tab {sheetId}`.
 *
 * Lỗi đều là JSON `{ "error": … }`: đường lạ → 404; body không phải JSON hay sai dạng → 400 kèm lý do; spreadsheet, tab
 * hay `sheetId` lạ → 404; chỉ số ngoài lưới → 400.
 */

export interface GoogleFakeControlOptions {
  /** `0`: cổng ngẫu nhiên (test). */
  port: number;
  /** Chỉ loopback: cổng này đổi được hành vi của fake mà không cần xác thực. */
  host?: '127.0.0.1' | '::1';
  log?: (line: string) => void;
}

export interface GoogleFakeControl {
  url: string;
  close(): Promise<void>;
}

/** Lỗi trả về client: `status` + `{ error: message }`. */
class ControlError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const index = z.int().min(0);
/** Trần cho `count` (chèn dòng/cột): số quá lớn làm fake cạn bộ nhớ. */
const count = z.int().min(1).max(1000).optional();

const tokenReply = z.union([
  z.enum(['invalid_grant', 'invalid_client', 'unauthorized_client', 'server_error', 'rate_limited', 'no_refresh_token', 'hang']),
  z.strictObject({ status: z.int().min(100).max(599), body: z.unknown().optional() }),
]);
const sheetsReply = z.union([
  z.enum(['hang', 'pass']),
  z.strictObject({ status: z.int().min(100).max(599), body: z.unknown().optional() }),
]);

const bodies = {
  consent: z.strictObject({ value: z.enum(['allow', 'deny']) }),
  account: z.strictObject({ value: z.string().min(1).nullable() }),
  tokenReplies: z.strictObject({ replies: z.array(tokenReply).min(1) }),
  sheetsReplies: z.strictObject({ replies: z.array(sheetsReply).min(1) }),
  empty: z.strictObject({}),
  rows: z.strictObject({ row: index, count }),
  setCell: z.strictObject({ row: index, column: index, value: z.union([z.string(), z.number()]) }),
  insertColumns: z.strictObject({ column: index, count }),
  column: z.strictObject({ column: index }),
  moveColumn: z.strictObject({ from: index, to: index }),
  sortRows: z.strictObject({ column: index, direction: z.enum(['asc', 'desc']).default('asc') }),
  renameTab: z.strictObject({ sheetId: z.int(), title: z.string().min(1) }),
  addTab: z.strictObject({ title: z.string().min(1) }),
  sheetId: z.strictObject({ sheetId: z.int() }),
};

function parse<T extends z.ZodType>(schema: T, body: unknown): z.output<T> {
  const result = schema.safeParse(body);
  if (!result.success) throw new ControlError(400, `Body sai: ${z.prettifyError(result.error).replace(/\n/g, ' ')}`);
  return result.data;
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (raw === '') return {};
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new ControlError(400, 'Body không phải JSON');
  }
}

/** Số dòng tới dòng cuối có ô khác rỗng (như `GoogleFake.values`). */
function filledRows(tab: FakeSheetTab): number {
  for (let r = tab.cells.length - 1; r >= 0; r -= 1) {
    if ((tab.cells[r] ?? []).some((cell) => cell !== undefined && cell !== '')) return r + 1;
  }
  return 0;
}

/** So hai ô như "Sắp xếp A → Z" của Google: ô trống luôn xuống cuối, số trước chữ. */
function compareCells(column: number, direction: 'asc' | 'desc') {
  return (a: FakeCell[], b: FakeCell[]): number => {
    const x = a[column] ?? '';
    const y = b[column] ?? '';
    if (x === '' || y === '') return x === y ? 0 : x === '' ? 1 : -1;
    let order: number;
    if (typeof x === 'number' && typeof y === 'number') order = x - y;
    else if (typeof x === 'number') order = -1;
    else if (typeof y === 'number') order = 1;
    else order = x.localeCompare(y, 'vi');
    return direction === 'asc' ? order : -order;
  };
}

export async function startGoogleFakeControl(
  fake: GoogleFake,
  options: GoogleFakeControlOptions,
): Promise<GoogleFakeControl> {
  const log = options.log ?? (() => undefined);

  const spreadsheetOf = (id: string): FakeSpreadsheet => {
    const spreadsheet = fake.spreadsheets.get(id);
    if (!spreadsheet) throw new ControlError(404, `Không có spreadsheet ${id}`);
    return spreadsheet;
  };
  /** Tab đầu: các thao tác của `GoogleFake` đều làm trên tab này. */
  const firstTab = (spreadsheet: FakeSpreadsheet): FakeSheetTab => {
    const tab = spreadsheet.tabs[0];
    if (!tab) throw new ControlError(404, `Spreadsheet ${spreadsheet.spreadsheetId} không còn tab nào`);
    return tab;
  };
  const tabById = (spreadsheet: FakeSpreadsheet, sheetId: number): FakeSheetTab => {
    const tab = spreadsheet.tabs.find((t) => t.sheetId === sheetId);
    if (!tab) throw new ControlError(404, `Không có tab sheetId=${sheetId}`);
    return tab;
  };
  const within = (ok: boolean, what: string, tab: FakeSheetTab) => {
    if (!ok) throw new ControlError(400, `${what} ngoài lưới (${tab.rowCount} dòng × ${tab.columnCount} cột)`);
  };

  function state() {
    return {
      consent: fake.consent,
      account: fake.account,
      pending: {
        token: fake.tokenReplies.length,
        refresh: fake.refreshReplies.length,
        sheets: fake.sheetsReplies.length,
      },
      spreadsheets: [...fake.spreadsheets.values()].map((spreadsheet) => ({
        spreadsheetId: spreadsheet.spreadsheetId,
        title: spreadsheet.title,
        url: spreadsheet.spreadsheetUrl,
        tabs: spreadsheet.tabs.map((tab) => ({ sheetId: tab.sheetId, title: tab.title, rows: filledRows(tab) })),
      })),
    };
  }

  /** Thao tác của BTC trên một spreadsheet; trả body của phản hồi 200. */
  function spreadsheetAction(id: string, action: string, body: unknown): Record<string, unknown> {
    const spreadsheet = spreadsheetOf(id);
    switch (action) {
      case 'delete':
        parse(bodies.empty, body);
        fake.deleteSpreadsheet(id);
        return { ok: true };
      case 'insert-rows': {
        const { row, count: n } = parse(bodies.rows, body);
        within(row <= firstTab(spreadsheet).rowCount, 'row', firstTab(spreadsheet));
        fake.insertRows(id, row, n);
        return { ok: true };
      }
      case 'delete-rows': {
        const { row, count: n = 1 } = parse(bodies.rows, body);
        const tab = firstTab(spreadsheet);
        within(row + n <= tab.rowCount && n < tab.rowCount, 'row/count', tab);
        fake.deleteRows(id, row, n);
        return { ok: true };
      }
      case 'set-cell': {
        const { row, column, value } = parse(bodies.setCell, body);
        const tab = firstTab(spreadsheet);
        within(row < tab.rowCount && column < tab.columnCount, 'Ô', tab);
        fake.setCell(id, row, column, value);
        return { ok: true };
      }
      case 'insert-columns': {
        const { column, count: n } = parse(bodies.insertColumns, body);
        const tab = firstTab(spreadsheet);
        within(column <= tab.columnCount, 'column', tab);
        fake.insertColumns(id, column, n);
        return { ok: true };
      }
      case 'delete-column': {
        const { column } = parse(bodies.column, body);
        const tab = firstTab(spreadsheet);
        within(column < tab.columnCount && tab.columnCount > 1, 'column', tab);
        fake.deleteColumn(id, column);
        return { ok: true };
      }
      case 'move-column': {
        const { from, to } = parse(bodies.moveColumn, body);
        const tab = firstTab(spreadsheet);
        within(from < tab.columnCount && to < tab.columnCount, 'from/to', tab);
        fake.moveColumn(id, from, to);
        return { ok: true };
      }
      case 'sort-rows': {
        const { column, direction } = parse(bodies.sortRows, body);
        const tab = firstTab(spreadsheet);
        within(column < tab.columnCount, 'column', tab);
        fake.sortRows(id, compareCells(column, direction));
        return { ok: true };
      }
      case 'rename-tab': {
        const { sheetId, title } = parse(bodies.renameTab, body);
        tabById(spreadsheet, sheetId);
        fake.renameTab(id, sheetId, title);
        return { ok: true };
      }
      case 'add-tab': {
        const { title } = parse(bodies.addTab, body);
        return { ok: true, sheetId: fake.addTab(id, title) };
      }
      case 'delete-tab': {
        const { sheetId } = parse(bodies.sheetId, body);
        tabById(spreadsheet, sheetId);
        // Như Google: không xóa được tab cuối cùng.
        if (spreadsheet.tabs.length === 1) throw new ControlError(400, 'Không xóa được tab duy nhất của spreadsheet');
        fake.deleteTab(id, sheetId);
        return { ok: true };
      }
      default:
        throw new ControlError(404, `Không có thao tác ${action}`);
    }
  }

  async function route(req: IncomingMessage): Promise<unknown> {
    const url = new URL(req.url ?? '/', 'http://control');
    const method = req.method ?? 'GET';
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (method === 'GET' && path === '/state') return state();

    const values = /^\/spreadsheets\/([^/]+)\/values$/.exec(path);
    if (method === 'GET' && values) {
      const id = decodeURIComponent(values[1]!);
      const spreadsheet = spreadsheetOf(id);
      const tab = url.searchParams.get('tab');
      if (tab !== null && !spreadsheet.tabs.some((t) => t.title === tab)) throw new ControlError(404, `Không có tab ${tab}`);
      if (tab === null) firstTab(spreadsheet);
      return { values: fake.values(id, tab ?? undefined) };
    }

    if (method !== 'POST') throw new ControlError(404, `Không có đường ${method} ${path}`);
    const routes: Record<string, (body: unknown) => unknown> = {
      '/consent': (body) => {
        fake.consent = parse(bodies.consent, body).value;
        return { ok: true, consent: fake.consent };
      },
      '/account': (body) => {
        fake.account = parse(bodies.account, body).value;
        return { ok: true, account: fake.account };
      },
      '/replies/token': (body) => {
        fake.tokenReplies.push(...parse(bodies.tokenReplies, body).replies);
        return { ok: true, pending: fake.tokenReplies.length };
      },
      '/replies/refresh': (body) => {
        fake.refreshReplies.push(...parse(bodies.tokenReplies, body).replies);
        return { ok: true, pending: fake.refreshReplies.length };
      },
      '/replies/sheets': (body) => {
        fake.sheetsReplies.push(...parse(bodies.sheetsReplies, body).replies);
        return { ok: true, pending: fake.sheetsReplies.length };
      },
      '/revoke-all': (body) => {
        parse(bodies.empty, body);
        fake.revokeAll();
        return { ok: true };
      },
      '/reset': (body) => {
        parse(bodies.empty, body);
        fake.reset();
        return { ok: true };
      },
    };
    const handler = routes[path];
    if (handler) {
      const result = handler(await readJson(req));
      log(`điều khiển: ${method} ${path}`);
      return result;
    }
    const action = /^\/spreadsheets\/([^/]+)\/([a-z-]+)$/.exec(path);
    if (action) {
      const id = decodeURIComponent(action[1]!);
      const result = spreadsheetAction(id, action[2]!, await readJson(req));
      log(`điều khiển: ${action[2]} trên spreadsheet ${id}`);
      return result;
    }
    throw new ControlError(404, `Không có đường ${method} ${path}`);
  }

  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  };

  const server = createServer((req, res) => {
    route(req).then(
      (body) => send(res, 200, body),
      (err: unknown) => {
        if (err instanceof ControlError) send(res, err.status, { error: err.message });
        else send(res, 500, { error: err instanceof Error ? err.message : 'Lỗi không rõ' });
      },
    );
  });

  const host = options.host ?? '127.0.0.1';
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://${host.includes(':') ? `[${host}]` : host}:${port}`,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
