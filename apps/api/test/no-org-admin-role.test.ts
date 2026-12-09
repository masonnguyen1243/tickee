import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * Story 10.5-c (AD-26): vai Admin toàn BTC đã bỏ ở Epic 10; cấp BTC chỉ còn Owner. Test này quét nguồn của contracts, api
 * và web tìm chữ `admin` (không phân biệt hoa thường) và đỏ khi còn chỗ nào dùng nó ngoài Quản trị Tingee: mô-đun
 * `admin`, cờ `platform_admin`, route `/admin`, biến `ADMIN_*`, `merchant-admin`, `payment-service-admin`, CLI
 * `admin:grant`, trường `admin_policy_enforced` của Google. Mỗi vi phạm nêu `file:dòng`.
 *
 * Cách kiểm: từng dòng bỏ đi các mẫu được phép rồi không được còn `admin`. Vì vậy `Role.ADMIN`, `'admin'` (giá trị vai),
 * "Admin của BTC", "Owner/Admin", "vai `admin`"… đều bị bắt. Cần nhắc mô-đun `admin` trong comment thì viết "mô-đun
 * `admin`"; thêm một thứ mới của Quản trị Tingee thì đặt tên theo các mẫu dưới đây hoặc bổ sung mẫu, kèm ca đối chứng.
 * README.md ở gốc repo cũng được quét.
 */

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));

/** Các cây nguồn bị quét (đường tương đối từ gốc repo). */
const SCANNED_ROOTS = [
  'packages/contracts/src',
  'apps/api/src',
  'apps/web/app',
  'apps/web/components',
  'apps/web/lib',
] as const;

/** File lẻ được quét thêm ngoài các cây nguồn. */
const SCANNED_FILES = ['README.md'] as const;

const SOURCE_FILE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|css|json|md|mdx|sql|html)$/;

/** File và thư mục thuộc hẳn về Quản trị Tingee: không quét nội dung. */
const ALLOWED_PATHS: readonly RegExp[] = [
  /^packages\/contracts\/src\/admin\.ts$/,
  /^apps\/api\/src\/modules\/admin\//,
  /^apps\/api\/src\/roles\/admin-cli\.ts$/,
  /^apps\/web\/app\/\(admin\)\//,
  /^apps\/web\/lib\/admin\//,
];

