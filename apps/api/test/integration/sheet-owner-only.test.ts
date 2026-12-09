import { JobQueue } from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { revokeNonOwnerSheetGrants } from '../../src/modules/integration/index.js';
import { BOSS } from '../../src/platform/jobs/index.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { createDraftEvent, createOrg } from '../organizer/org-fixtures.js';
import { signUpEventMember } from '../support/event-members.js';
import { prepareSheetQueues, sheetsSecretBox } from './sheet-fixtures.js';

/*
 * Story 11.1 (AD-23, AD-30): job một lần `integration.revoke-non-owner-sheet-grants` — Google Sheets chỉ Owner kết nối.
 * Mọi kết nối chưa `auth_revoked` do người không phải Owner hiện tại cấp chuyển `auth_revoked` (`grantor_removed`) trong
 * cùng UPDATE ghi đè refresh token bằng ciphertext của chuỗi rỗng; kết nối do Owner cấp giữ nguyên; kết nối đã
 * `auth_revoked` giữ mã và mốc; chạy lại không đổi gì. Kết nối ghi thẳng DB (như dữ liệu trước Story 11.1).
 */

let h: Harness;
let boss: PgBoss;

beforeAll(async () => {
  h = await createHarness();
  boss = h.app.get<PgBoss>(BOSS);
  await prepareSheetQueues(h);
});
afterAll(async () => {
  await h.close();
});

interface Row {
  id: string;
  status: string;
  last_error_code: string | null;
  auth_revoked_at: Date | null;
  refresh_token: string;
}

async function insertConnection(
  orgId: string,
  eventId: string,
  grantedBy: string,
  revoked = false,
): Promise<string> {
  const { rows } = await h.db.pool.query<{ id: string }>(
    `INSERT INTO sheet_connections (organization_id, event_id, granted_by_user_id, status, refresh_token, last_error_code,
                                    auth_revoked_at)
     VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $4 = 'auth_revoked' THEN now() - interval '1 day' END)
     RETURNING id`,
    [
      orgId,
      eventId,
      grantedBy,
      revoked ? 'auth_revoked' : 'active',
      sheetsSecretBox.seal('1//refresh-token-that'),
      revoked ? 'invalid_grant' : null,
    ],
  );
  return rows[0]!.id;
}

async function rowOf(id: string): Promise<Row> {
  const { rows } = await h.db.pool.query<Row>(
    'SELECT id, status, last_error_code, auth_revoked_at, refresh_token FROM sheet_connections WHERE id = $1',
    [id],
  );
  return rows[0]!;
}

describe('revokeNonOwnerSheetGrants', () => {
  it('kết nối do Thành viên cấp → auth_revoked grantor_removed, token rỗng, một job email; kết nối của Owner, kết nối đã auth_revoked giữ nguyên; chạy lại vô hại', async () => {
    const owner = await signUp(h);
    const orgId = (await createOrg(h, owner)).id;
    const [ownerEvent, memberEvent, tickeeEvent, revokedEvent] = await Promise.all(
      Array.from({ length: 4 }, () => createDraftEvent(h, orgId, owner)),
    );
    const member = await signUpEventMember(h, memberEvent!);
    const tickee = await signUp(h);
    const byOwner = await insertConnection(orgId, ownerEvent!, owner.userId);
    const byMember = await insertConnection(orgId, memberEvent!, member.userId);
    const byTickee = await insertConnection(orgId, tickeeEvent!, tickee.userId);
    const alreadyRevoked = await insertConnection(orgId, revokedEvent!, member.userId, true);
    const ownerBefore = await rowOf(byOwner);
    const revokedBefore = await rowOf(alreadyRevoked);

    const blank = sheetsSecretBox.seal('');
    const revoked = await revokeNonOwnerSheetGrants(h.db, boss, blank);
    expect(revoked).toEqual(expect.arrayContaining([byMember, byTickee]));
    expect(revoked).not.toContain(byOwner);
    expect(revoked).not.toContain(alreadyRevoked);

    for (const id of [byMember, byTickee]) {
      const row = await rowOf(id);
      expect(row).toMatchObject({ status: 'auth_revoked', last_error_code: 'grantor_removed' });
      expect(row.auth_revoked_at).toBeInstanceOf(Date);
      // Refresh token bị xóa trắng (ciphertext của chuỗi rỗng, vẫn qua CHECK dạng `v<k>:`).
      expect(row.refresh_token).toBe(blank);
      expect(sheetsSecretBox.open(row.refresh_token)).toBe('');
      const { rows: jobs } = await h.db.pool.query(
        `SELECT 1 FROM pgboss.job WHERE name = $1 AND data->>'connectionId' = $2`,
        [JobQueue.INTEGRATION_SHEETS_AUTH_REVOKED_EMAIL, id],
      );
      expect(jobs).toHaveLength(1);
    }
    expect(await rowOf(byOwner)).toEqual(ownerBefore);
    expect(await rowOf(alreadyRevoked)).toEqual(revokedBefore);

    // Chạy lại: không đổi gì ở BTC này.
    const afterFirst = await Promise.all([byOwner, byMember, byTickee, alreadyRevoked].map(rowOf));
    const again = await revokeNonOwnerSheetGrants(h.db, boss, sheetsSecretBox.seal(''));
    for (const id of [byOwner, byMember, byTickee, alreadyRevoked]) expect(again).not.toContain(id);
    expect(await Promise.all([byOwner, byMember, byTickee, alreadyRevoked].map(rowOf))).toEqual(afterFirst);
  });
});
