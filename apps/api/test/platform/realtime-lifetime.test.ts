import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Controller, Get, Inject, Param, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Public } from '../../src/platform/http/index.js';
import { REALTIME_OPTIONS, RealtimeHub, realtime } from '../../src/platform/realtime/index.js';
import { databaseUrl } from '../helpers.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { createDraftEvent, createOrg } from '../organizer/org-fixtures.js';
import { MANAGER, SCANNER, signUpEventMember } from '../support/event-members.js';
import { inviteOwnershipTransferWithToken } from '../support/ownership-transfers.js';
import { listen, openSse, sleep, type SseClient } from './sse-client.js';

/*
 * Story 11.1 (AD-17): stream SSE tự đóng — hết trần đời (15 phút + ngẫu nhiên ≤ 60 giây; test rút còn `LIFETIME_MS`, không
 * ngẫu nhiên), tới `validUntil` của người đăng ký, hay khi nhận tín hiệu nội bộ `access_changed` của người đó (khớp
 * `eventId` khi có). `access_changed` không bao giờ đẩy ra client. Cuối file: thu hồi Thành viên qua HTTP đóng stream
 * `/orgs/:orgId/live` của người đó.
 */

const LIFETIME_MS = 3_000;

/** Stream thử có người đăng ký giả lập (không cần phiên): `?user=&org=&event=&validInMs=`. */
@Public()
@Controller('test-realtime-lifetime')
class LifetimeProbeController {
  constructor(@Inject(RealtimeHub) private readonly hub: RealtimeHub) {}

  @Get('anonymous/:id')
  anonymous(@Param('id') id: string, @Req() req: Request, @Res() res: Response): void {
    this.hub.open(req, res, (signal) => signal.id === id);
  }

  @Get('subscriber')
  subscriber(
    @Query('user') userId: string,
    @Query('org') organizationId: string,
    @Query('event') eventId: string | undefined,
    @Query('validInMs') validInMs: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ): void {
    this.hub.open(req, res, () => true, {
      userId,
      organizationId,
      sessionId: randomUUID(),
      ...(eventId ? { eventId } : {}),
      validUntil: validInMs ? new Date(Date.now() + Number(validInMs)) : null,
    });
  }
}

let h: Harness;
let http: Awaited<ReturnType<typeof listen>>;
const streams: SseClient[] = [];

beforeAll(async () => {
  h = await createHarness(
    {},
    {
      controllers: [LifetimeProbeController],
      overrides: [
        {
          provide: REALTIME_OPTIONS,
          useValue: {
            connectionString: databaseUrl(),
            applicationName: `tickee-realtime-lifetime-${randomUUID().slice(0, 8)}`,
            heartbeatMs: 10_000,
            maxLifetimeMs: LIFETIME_MS,
            lifetimeJitterMs: 0,
          },
        },
      ],
    },
  );
  http = await listen(h.app);
  // Hub `LISTEN` sẵn sàng trước khi phát tín hiệu.
  const hub = h.app.get(RealtimeHub);
  for (let i = 0; i < 50 && !hub.isReady(); i++) await sleep(50);
});
afterAll(async () => {
  for (const s of streams) s.close();
  await http.close();
  await h.close();
});

async function open(path: string, headers: Record<string, string> = {}): Promise<SseClient> {
  const s = await openSse(http.baseUrl, path, headers);
  streams.push(s);
  return s;
}

const subscriberPath = (q: { user: string; org: string; event?: string; validInMs?: number }) =>
  `/v1/test-realtime-lifetime/subscriber?${new URLSearchParams(
    Object.entries(q)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, String(v)]),
  ).toString()}`;

/** Stream đóng trong `withinMs` (resolve `true`), hay vẫn mở (`false`). */
const endsWithin = (s: SseClient, withinMs: number) =>
  Promise.race([s.ended.then(() => true), sleep(withinMs).then(() => false)]);

describe('trần đời và validUntil', () => {
  it('stream công khai (không người đăng ký) đóng khi hết trần đời', async () => {
    const started = Date.now();
    const s = await open(`/v1/test-realtime-lifetime/anonymous/${randomUUID()}`);
    expect(s.status).toBe(200);
    expect(await endsWithin(s, LIFETIME_MS + 2_000)).toBe(true);
    expect(Date.now() - started).toBeGreaterThanOrEqual(LIFETIME_MS - 100);
  });

  it('stream đóng ở validUntil khi mốc đó tới trước trần đời', async () => {
    const started = Date.now();
    const s = await open(subscriberPath({ user: randomUUID(), org: randomUUID(), validInMs: 400 }));
    expect(await endsWithin(s, 2_000)).toBe(true);
    expect(Date.now() - started).toBeLessThan(LIFETIME_MS);
  });
});

