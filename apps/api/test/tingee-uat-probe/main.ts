import { createServer } from 'node:http';
import { sign, tingeeTimestamp } from '../../src/modules/tingee/signing.js';
import {
  DEFAULT_LISTEN_PORT,
  buildRequest,
  handleListenRequest,
  helpText,
  maskClientId,
  needsFor,
  parseInvocation,
  resolveConfig,
  type Config,
} from './probe.js';

/*
 * Công cụ thử Master Merchant trên UAT. Chạy: `pnpm --filter @tickee/api tingee:probe -- <lệnh> [tham số]`.
 * Chỉ dùng cho môi trường UAT của Tingee; không có lệnh xóa merchant.
 */

const fail = (message: string, exitCode: number): never => {
  console.error(message);
  process.exit(exitCode);
};

const printJson = (text: string) => {
  try {
    console.log(JSON.stringify(JSON.parse(text), null, 2));
  } catch {
    console.log(text);
  }
};

async function call(config: Config, path: string, payload: Record<string, unknown>): Promise<void> {
  const clientId = config.clientId as string;
  const secret = config.secretToken as string;
  const body = JSON.stringify(payload);
  const timestamp = tingeeTimestamp(new Date());
  console.log(`> POST ${new URL(path, config.baseUrl).href}`);
  console.log(`> x-client-id: ${maskClientId(clientId)}`);
  console.log(`> request body: ${body}`);
  const response = await fetch(new URL(path, config.baseUrl), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-client-id': clientId,
      'x-request-timestamp': timestamp,
      'x-signature': sign(timestamp, body, secret),
    },
    body,
    signal: AbortSignal.timeout(30_000),
  });
  console.log(`< HTTP ${response.status}`);
  console.log('< response body:');
  printJson(await response.text());
}

function listen(secret: string, port: number): void {
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      const result = handleListenRequest({ headers: req.headers, body, secret });
      console.log(`\n=== ${new Date().toISOString()} ${req.method} ${req.url}`);
      console.log('headers:', JSON.stringify(req.headers, null, 2));
      console.log('body:', body);
      const r = result.report;
      console.log(
        r.kind === 'webhook'
          ? `chữ ký so với secret Master: ${r.signature}`
          : r.kind === 'url-validation'
            ? 'url-validation: đã trả lời'
            : 'url-validation: plainToken sai dạng, không ký',
      );
      res.writeHead(result.status, { 'content-type': 'application/json' });
      res.end(result.responseBody);
    });
  });
  server.listen(port, () => console.log(`Đang nghe webhook ở cổng ${port}. Ctrl+C để dừng.`));
}

async function run(): Promise<void> {
  const invocation = parseInvocation(process.argv.slice(2));
  if (invocation.kind === 'help') {
    console.log(helpText(invocation.command));
    return;
  }
  if (invocation.kind === 'error') return fail(`${invocation.message}\n\n${helpText(null)}`, invocation.exitCode);

  const resolved = resolveConfig(process.env, { needs: needsFor(invocation.command) });
  if (!resolved.ok) return fail(resolved.message, resolved.exitCode);
  const { config } = resolved;

  if (invocation.command === 'listen') {
    const port = invocation.values.port ? Number(invocation.values.port) : DEFAULT_LISTEN_PORT;
    listen(config.secretToken as string, port);
    return;
  }
  const request = buildRequest(invocation.command, invocation.values);
  await call(config, request.path, request.body);
}

run().catch((err: unknown) => {
  fail(`Lỗi: ${err instanceof Error ? err.message : String(err)}`, 1);
});
