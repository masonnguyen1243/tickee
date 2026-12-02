import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { urlValidationToken, verifySignature } from '../../src/modules/tingee/signing.js';

/*
 * Công cụ thử Master Merchant trên UAT: phần logic thuần (không mạng, không đọc env, không in). `main.ts` nối vào
 * `fetch`, `node:http` và `process`. Request/response in nguyên văn, không mô hình hóa; mọi lệnh đặt `merchantId` trong
 * body JSON. Không có lệnh nào gọi `/v1/merchant/delete`.
 */

export const DEFAULT_BASE_URL = 'https://uat-open-api.tingee.vn';
export const PROD_BASE_URL = 'https://open-api.tingee.vn';
const PROD_HOSTNAME = 'open-api.tingee.vn';
export const DEFAULT_LISTEN_PORT = 4020;
export const ACK_BODY = '{"code":"00","message":"Success"}';

type Needs = 'api' | 'secret' | 'none';
type ParamKind = 'string' | 'number';
interface Param {
  name: string;
  required: boolean;
  kind: ParamKind;
  /** Tên trường trong body (mặc định theo `name`). */
  field?: string;
  /** Giá trị gửi khi không truyền cờ. */
  default?: number;
}
interface CommandSpec {
  summary: string;
  /** `null`: không gọi API Tingee (`listen`). */
  path: string | null;
  params: readonly Param[];
  /** Trường cố định luôn gửi. */
  fixed?: Readonly<Record<string, unknown>>;
}

const str = (name: string, required: boolean, field?: string): Param => ({ name, required, kind: 'string', field });
const num = (name: string, required: boolean, field?: string, def?: number): Param => ({
  name,
  required,
  kind: 'number',
  field,
  default: def,
});
const PAGING = [num('skip', false, 'skipCount', 0), num('max', false, 'maxResultCount', 100)] as const;

const COMMANDS = {
  'create-merchant': {
    summary: 'POST /v1/merchant/create',
    path: '/v1/merchant/create',
    params: [str('name', true), str('phone', true, 'phoneNumber'), str('email', false), str('code', false)],
  },
  merchants: {
    summary: 'POST /v1/merchant/get-paging',
    path: '/v1/merchant/get-paging',
    params: [str('filter', false), ...PAGING],
  },
  shop: {
    summary: 'POST /v1/shop/create-or-update',
    path: '/v1/shop/create-or-update',
    params: [num('merchant', true, 'merchantId'), str('name', true)],
    fixed: { isActive: true },
  },
  'link-session': {
    summary: 'POST /v1/create-bank-link-session',
    path: '/v1/create-bank-link-session',
    params: [num('merchant', true, 'merchantId'), num('shop', false, 'shopId'), str('redirect', false, 'redirectUrl')],
  },
  accounts: {
    summary: 'POST /v1/get-va-paging',
    path: '/v1/get-va-paging',
    params: [num('merchant', true, 'merchantId'), ...PAGING],
  },
  'create-link': {
    summary: 'POST /v1/payment-gateway/create-link',
    path: '/v1/payment-gateway/create-link',
    params: [
      num('merchant', true, 'merchantId'),
      str('va', true, 'vaAccountNumber'),
      num('amount', true),
      str('return', true, 'returnUrl'),
      str('order', false),
      num('expire', false, 'expireInMinute'),
    ],
  },
  listen: {
    summary: `HTTP server nhận webhook (--port, mặc định ${DEFAULT_LISTEN_PORT}): in header + body, trả lời url-validation, báo chữ ký`,
    path: null,
    params: [{ name: 'port', required: false, kind: 'number' }],
  },
} as const satisfies Record<string, CommandSpec>;

export type CommandName = keyof typeof COMMANDS;
export const COMMAND_NAMES = Object.keys(COMMANDS) as CommandName[];

const isCommandName = (value: string): value is CommandName => Object.hasOwn(COMMANDS, value);

export const needsFor = (command: CommandName): Needs => (command === 'listen' ? 'secret' : 'api');

