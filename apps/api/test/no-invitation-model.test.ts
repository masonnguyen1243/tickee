import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * Story 11.5 (AD-26, AD-30): mô hình lời mời của Epic 10 (lời mời email vào Sự kiện, link soát vé chung, đăng ký theo lời
 * mời, "Rời Sự kiện") đã gỡ; người không phải Owner chỉ có quyền ở Sự kiện khi Owner gán Tài khoản Thành viên. Test này
 * quét nguồn của contracts, api và web, và đỏ (kèm `file:dòng`) khi gặp lại tên bảng, cột hay đường dẫn route của mô hình
 * cũ. Không quét `apps/api/drizzle` (migration cũ giữ nguyên lịch sử).
 *
 * Cách kiểm: từng dòng bỏ đi các mẫu được phép (allowlist, mỗi mẫu có lý do) rồi không được còn chuỗi bị cấm nào.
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

const SOURCE_FILE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|css|json|md|mdx|sql|html)$/;

/** Chuỗi bị cấm: bảng, cột, đường dẫn route và trang của mô hình lời mời. */
const FORBIDDEN: readonly { token: string; what: string }[] = [
  { token: 'checker_invites', what: 'bảng link soát vé chung' },
  { token: 'event_invitations', what: 'bảng lời mời email vào Sự kiện' },
  { token: 'invited_via', what: 'cột cách vào Sự kiện' },
  { token: 'invited_by', what: 'cột người mời của event_members' },
  { token: 'register-invited', what: 'route đăng ký theo lời mời' },
  { token: 'event-invitations', what: 'route xem trước/nhận lời mời Sự kiện' },
  { token: 'checkin/invites', what: 'route xem trước/nhận link soát vé' },
  { token: 'checker-invite', what: 'route link soát vé chung' },
  { token: '/invitations', what: 'route mời, thu hồi, gửi lại lời mời Sự kiện' },
  { token: '/leave', what: 'route "Rời Sự kiện"' },
  { token: 'loi-moi-su-kien', what: 'trang nhận lời mời Sự kiện' },
  { token: 'loi-moi-ctv', what: 'trang nhận link soát vé' },
  { token: 'invitedVia', what: 'trường cách vào Sự kiện' },
  { token: 'checkerInvite', what: 'tên mã của link soát vé chung' },
  { token: 'eventInvitation', what: 'tên mã của lời mời email vào Sự kiện' },
  { token: 'registerInvited', what: 'tên mã của đăng ký theo lời mời' },
  { token: 'leaveEvent', what: 'tên mã của "Rời Sự kiện"' },
  { token: 'event-access.send-invitation', what: 'queue email lời mời vào Sự kiện' },
  { token: 'event_member.invited', what: 'audit mời vào Sự kiện' },
  { token: 'event_member.joined', what: 'audit nhận lời mời / link' },
  { token: 'event_member.left', what: 'audit "Rời Sự kiện"' },
];

/**
 * Mẫu được phép theo file, kèm lý do. Chỉ cho tên audit lịch sử và chú thích lịch sử trong `audit.ts`, tên queue đã gỡ
 * trong `retired-queues.ts`, và cột
 * `ownership_transfers.invited_by` của chuyển quyền Owner (Story 10.5-a, giữ nguyên theo Story 11.5: chỉ cột cùng tên
 * của `event_members` bị bỏ).
 */
const ALLOWED_BY_FILE: Readonly<Record<string, readonly { pattern: RegExp; reason: string }[]>> = {
  'apps/api/src/platform/audit/audit.ts': [
    {
      pattern: /'(checker_invite|event_invitation)\.[a-z_]+'/g,
      reason: 'tên audit lịch sử: `audit_events` chỉ cho INSERT nên union giữ tên cũ (không mã nào còn ghi)',
    },
    {
      pattern: /'event_member\.(invited|joined|left)'/g,
      reason: 'tên audit lịch sử của lời mời, nhận link và "Rời Sự kiện": union giữ cho dòng cũ (không mã nào còn ghi)',
    },
    {
      pattern: /`(checker_invite|event_invitation)`/g,
      reason: 'chú thích lịch sử: loại đối tượng của dòng audit cũ',
    },
  ],
  'apps/api/src/platform/jobs/retired-queues.ts': [
    {
      pattern: /'event-access\.send-invitation(\.dead-letter)?'/g,
      reason: 'queue đã gỡ: worker xóa queue cũ (kèm job tồn) lúc khởi động',
    },
  ],
  'apps/api/src/modules/organizer/schema.ts': [
    { pattern: /uuid\('invited_by'\)/g, reason: 'cột `ownership_transfers.invited_by` của chuyển quyền Owner' },
  ],
  'apps/api/src/platform/db/grants.ts': [
    {
      pattern: /^\s*'public\.ownership_transfers': \[.*'invited_by'.*\],$/g,
      reason: 'cột bất biến `ownership_transfers.invited_by` của chuyển quyền Owner',
    },
  ],
};