/** Mẫu của Quản trị Tingee được phép xuất hiện trong một dòng ở mọi file. */
const ALLOWED_TOKENS: readonly RegExp[] = [
  // Cờ, guard, decorator, scope của Quản trị Tingee: `platform_admin`, `platformAdmin`, `PlatformAdminGuard`,
  // `RequirePlatformAdmin`, `PLATFORM_ADMIN_ROUTE_PREFIX`, `platform-admin.guard.js`.
  /platform[_-]?admin/gi,
  // Route: `/admin`, `/v1/admin/*`, `/admin/bao-cao`. Không đứng sau một chữ cái ("Owner/admin" là vai, không phải
  // route) và phải kết thúc như một đường dẫn (`/`, `?`, nháy, backtick, `)`, khoảng trắng, hết dòng).
  /(?<![A-Za-z])\/admin(?=[/?'"`)\s]|$)/g,
  // Import của mô-đun và thư viện Quản trị: `…/modules/admin/…`, `@/lib/admin/…`, `./admin.js`, nhóm route `(admin)`.
  /\bmodules\/admin\//g,
  /\blib\/admin\//g,
  /'\.\/admin\.js'/g,
  /\(admin\)/g,
  // Biến cấu hình và mã lỗi: `ADMIN_ALLOWED_CIDRS`, `ADMIN_IP_NOT_ALLOWED`.
  /\bADMIN_[A-Z0-9_]+\b/g,
  // Trường của Google (lỗi OAuth do chính sách quản trị Workspace).
  /admin_policy_enforced/g,
  // Marker log khi IP bị chặn ở khu Quản trị; cờ `enforce_admins` của luật nhánh GitHub (README).
  /\badmin_ip_blocked\b/g,
  /\benforce_admins\b/g,
  // File của `organizer` phục vụ Quản trị Tingee.
  /\b(merchant|payment-service)-admin\b/g,
  // Lớp và kiểu của mô-đun `admin`: `AdminModule`, `AdminEventReport…`.
  /\bAdmin(Module|EventReport[A-Za-z]*)\b/g,
  // Mô-đun `admin` nhắc trong comment: chỉ đúng các cách viết đang có. Một giá trị vai trong backtick ("vai `admin` của
  // BTC") không khớp mẫu nào dưới đây nên bị bắt.
  /`admin\.appendModerationLog`/g,
  /mô-đun `admin`/g,
  /`organizer`\/`admin`/g,
  /`admin` đọc theo lô/g,
  /`admin` \(nhật ký\)/g,
  /`admin` xem và duyệt/g,
  /(nhật ký khóa|middleware|`moderation_log`) của `admin`/g,
  /@Controller\('admin'\)/g,
  /\broute admin\b/g,
  // CLI cấp cờ Quản trị Tingee.
  /\badmin:(grant|revoke)\b/g,
  /\btickee-admin-cli\b/g,
  // Queue đã gỡ, còn tên trong danh sách dọn của worker (`platform/jobs/retired-queues.ts`).
  /\bsend-admin-invitation\b/g,
];

/** Mẫu chỉ được phép trong đúng một file. */
const ALLOWED_TOKENS_BY_FILE: Readonly<Record<string, readonly RegExp[]>> = {
  // Khóa `admin` của `PII_COLUMNS`: cột cá nhân theo mô-đun sở hữu.
  'packages/contracts/src/pii.ts': [/^\s*admin: \[/g],
};

const HAS_ADMIN = /admin/i;

/** Dòng còn chữ `admin` sau khi bỏ các mẫu được phép. */
function violates(line: string, file = ''): boolean {
  if (!HAS_ADMIN.test(line)) return false;
  let rest = line;
  for (const token of [...ALLOWED_TOKENS, ...(ALLOWED_TOKENS_BY_FILE[file] ?? [])]) rest = rest.replace(token, '');
  return HAS_ADMIN.test(rest);
}

/** Mọi dòng vi phạm trong `source` của `file`, dạng `file:dòng: nội dung`. */
function violationsIn(file: string, source: string): string[] {
  if (ALLOWED_PATHS.some((allowed) => allowed.test(file))) return [];
  return source.split('\n').flatMap((line, index) => (violates(line, file) ? [`${file}:${index + 1}: ${line.trim()}`] : []));
}

function sourceFiles(): string[] {
  return [...SCANNED_FILES, ...scannedTreeFiles()];
}

function scannedTreeFiles(): string[] {
  return SCANNED_ROOTS.flatMap((root) =>
    readdirSync(join(repoRoot, root), { recursive: true, encoding: 'utf8', withFileTypes: true })
      .filter((entry) => entry.isFile() && SOURCE_FILE.test(entry.name))
      .map((entry) => relative(repoRoot, join(entry.parentPath, entry.name)).split(sep).join('/')),
  );
}

describe('không còn vai Admin cấp BTC trong nguồn (Story 10.5-c)', () => {
  it('contracts, api và web: mọi chữ "admin" còn lại thuộc Quản trị Tingee', () => {
    const files = sourceFiles();
    // Quét đúng chỗ: thấy cả ba gói và cả file của Quản trị Tingee (được bỏ qua có chủ ý).
    for (const expected of [
      'packages/contracts/src/organizer/roles.ts',
      'packages/contracts/src/admin.ts',
      'apps/api/src/modules/organizer/schema.ts',
      'apps/api/src/platform/audit/audit.ts',
      'apps/web/lib/api/errors.ts',
      'README.md',
    ]) {
      expect(files, expected).toContain(expected);
    }
    expect(files.some((file) => file.startsWith('apps/web/app/(admin)/'))).toBe(true);
    expect(files.some((file) => file.startsWith('apps/web/components/'))).toBe(true);

    const offenders = files.flatMap((file) => violationsIn(file, readFileSync(join(repoRoot, file), 'utf8')));
    expect(offenders, 'vai cấp BTC chỉ còn Owner: bỏ chữ Admin, hoặc dùng tên của Quản trị Tingee').toEqual([]);
  });

  it('đối chứng dương: vai, tính năng mời và câu chữ Admin cấp BTC đều bị bắt, kèm file và dòng', () => {
    const source = [
      'export const Role = { OWNER: "owner", ADMIN: "admin" } as const;',
      'if (member.role === Role.ADMIN) return true;',
      "check('members_role_check', sql`${t.role} IN ('owner', 'admin')`),",
      '<p>Admin của BTC xem được mọi Sự kiện.</p>',
      ' * Owner mời một email làm Admin (đối tượng: lời mời).',
      'export async function inviteAdmin(tx: Tx): Promise<void> {}',
      "const queue = 'organizer.notify-admin-removed';",
      'const isAdmin = roles.includes(role);',
      'dòng sạch, không có gì',
    ].join('\n');
    expect(violationsIn('apps/api/src/modules/organizer/vi-du.ts', source)).toEqual([
      'apps/api/src/modules/organizer/vi-du.ts:1: export const Role = { OWNER: "owner", ADMIN: "admin" } as const;',
      'apps/api/src/modules/organizer/vi-du.ts:2: if (member.role === Role.ADMIN) return true;',
      "apps/api/src/modules/organizer/vi-du.ts:3: check('members_role_check', sql`${t.role} IN ('owner', 'admin')`),",
      'apps/api/src/modules/organizer/vi-du.ts:4: <p>Admin của BTC xem được mọi Sự kiện.</p>',
      'apps/api/src/modules/organizer/vi-du.ts:5: * Owner mời một email làm Admin (đối tượng: lời mời).',
      'apps/api/src/modules/organizer/vi-du.ts:6: export async function inviteAdmin(tx: Tx): Promise<void> {}',
      "apps/api/src/modules/organizer/vi-du.ts:7: const queue = 'organizer.notify-admin-removed';",
      'apps/api/src/modules/organizer/vi-du.ts:8: const isAdmin = roles.includes(role);',
    ]);
    // Mẫu được phép không che một vi phạm nằm cùng dòng.
    expect(violates('if (platformAdmin || role === Role.ADMIN) return;')).toBe(true);
    expect(violates("router.push('/admin'); // dành cho Admin của BTC")).toBe(true);
    // "/admin" sau một chữ cái là vai viết kiểu "Owner/Admin", không phải route.
    expect(violates('Chỉ Owner/Admin mới thấy mục này.')).toBe(true);
    expect(violates(' * owner/admin đều có quyền `events.manage`.')).toBe(true);
    expect(violates('Owner/admin bấm "Kết nối lại".')).toBe(true);
    // Giá trị vai trong backtick không phải tên mô-đun.
    expect(violates(' * Dòng `members` mang vai `admin` của BTC.')).toBe(true);
    expect(violates(' * `role`: `owner` hoặc `admin`.')).toBe(true);
    expect(violates(' * Chỉ `admin` mới mời được.')).toBe(true);
    // Khóa `admin` của PII_COLUMNS chỉ được phép ở đúng file đó.
    expect(violates("  admin: ['description'],", 'packages/contracts/src/pii.ts')).toBe(false);
    expect(violates("  admin: ['description'],", 'packages/contracts/src/organizer/roles.ts')).toBe(true);
  });

  it('ngoại lệ của Quản trị Tingee không bị bắt', () => {
    for (const line of [
      "import { AdminModule } from './modules/admin/index.js';",
      'const platformAdmin = await reader.isPlatformAdmin(userId);',
      '@RequirePlatformAdmin()',
      "export const PLATFORM_ADMIN_ROUTE_PREFIX = '/v1/admin/';",
      "  await page.goto('/admin');",
      'if (pathname.startsWith("/admin/bao-cao")) return null;',
      'ADMIN_ALLOWED_CIDRS: cidrList,',
      'throw new AppError(ErrorCode.ADMIN_IP_NOT_ALLOWED, "…");',
      " * Cờ Quản trị Tingee: cột `users.platform_admin`, chỉ CLI `admin:grant`/`admin:revoke` đổi.",
      "export { acceptMerchantConflict } from './merchant-admin.js';",
      "export { listSuspendedPaymentServices } from './payment-service-admin.js';",
      "if (error === 'admin_policy_enforced') return 'policy';",
      ' * Lý do chỉ ở nhật ký khóa của `admin` (`admin.appendModerationLog`).',
      ' * Dịch vụ thanh toán phía Quản trị Tingee (AD-32, mô-đun `admin`).',
      ' * `organizer`/`admin` không import `payment`; `admin` đọc theo lô.',
      "fetch(`${API}/v1/admin/event-reports?status=pending`)",
      'Mở `/admin` rồi chọn tab "Báo cáo".',
      "@Controller('admin')",
      "import { AdminEventReportList } from '@tickee/contracts';",
      "export * from './admin.js';",
      "import { adminApi } from '@/lib/admin/api';".replace('adminApi', 'api'),
    ]) {
      expect(violates(line), line).toBe(false);
    }
    // File thuộc hẳn Quản trị Tingee: không quét nội dung.
    for (const file of [
      'packages/contracts/src/admin.ts',
      'apps/api/src/modules/admin/moderation-log.ts',
      'apps/api/src/roles/admin-cli.ts',
      'apps/web/app/(admin)/admin/page.tsx',
      'apps/web/lib/admin/api.ts',
    ]) {
      expect(violationsIn(file, 'const admin = "Admin";'), file).toEqual([]);
    }
  });
});