describe('access_changed', () => {
  it('đóng mọi stream của người đó (khớp eventId khi có); stream người khác, Sự kiện khác vẫn mở; không đẩy ra client', async () => {
    const [user, other, org, eventA, eventB] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const orgLevel = await open(subscriberPath({ user, org }));
    const onA = await open(subscriberPath({ user, org, event: eventA }));
    const onB = await open(subscriberPath({ user, org, event: eventB }));
    const someoneElse = await open(subscriberPath({ user: other, org, event: eventA }));

    await h.db.transaction((tx) => realtime.accessChanged(tx, { userId: user, organizationId: org, eventId: eventA }));
    expect(await endsWithin(onA, 1_500)).toBe(true);
    expect(await endsWithin(orgLevel, 500)).toBe(true);
    expect(onB.isEnded()).toBe(false);
    expect(someoneElse.isEnded()).toBe(false);
    expect(onA.messages).toHaveLength(0);
    expect(someoneElse.messages).toHaveLength(0);

    // Không có eventId: đóng mọi stream của người đó ở BTC đó; stream của cùng người ở BTC khác vẫn mở.
    const otherOrg = await open(subscriberPath({ user, org: randomUUID() }));
    await h.db.transaction((tx) => realtime.accessChanged(tx, { userId: user, organizationId: org }));
    expect(await endsWithin(onB, 1_500)).toBe(true);
    expect(someoneElse.isEnded()).toBe(false);
    expect(await endsWithin(otherOrg, 500)).toBe(false);
  });

  it('rollback thì không đóng gì', async () => {
    const [user, org] = [randomUUID(), randomUUID()];
    const s = await open(subscriberPath({ user, org }));
    await h.db
      .transaction(async (tx) => {
        await realtime.accessChanged(tx, { userId: user, organizationId: org });
        throw new Error('rollback');
      })
      .catch(() => undefined);
    expect(await endsWithin(s, 500)).toBe(false);
  });

  it('Owner thu hồi Thành viên Sự kiện → stream /orgs/:orgId/live của Thành viên đóng', async () => {
    const owner = await signUp(h);
    const orgId = (await createOrg(h, owner)).id;
    const eventId = await createDraftEvent(h, orgId, owner);
    const member = await signUpEventMember(h, eventId);
    const s = await open(`/v1/orgs/${orgId}/live`, { cookie: member.cookie });
    expect(s.status).toBe(200);
    await h.http
      .post(`/v1/orgs/${orgId}/events/${eventId}/members/${member.memberId}/revoke`)
      .set('cookie', owner.cookie)
      .expect(204);
    expect(await endsWithin(s, 1_500)).toBe(true);
    // Mở lại: guard trả 403 (đã bị thu hồi).
    const reopened = await open(`/v1/orgs/${orgId}/live`, { cookie: member.cookie });
    expect(reopened.status).toBe(403);
  });

  /** BTC, Sự kiện và Thành viên Sự kiện (bộ `manager`) đã đăng nhập; stream `/orgs/:orgId/live` của Thành viên đang mở. */
  async function memberWithStream() {
    const owner = await signUp(h);
    const orgId = (await createOrg(h, owner)).id;
    const eventId = await createDraftEvent(h, orgId, owner);
    const member = await signUpEventMember(h, eventId, MANAGER);
    const s = await open(`/v1/orgs/${orgId}/live`, { cookie: member.cookie });
    expect(s.status).toBe(200);
    return { owner, orgId, eventId, member, s };
  }

  it('Owner sửa quyền Thành viên Sự kiện → stream của Thành viên đóng', async () => {
    const { owner, orgId, eventId, member, s } = await memberWithStream();
    await h.http
      .patch(`/v1/orgs/${orgId}/events/${eventId}/members/${member.memberId}`)
      .set('cookie', owner.cookie)
      .send({ permissions: SCANNER })
      .expect((res) => expect(res.status).toBeLessThan(300));
    expect(await endsWithin(s, 1_500)).toBe(true);
  });

  it('Owner khôi phục Thành viên Sự kiện → stream đang mở của Thành viên đóng', async () => {
    const { owner, orgId, eventId, member } = await memberWithStream();
    const base = `/v1/orgs/${orgId}/events/${eventId}/members/${member.memberId}`;
    // Stream mở trên một Sự kiện khác còn quyền (stream cấp BTC), rồi thu hồi và khôi phục ở Sự kiện này.
    const other = await createDraftEvent(h, orgId, owner);
    await h.db.pool.query(
      `INSERT INTO event_members (organization_id, event_id, user_id, permissions, status, invited_via)
       VALUES ($1, $2, $3, $4::text[], 'active', 'email')`,
      [orgId, other, member.userId, MANAGER],
    );
    await h.http.post(`${base}/revoke`).set('cookie', owner.cookie).expect(204);
    const s = await open(`/v1/orgs/${orgId}/live`, { cookie: member.cookie });
    expect(s.status).toBe(200);
    await h.http.post(`${base}/restore`).set('cookie', owner.cookie).expect((res) => expect(res.status).toBeLessThan(300));
    expect(await endsWithin(s, 1_500)).toBe(true);
  });

  it('nhận quyền Owner → stream /orgs/:orgId/live của Owner cũ đóng', async () => {
    const owner = await signUp(h);
    const organizationName = `BTC chuyển ${randomUUID().slice(0, 6)}`;
    const orgId = (await createOrg(h, owner, { name: organizationName })).id;
    const invitee = await signUp(h);
    const { token } = await inviteOwnershipTransferWithToken(h, { orgId, organizationName, owner, email: invitee.email });
    const s = await open(`/v1/orgs/${orgId}/live`, { cookie: owner.cookie });
    expect(s.status).toBe(200);
    await h.http.post('/v1/ownership-transfers/accept').set('cookie', invitee.cookie).send({ token }).expect(200);
    expect(await endsWithin(s, 1_500)).toBe(true);
  });
});
