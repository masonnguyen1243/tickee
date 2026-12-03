import 'reflect-metadata';
import { randomInt } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ContactPhone, EmailAddress, Password } from '@tickee/contracts';
import {
  clearSignInLockoutsOfUser,
  findUserIdByEmail,
  findUserIdByPhone,
  revokeAllSessions,
  setPasswordWithDefaultHash,
  setPlatformAdmin,
} from '../modules/identity/index.js';
import { audit } from '../platform/audit/index.js';
import { ConfigError, loadConfig, type MigrateConfig } from '../platform/config/index.js';
import { Database } from '../platform/db/index.js';

/*
 * CLI cấp/thu cờ Quản trị Tingee (`users.platform_admin`, AD-26) — không có UI hay API nào làm việc này.
 *   pnpm --filter @tickee/api admin:grant  <email> --by <email người chạy>
 *   pnpm --filter @tickee/api admin:revoke <email> --by <email người chạy>
 * và đặt mật khẩu tạm cho tài khoản (không email, hoặc người dùng không tự lấy lại được mật khẩu):
 *   pnpm --filter @tickee/api account:reset-password <số điện thoại> --by <email người chạy>
 * Lệnh này in ra một mật khẩu tạm ngẫu nhiên (đạt quy tắc `Password`), hủy mọi session của tài khoản và ghi audit
 * `account.password_reset` (không chứa mật khẩu). Chạy bằng role `tickee_migrator` (`MIGRATION_DATABASE_URL`, như vai `migrate`): `tickee_app` không có UPDATE trên
 * cột này. `--by` là email một Tài khoản Tickee có sẵn (lần đầu thì tự cấp cho chính mình): `audit_events` chỉ có
 * `actor_user_id`, nên người vận hành phải là một tài khoản.
 */

type Command = 'grant' | 'revoke' | 'reset-password';

export interface AdminCliIo {
  out: (line: string) => void;
  err: (line: string) => void;
}

const USAGE = [
  'Cách dùng:',
  '  admin:grant  <email> --by <email người chạy>',
  '  admin:revoke <email> --by <email người chạy>',
  '  account:reset-password <số điện thoại> --by <email người chạy>',
  'Cần MIGRATION_DATABASE_URL (role tickee_migrator).',
].join('\n');

class UsageError extends Error {}

interface ParsedArgs {
  command: Command;
  /** Email của tài khoản cần đổi (grant/revoke) hoặc số điện thoại đăng nhập (reset-password). */
  target: string;
  by: string;
}

function parsePhone(raw: string | undefined): string {
  const parsed = ContactPhone.safeParse(raw ?? '');
  if (!parsed.success) throw new UsageError(raw ? 'Số điện thoại không hợp lệ.' : 'Thiếu số điện thoại tài khoản cần đặt lại mật khẩu.');
  return parsed.data;
}

/** Mật khẩu tạm 16 ký tự từ nguồn ngẫu nhiên mật mã, luôn có chữ hoa, chữ thường, số và ký tự đặc biệt (đạt `Password`). */
export function generateTemporaryPassword(): string {
  const groups = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%&*?'];
  const all = groups.join('');
  const pick = (chars: string) => chars[randomInt(chars.length)]!;
  const chars = [...groups.map(pick), ...Array.from({ length: 12 }, () => pick(all))];
  // Fisher-Yates với randomInt: vị trí của ký tự bắt buộc không đoán được.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  const password = chars.join('');
  if (!Password.safeParse(password).success) throw new Error('Mật khẩu tạm sinh ra không đạt quy tắc');
  return password;
}

function parseEmail(raw: string | undefined, what: string): string {
  const parsed = EmailAddress.safeParse(raw ?? '');
  if (!parsed.success) throw new UsageError(raw ? `${what} không phải email hợp lệ.` : `Thiếu ${what}.`);
  return parsed.data;
}