export function helpText(command: CommandName | null): string {
  if (command === null) {
    const width = Math.max(...COMMAND_NAMES.map((n) => n.length));
    return [
      'Công cụ thử Master Merchant của Tingee (chỉ UAT).',
      '',
      'Dùng: pnpm --filter @tickee/api tingee:probe -- <lệnh> [tham số]',
      '',
      'Lệnh:',
      ...COMMAND_NAMES.map((n) => `  ${n.padEnd(width)}  ${COMMANDS[n].summary}`),
      '',
      'Env: TINGEE_MASTER_CLIENT_ID, TINGEE_MASTER_SECRET_TOKEN, TINGEE_BASE_URL (mặc định ' + DEFAULT_BASE_URL + ').',
      `Từ chối chạy khi TINGEE_BASE_URL là ${PROD_BASE_URL}. Secret Token không bao giờ được in.`,
      '`<lệnh> --help` xem tham số của một lệnh.',
    ].join('\n');
  }
  const spec: CommandSpec = COMMANDS[command];
  return [
    `${command}: ${spec.summary}`,
    '',
    'Tham số:',
    ...spec.params.map((p) => `  --${p.name}${p.required ? '' : '?'}  (${p.kind})`),
  ].join('\n');
}

export type Invocation =
  | { kind: 'help'; command: CommandName | null }
  | { kind: 'error'; exitCode: 2; message: string }
  | { kind: 'call'; command: CommandName; values: Record<string, string> };

export function parseInvocation(argv: readonly string[]): Invocation {
  // `pnpm run script -- args` có thể để lại một `--` đứng đầu.
  const args = argv[0] === '--' ? argv.slice(1) : argv;
  const [name, ...rest] = args;
  if (name === undefined || name === '--help' || name === '-h') return { kind: 'help', command: null };
  if (!isCommandName(name)) return { kind: 'error', exitCode: 2, message: `Lệnh không có: ${name}` };
  const spec: CommandSpec = COMMANDS[name];
  let values: Record<string, string | boolean | undefined>;
  try {
    ({ values } = parseArgs({
      args: rest,
      strict: true,
      options: {
        help: { type: 'boolean', short: 'h' },
        ...Object.fromEntries(spec.params.map((p) => [p.name, { type: 'string' as const }])),
      },
    }));
  } catch (err) {
    return { kind: 'error', exitCode: 2, message: err instanceof Error ? err.message : String(err) };
  }
  if (values.help === true) return { kind: 'help', command: name };
  const out: Record<string, string> = {};
  for (const p of spec.params) {
    const v = values[p.name];
    if (typeof v !== 'string' || v === '') {
      if (p.required) return { kind: 'error', exitCode: 2, message: `${name}: thiếu --${p.name}` };
      continue;
    }
    if (p.kind === 'number' && !/^\d+$/.test(v)) {
      return { kind: 'error', exitCode: 2, message: `${name}: --${p.name} phải là số nguyên không âm` };
    }
    out[p.name] = v;
  }
  return { kind: 'call', command: name, values: out };
}

/** Nguồn giá trị sinh ra khi dựng request (tiêm được để test xác định). */
export interface BuildDeps {
  uuid: () => string;
  now: () => Date;
}
const defaultDeps: BuildDeps = { uuid: randomUUID, now: () => new Date() };

/** Request tới Tingee: đường dẫn và body (đối tượng; `main.ts` serialise đúng một lần rồi ký đúng chuỗi đó). */
export function buildRequest(
  command: CommandName,
  values: Readonly<Record<string, string>>,
  deps: BuildDeps = defaultDeps,
): { path: string; body: Record<string, unknown> } {
  const spec: CommandSpec = COMMANDS[command];
  if (spec.path === null) throw new Error(`${command} không gọi API Tingee`);
  const body: Record<string, unknown> = {};
  if (command === 'create-link') {
    // `requestId` UUID (tối đa 36) và `orderId` (tối đa 100; chữ, số, `-`, `_`) bắt buộc.
    body.requestId = deps.uuid();
    body.orderId = values.order ?? `probe-${deps.now().getTime()}`;
  }
  for (const p of spec.params) {
    const v = values[p.name];
    const field = p.field ?? p.name;
    if (v === undefined) {
      if (p.default !== undefined) body[field] = p.default;
      continue;
    }
    if (field === 'orderId') continue;
    body[field] = p.kind === 'number' ? Number(v) : v;
  }
  Object.assign(body, spec.fixed);
  return { path: spec.path, body };
}

export interface Config {
  baseUrl: string;
  clientId: string | undefined;
  secretToken: string | undefined;
}
export type ConfigResult = { ok: true; config: Config } | { ok: false; exitCode: 2; message: string };

