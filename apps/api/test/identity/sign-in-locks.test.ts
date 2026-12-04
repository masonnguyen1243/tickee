import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SignInRateLimiter, SIGN_IN_LIMITS } from '../../src/modules/identity/sign-in-rate-limit.js';
import { createHarness, type Harness } from './harness.js';

/*
 * Khóa đăng nhập (bảng `sign_in_locks`): khóa là dòng riêng, KHÔNG viết lại `created_at` của các lượt thử. Gọi thẳng
 * `SignInRateLimiter` để dựng được trạng thái (số lượt thử cũ, IP chéo) mà HTTP khó dựng.
 */

let h: Harness;
let limiter: SignInRateLimiter;

beforeAll(async () => {
  h = await createHarness();
  limiter = h.app.get(SignInRateLimiter);
});
afterAll(async () => {
  await h.close();
});

const uid = (): string => randomUUID();

/** Ghi sẵn `n` lượt thử của (identifier, ip), `ageSeconds` giây trước. */
async function seed(identifier: string, ip: string, n: number, ageSeconds = 0): Promise<void> {
  await h.db.pool.query(
    `INSERT INTO sign_in_attempts (identifier_hmac, ip_hmac, created_at)
     SELECT $1, $2, now() - make_interval(secs => $3) FROM generate_series(1, $4)`,
    [limiter.identifierHmac(identifier), limiter.ipHmac(ip), ageSeconds, n],
  );
}

describe('sign_in_locks', () => {
  it('lần thứ 5 của một identifier ghi một dòng khóa ~15 phút; lượt thứ 6 bị chặn, không ghi thêm lượt thử', async () => {
    const id = `email:${uid()}`;
    for (let i = 0; i < SIGN_IN_LIMITS.perIdentifier; i++) await limiter.reserve({ identifier: id, ip: `ip-${uid()}` });
    const { rows } = await h.db.pool.query<{ secs: number }>(
      `SELECT extract(epoch FROM locked_until - now())::float AS secs FROM sign_in_locks WHERE key_hmac = $1`,
      [limiter.identifierHmac(id)],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.secs).toBeGreaterThan(14 * 60);
    expect(rows[0]!.secs).toBeLessThanOrEqual(15 * 60);
    await expect(limiter.reserve({ identifier: id, ip: `ip-${uid()}` })).rejects.toMatchObject({ code: 'SIGN_IN_LOCKED' });
    const { rows: n } = await h.db.pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM sign_in_attempts WHERE identifier_hmac = $1`,
      [limiter.identifierHmac(id)],
    );
    expect(Number(n[0]!.n)).toBe(SIGN_IN_LIMITS.perIdentifier);
  });

  it('khóa IP của A không viết lại cửa sổ của identifier B cùng IP', async () => {
    const [a, b, x, z] = [`email:${uid()}`, `email:${uid()}`, `ip-${uid()}`, `ip-${uid()}`];
    await seed(b, x, 4, 14 * 60); // B: 4 lượt cách đây 14 phút, sắp ra khỏi cửa sổ
    await seed(`email:${uid()}`, x, SIGN_IN_LIMITS.perIp - 5); // IP X: 25 lượt của người khác (tổng 29)
    await limiter.reserve({ identifier: a, ip: x }); // lượt thứ 30 của IP X: khóa IP
    const { rows } = await h.db.pool.query<{ age: number }>(
      `SELECT extract(epoch FROM now() - min(created_at))::float AS age FROM sign_in_attempts WHERE identifier_hmac = $1`,
      [limiter.identifierHmac(b)],
    );
    expect(rows[0]!.age).toBeGreaterThan(13 * 60);
    const { rows: locks } = await h.db.pool.query(`SELECT 1 FROM sign_in_locks WHERE key_hmac = $1`, [limiter.identifierHmac(b)]);
    expect(locks).toHaveLength(0);
    // Từ IP khác, B chưa bị khóa.
    await limiter.reserve({ identifier: b, ip: z });
  });

  it('đồng thời chéo (A,X) và (B,Y), mỗi bên đều chạm ngưỡng cả identifier lẫn IP: không deadlock', async () => {
    for (let i = 0; i < 40; i++) {
      const [a, b, x, y] = [`email:${uid()}`, `email:${uid()}`, `ip-${uid()}`, `ip-${uid()}`];
      await seed(a, y, SIGN_IN_LIMITS.perIdentifier - 1);
      await seed(b, x, SIGN_IN_LIMITS.perIdentifier - 1);
      await seed(`email:${uid()}`, x, SIGN_IN_LIMITS.perIp - SIGN_IN_LIMITS.perIdentifier);
      await seed(`email:${uid()}`, y, SIGN_IN_LIMITS.perIp - SIGN_IN_LIMITS.perIdentifier);
      const results = await Promise.allSettled([limiter.reserve({ identifier: a, ip: x }), limiter.reserve({ identifier: b, ip: y })]);
      for (const r of results) expect(r.status, JSON.stringify(r)).toBe('fulfilled');
    }
  });
});