function parseArgs(argv: readonly string[]): ParsedArgs {
  const [command, ...rest] = argv;
  if (command !== 'grant' && command !== 'revoke' && command !== 'reset-password') {
    throw new UsageError('Lệnh phải là grant, revoke hoặc reset-password.');
  }
  const positional: string[] = [];
  let by: string | undefined;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!;
    // `--` tách tham số (vd. `pnpm … admin:grant -- <email> --by …`): bỏ qua.
    if (arg === '--') continue;
    if (arg === '--by') {
      by = rest[++i];
    } else if (arg.startsWith('--by=')) {
      by = arg.slice('--by='.length);
    } else if (arg.startsWith('-')) {
      throw new UsageError(`Tùy chọn lạ: ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length > 1) throw new UsageError('Chỉ nhận một tài khoản mỗi lần.');
  return {
    command,
    target: command === 'reset-password' ? parsePhone(positional[0]) : parseEmail(positional[0], 'email tài khoản cần đổi'),
    by: parseEmail(by, '--by (email người chạy lệnh)'),
  };
}

/** Mã lỗi Postgres/Node (`28P01`, `ECONNREFUSED`…) — không in message để không lộ chuỗi kết nối hay dữ liệu. */
const errorCode = (err: unknown): string => {
  const code = (err as { code?: unknown; cause?: { code?: unknown } } | null)?.code ?? (err as { cause?: { code?: unknown } })?.cause?.code;
  return typeof code === 'string' ? code : err instanceof Error ? err.name : 'không rõ';
};

/**
 * Chạy CLI; trả mã thoát (0 = xong, kể cả "không đổi"; ≠ 0 = không đổi gì trong DB). Email không tồn tại, thiếu
 * `--by` hoặc lỗi DB đều rollback toàn bộ và không ghi audit.
 */
export async function runAdminCli(
  argv: readonly string[],
  env: Record<string, string | undefined> = process.env,
  io: AdminCliIo = { out: (l) => console.log(l), err: (l) => console.error(l) },
): Promise<number> {
  let args: ParsedArgs;
  try {
    args = parseArgs(argv);
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    io.err(`${err.message}\n${USAGE}`);
    return 2;
  }

  let config: MigrateConfig;
  try {
    const loaded = loadConfig({ ...env, APP_ROLE: 'migrate' });
    if (loaded.APP_ROLE !== 'migrate') throw new Error('loadConfig trả sai vai');
    config = loaded;
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    io.err(err.message);
    return 2;
  }

  if (args.command === 'reset-password') return runResetPassword(args, config, io);

  const email = args.target;
  const value = args.command === 'grant';
  const db = new Database({ connectionString: config.MIGRATION_DATABASE_URL, max: 1, applicationName: 'tickee-admin-cli' });
  try {
    const result = await db.transaction(async (tx) => {
      const actorUserId = await findUserIdByEmail(tx, args.by);
      if (!actorUserId) return { status: 'missing', email: args.by } as const;
      const targetUserId = await findUserIdByEmail(tx, email);
      if (!targetUserId) return { status: 'missing', email } as const;
      if (!(await setPlatformAdmin(tx, targetUserId, value))) return { status: 'unchanged' } as const;
      await audit.record(tx, {
        actorUserId,
        organizationId: null,
        action: value ? 'platform_admin.granted' : 'platform_admin.revoked',
        target: { type: 'user', id: targetUserId },
        changedFields: ['platform_admin'],
      });
      return { status: 'changed' } as const;
    });

    switch (result.status) {
      case 'missing':
        io.err(`Không có Tài khoản Tickee nào với email ${result.email}. Không đổi gì.`);
        return 1;
      case 'unchanged':
        io.out(
          value
            ? `Không đổi: ${email} đã là Quản trị Tingee.`
            : `Không đổi: ${email} không phải Quản trị Tingee.`,
        );
        return 0;
      case 'changed':
        io.out(
          value
            ? `Đã cấp quyền Quản trị Tingee cho ${email}.`
            : `Đã thu quyền Quản trị Tingee của ${email}.`,
        );
        return 0;
    }
  } catch (err) {
    io.err(`Lỗi khi ghi DB (${errorCode(err)}). Không đổi gì.`);
    return 1;
  } finally {
    await db.close();
  }
}

/**
 * `account:reset-password`: đặt mật khẩu tạm cho tài khoản có số điện thoại `args.target` (tạo dòng credential nếu tài
 * khoản cũ chưa có), hủy mọi session, ghi audit, rồi in mật khẩu ra stdout (nơi DUY NHẤT mật khẩu xuất hiện: không vào
 * audit hay log). Số không tồn tại hoặc `--by` không tồn tại → thoát 1, không đổi gì (một transaction).
 */
async function runResetPassword(args: ParsedArgs, config: MigrateConfig, io: AdminCliIo): Promise<number> {
  const db = new Database({ connectionString: config.MIGRATION_DATABASE_URL, max: 1, applicationName: 'tickee-admin-cli' });
  const phone = args.target;
  const password = generateTemporaryPassword();
  try {
    const status = await db.transaction(async (tx) => {
      const actorUserId = await findUserIdByEmail(tx, args.by);
      if (!actorUserId) return { missing: args.by } as const;
      const targetUserId = await findUserIdByPhone(tx, phone);
      if (!targetUserId) return { missing: phone } as const;
      await setPasswordWithDefaultHash(tx, targetUserId, password);
      await revokeAllSessions(tx, targetUserId);
      // Xóa khóa đăng nhập theo email thật và số điện thoại, để chủ tài khoản đăng nhập được ngay bằng mật khẩu tạm.
      const clearedLocks = config.BETTER_AUTH_SECRET
        ? await clearSignInLockoutsOfUser(tx, config.BETTER_AUTH_SECRET, targetUserId)
        : 0;
      await audit.record(tx, {
        actorUserId,
        organizationId: null,
        action: 'account.password_reset',
        target: { type: 'user', id: targetUserId },
        changedFields: ['password'],
      });
      return { ok: true, clearedLocks } as const;
    });
    if ('missing' in status) {
      io.err(`Không có Tài khoản Tickee nào với ${status.missing}. Không đổi gì.`);
      return 1;
    }
    io.out(`Đã đặt mật khẩu tạm cho tài khoản số ${phone} và hủy mọi phiên đăng nhập của tài khoản.`);
    if (!config.BETTER_AUTH_SECRET) {
      io.out('Chưa xóa khóa đăng nhập (thiếu BETTER_AUTH_SECRET trong môi trường): nếu tài khoản đang bị khóa thì đợi tối đa 15 phút.');
    } else {
      io.out(`Đã xóa ${status.clearedLocks} khóa đăng nhập của tài khoản.`);
      io.out('Nếu BETTER_AUTH_SECRET của CLI khác máy chủ, khóa đăng nhập có thể còn tới 15 phút.');
    }
    io.out(`Mật khẩu tạm: ${password}`);
    io.out('Gửi mật khẩu này cho chủ tài khoản qua kênh an toàn và dặn họ đổi ngay sau khi đăng nhập.');
    return 0;
  } catch (err) {
    io.err(`Lỗi khi ghi DB (${errorCode(err)}). Không đổi gì.`);
    return 1;
  } finally {
    await db.close();
  }
}

/**
 * File này được chạy trực tiếp (không phải import trong test). `import.meta.url` là đường dẫn thật (Node resolve
 * symlink), nên so với realpath của `argv[1]`; realpath lỗi thì so với đường dẫn như truyền vào.
 */
function isEntryPoint(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  let resolved = entry;
  try {
    resolved = realpathSync(entry);
  } catch {
    // Giữ đường dẫn gốc.
  }
  return import.meta.url === pathToFileURL(resolved).href || import.meta.url === pathToFileURL(entry).href;
}

if (isEntryPoint()) {
  process.exitCode = await runAdminCli(process.argv.slice(2));
}