/** Chuỗi bị cấm còn lại trong dòng sau khi bỏ các mẫu được phép của `file`. */
function forbiddenIn(line: string, file = ''): string[] {
  let rest = line;
  for (const { pattern } of ALLOWED_BY_FILE[file] ?? []) rest = rest.replace(pattern, '');
  return FORBIDDEN.filter(({ token }) => rest.includes(token)).map(({ token }) => token);
}

/** Mọi dòng vi phạm trong `source` của `file`, dạng `file:dòng: chuỗi bị cấm | nội dung`. */
function violationsIn(file: string, source: string): string[] {
  return source.split('\n').flatMap((line, index) => {
    const found = forbiddenIn(line, file);
    return found.length > 0 ? [`${file}:${index + 1}: ${found.join(', ')} | ${line.trim()}`] : [];
  });
}

function sourceFiles(): string[] {
  return SCANNED_ROOTS.flatMap((root) =>
    readdirSync(join(repoRoot, root), { recursive: true, encoding: 'utf8', withFileTypes: true })
      .filter((entry) => entry.isFile() && SOURCE_FILE.test(entry.name))
      .map((entry) => relative(repoRoot, join(entry.parentPath, entry.name)).split(sep).join('/')),
  );
}

describe('không còn mô hình lời mời trong nguồn (Story 11.5)', () => {
  it('contracts, api và web không còn bảng, cột, route hay trang của lời mời', () => {
    const files = sourceFiles();
    // Quét đúng chỗ: thấy cả ba gói, kể cả file có allowlist.
    for (const expected of [
      'packages/contracts/src/organizer/event-members.ts',
      'apps/api/src/modules/event-access/schema.ts',
      'apps/api/src/platform/audit/audit.ts',
      'apps/web/lib/organizer/event-members-api.ts',
    ]) {
      expect(files, expected).toContain(expected);
    }
    expect(files.some((file) => file.startsWith('apps/web/app/'))).toBe(true);
    expect(files.some((file) => file.startsWith('apps/web/components/'))).toBe(true);
    expect(files.some((file) => file.startsWith('apps/api/drizzle/'))).toBe(false);

    const offenders = files.flatMap((file) => violationsIn(file, readFileSync(join(repoRoot, file), 'utf8')));
    expect(offenders, 'mô hình lời mời đã gỡ ở Story 11.5: chỉ còn gán Tài khoản Thành viên').toEqual([]);
  });

  it('đối chứng dương: thêm một chuỗi bị cấm vào api thì đỏ, kèm file và dòng', () => {
    const source = [
      "    invitedVia: text('invited_via', { enum: ['email', 'link', 'assigned'] }).notNull(),",
      'dòng sạch, không có gì',
      "@Post('register-invited')",
      "  `${eventPath(o, e)}/invitations/${encodeURIComponent(id)}/revoke`;",
      "export const leaveEventApiPath = (id: string) => `/me/events/${id}/leave`;",
      "router.push('/loi-moi-su-kien#abc');",
      "const page = '/loi-moi-ctv';",
      "  `/orgs/${o}/events/${e}/checker-invite`;",
      "export const P = '/checkin/invites/preview';",
      "export const Q = '/event-invitations/accept';",
      'DELETE FROM checker_invites;',
      'SELECT * FROM event_invitations;',
      "    invitedBy: uuid('invited_by'),",
      'export class CheckerInviteService { checkerInvite = 1; }',
      'await acceptEventInvitation(db, token); const eventInvitation = null;',
      'export async function registerInvited() {}',
      "await boss.send('event-access.send-invitation', {});",
      "action: 'event_member.invited'",
      "action: 'event_member.joined'",
      "action: 'event_member.left'",
    ].join('\n');
    expect(violationsIn('apps/api/src/modules/event-access/vi-du.ts', source)).toEqual([
      "apps/api/src/modules/event-access/vi-du.ts:1: invited_via, invitedVia | invitedVia: text('invited_via', { enum: ['email', 'link', 'assigned'] }).notNull(),",
      "apps/api/src/modules/event-access/vi-du.ts:3: register-invited | @Post('register-invited')",
      'apps/api/src/modules/event-access/vi-du.ts:4: /invitations | `${eventPath(o, e)}/invitations/${encodeURIComponent(id)}/revoke`;',
      'apps/api/src/modules/event-access/vi-du.ts:5: /leave, leaveEvent | export const leaveEventApiPath = (id: string) => `/me/events/${id}/leave`;',
      "apps/api/src/modules/event-access/vi-du.ts:6: loi-moi-su-kien | router.push('/loi-moi-su-kien#abc');",
      "apps/api/src/modules/event-access/vi-du.ts:7: loi-moi-ctv | const page = '/loi-moi-ctv';",
      'apps/api/src/modules/event-access/vi-du.ts:8: checker-invite | `/orgs/${o}/events/${e}/checker-invite`;',
      "apps/api/src/modules/event-access/vi-du.ts:9: checkin/invites | export const P = '/checkin/invites/preview';",
      "apps/api/src/modules/event-access/vi-du.ts:10: event-invitations | export const Q = '/event-invitations/accept';",
      'apps/api/src/modules/event-access/vi-du.ts:11: checker_invites | DELETE FROM checker_invites;',
      'apps/api/src/modules/event-access/vi-du.ts:12: event_invitations | SELECT * FROM event_invitations;',
      "apps/api/src/modules/event-access/vi-du.ts:13: invited_by | invitedBy: uuid('invited_by'),",
      'apps/api/src/modules/event-access/vi-du.ts:14: checkerInvite | export class CheckerInviteService { checkerInvite = 1; }',
      'apps/api/src/modules/event-access/vi-du.ts:15: eventInvitation | await acceptEventInvitation(db, token); const eventInvitation = null;',
      'apps/api/src/modules/event-access/vi-du.ts:16: registerInvited | export async function registerInvited() {}',
      "apps/api/src/modules/event-access/vi-du.ts:17: event-access.send-invitation | await boss.send('event-access.send-invitation', {});",
      "apps/api/src/modules/event-access/vi-du.ts:18: event_member.invited | action: 'event_member.invited'",
      "apps/api/src/modules/event-access/vi-du.ts:19: event_member.joined | action: 'event_member.joined'",
      "apps/api/src/modules/event-access/vi-du.ts:20: event_member.left | action: 'event_member.left'",
    ]);
  });

  it('allowlist chỉ áp ở đúng file của nó và không che vi phạm cùng dòng', () => {
    // Tên audit lịch sử: được ở `audit.ts`, không được ở nơi khác.
    expect(forbiddenIn("  | 'checker_invite.created'", 'apps/api/src/platform/audit/audit.ts')).toEqual([]);
    expect(forbiddenIn("  | 'event_invitation.revoked'", 'apps/api/src/platform/audit/audit.ts')).toEqual([]);
    expect(forbiddenIn("  | 'event_member.left'", 'apps/api/src/platform/audit/audit.ts')).toEqual([]);
    expect(forbiddenIn("action: 'event_member.left',", 'apps/api/src/modules/event-access/event-members.ts')).toEqual([
      'event_member.left',
    ]);
    // Tên queue đã gỡ: chỉ ở `retired-queues.ts`.
    expect(forbiddenIn("  'event-access.send-invitation',", 'apps/api/src/platform/jobs/retired-queues.ts')).toEqual([]);
    expect(forbiddenIn("  'event-access.send-invitation',", 'packages/contracts/src/jobs.ts')).toEqual([
      'event-access.send-invitation',
    ]);
    expect(forbiddenIn("action: 'event_invitation.revoked', -- event_invitations", 'apps/api/src/platform/audit/audit.ts')).toEqual([
      'event_invitations',
    ]);
    // Cột `invited_by` của chuyển quyền Owner: chỉ đúng khai báo ở `organizer/schema.ts` và dòng grant của bảng đó.
    expect(forbiddenIn("    invitedBy: uuid('invited_by').notNull(),", 'apps/api/src/modules/organizer/schema.ts')).toEqual([]);
    expect(forbiddenIn("    invitedBy: uuid('invited_by').notNull(),", 'apps/api/src/modules/event-access/schema.ts')).toEqual([
      'invited_by',
    ]);
    expect(
      forbiddenIn(
        "  'public.ownership_transfers': ['id', 'organization_id', 'email', 'expires_at', 'invited_by', 'created_at'],",
        'apps/api/src/platform/db/grants.ts',
      ),
    ).toEqual([]);
    expect(forbiddenIn("    'invited_by',", 'apps/api/src/platform/db/grants.ts')).toEqual(['invited_by']);
  });
});