const trimSlash = (url: string) => url.replace(/\/+$/, '');

export function resolveConfig(
  env: Readonly<Record<string, string | undefined>>,
  options: { needs: Needs },
): ConfigResult {
  const baseUrl = trimSlash(env.TINGEE_BASE_URL?.trim() || DEFAULT_BASE_URL);
  let hostname: string;
  try {
    hostname = new URL(baseUrl).hostname.toLowerCase();
  } catch {
    return { ok: false, exitCode: 2, message: 'Từ chối chạy: TINGEE_BASE_URL không phải URL hợp lệ.' };
  }
  if (hostname === PROD_HOSTNAME) {
    return {
      ok: false,
      exitCode: 2,
      message: `Từ chối chạy: TINGEE_BASE_URL là môi trường production (${PROD_BASE_URL}). Công cụ này chỉ dùng cho UAT.`,
    };
  }
  const clientId = env.TINGEE_MASTER_CLIENT_ID?.trim() || undefined;
  const secretToken = env.TINGEE_MASTER_SECRET_TOKEN?.trim() || undefined;
  const missing: string[] = [];
  if (options.needs === 'api' && !clientId) missing.push('TINGEE_MASTER_CLIENT_ID');
  if ((options.needs === 'api' || options.needs === 'secret') && !secretToken) missing.push('TINGEE_MASTER_SECRET_TOKEN');
  if (missing.length > 0) {
    return { ok: false, exitCode: 2, message: `Thiếu biến môi trường: ${missing.join(', ')}.` };
  }
  return { ok: true, config: { baseUrl, clientId, secretToken } };
}

/** Client ID che, chỉ giữ 4 ký tự cuối. */
export function maskClientId(clientId: string): string {
  return clientId.length <= 4 ? '****' : `****${clientId.slice(-4)}`;
}

/** Giống `PLAIN_TOKEN_PATTERN` của `payment/ipn-url-validation.ts`: không ký chuỗi tùy ý. */
const PLAIN_TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,256}$/;

export type Signature = 'match' | 'mismatch' | 'absent';
export type ListenReport =
  | { kind: 'url-validation' }
  | { kind: 'url-validation-rejected' }
  | { kind: 'webhook'; signature: Signature };

const headerValue = (headers: Readonly<Record<string, string | string[] | undefined>>, name: string) => {
  const v = headers[name];
  return Array.isArray(v) ? v[0] : v;
};

const parseObject = (body: string): Record<string, unknown> | null => {
  try {
    const json: unknown = JSON.parse(body);
    return typeof json === 'object' && json !== null && !Array.isArray(json) ? (json as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/**
 * Trả lời một request vào `listen`. Luôn 200: url-validation (header `webhook-type` hoặc `event` trong body) nhận
 * `{plainToken, encryptedToken}` ký bằng secret Master; còn lại nhận ACK và báo chữ ký (`x-request-timestamp` +
 * `x-signature` trên đúng body nhận) có khớp secret Master không.
 */
export function handleListenRequest(input: {
  headers: Readonly<Record<string, string | string[] | undefined>>;
  body: string;
  secret: string;
}): { status: 200; responseBody: string; report: ListenReport } {
  const json = parseObject(input.body);
  const isValidation =
    headerValue(input.headers, 'webhook-type')?.trim().toLowerCase() === 'url-validation' ||
    json?.event === 'url-validation';
  if (isValidation) {
    const plainToken = json?.plainToken;
    if (typeof plainToken !== 'string' || !PLAIN_TOKEN_PATTERN.test(plainToken)) {
      return { status: 200, responseBody: ACK_BODY, report: { kind: 'url-validation-rejected' } };
    }
    return {
      status: 200,
      responseBody: JSON.stringify({ plainToken, encryptedToken: urlValidationToken(input.secret, plainToken) }),
      report: { kind: 'url-validation' },
    };
  }
  const timestamp = headerValue(input.headers, 'x-request-timestamp');
  const signature = headerValue(input.headers, 'x-signature');
  const state: Signature =
    timestamp === undefined || signature === undefined
      ? 'absent'
      : verifySignature(timestamp, input.body, input.secret, signature)
        ? 'match'
        : 'mismatch';
  return { status: 200, responseBody: ACK_BODY, report: { kind: 'webhook', signature: state } };
}
