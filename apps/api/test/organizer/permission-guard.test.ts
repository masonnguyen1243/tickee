import { randomUUID } from 'node:crypto';
import { Controller, Get } from '@nestjs/common';
import { ErrorResponse, Permission } from '@tickee/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RequirePermission } from '../../src/platform/access/index.js';
import { createHarness, newEmail, signIn, signUp, type Harness } from '../identity/harness.js';
import { EventsTestController, OwnerOnlyTestController } from './test-controllers.js';
import { addEventMember, MANAGER, signUpMember } from '../support/event-members.js';
import { createOrg } from './org-fixtures.js';

/** Cấu hình sai: `@RequirePermission` trên route không có `:orgId`. */
@Controller('test-missing-org-param')
class MissingOrgParamController {
  @Get()
  @RequirePermission(Permission.ORG_READ)
  get(): string {
    return 'không được tới đây';
  }
}

let h: Harness;
let owner: Awaited<ReturnType<typeof signUp>>;
/** Thành viên Sự kiện bộ `manager` của một Sự kiện trong BTC (thay vai Admin cũ, Story 10.1). */
let member: { cookie: string; userId: string };
let eventId: string;
let outsider: Awaited<ReturnType<typeof signUp>>;
let orgId: string;

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;

beforeAll(async () => {
  h = await createHarness({}, { controllers: [OwnerOnlyTestController, EventsTestController, MissingOrgParamController] });
  owner = await signUp(h);
  outsider = await signUp(h);
  const res = await createOrg(h, owner, { name: 'BTC kiểm guard' });
  orgId = res.id;
  eventId = (
    await h.http
      .post(`/v1/orgs/${orgId}/events`)
      .set('cookie', owner.cookie)
      .send({
        name: 'Sự kiện kiểm guard',
        startsAt: '2099-11-16T07:00:00+07:00',
        endsAt: '2099-11-16T17:00:00+07:00',
        refundPolicy: 'Không hoàn vé.',
      })
      .expect(201)
  ).body.id as string;
  // Story 11.1: chỉ Tài khoản Thành viên có quyền qua `event_members`; dòng chèn trực tiếp.
  member = await signUpMember(h, orgId);
  await addEventMember(h, { eventId, userId: member.userId, permissions: MANAGER });
});
afterAll(async () => {
  await h.close();
});

describe('PermissionGuard', () => {
  it('Owner qua route chỉ Owner; ctx đúng dạng', async () => {
    const res = await h.http.get(`/v1/orgs/${orgId}/test-owner-only`).set('cookie', owner.cookie).expect(200);
    expect(res.body).toEqual({
      userId: owner.userId,
      organizationId: orgId,
      isOwner: true,
      eventPermissions: {},
    });
  });

  it('Thành viên Sự kiện manager gọi route chỉ Owner → 403 FORBIDDEN_ROLE', async () => {
    const res = await h.http.get(`/v1/orgs/${orgId}/test-owner-only`).set('cookie', member.cookie);
    expect(res.status).toBe(403);
    expect(errorOf(res.body).code).toBe('FORBIDDEN_ROLE');

    const post = await h.http.post(`/v1/orgs/${orgId}/test-owner-only/items/${randomUUID()}`).set('cookie', member.cookie);
    expect(post.status).toBe(403);
    expect(errorOf(post.body).code).toBe('FORBIDDEN_ROLE');
  });

  it('quyền chỉ Owner thật (`token_alert.manage`, Story 4.5-b): Thành viên Sự kiện → 403 FORBIDDEN_ROLE trước khi đọc body', async () => {
    const res = await h.http
      .put(`/v1/orgs/${orgId}/token/alert-threshold`)
      .set('cookie', member.cookie)
      .send({ threshold: 500 });
    expect(res.status).toBe(403);
    expect(errorOf(res.body).code).toBe('FORBIDDEN_ROLE');
    const invalid = await h.http.put(`/v1/orgs/${orgId}/token/alert-threshold`).set('cookie', member.cookie).send({});
    expect(errorOf(invalid.body).code).toBe('FORBIDDEN_ROLE');
  });

  it('Thành viên Sự kiện qua route gộp (quyền cấp Sự kiện), ctx mang tập quyền theo Sự kiện; GET /v1/orgs/:orgId chỉ Owner (vai owner)', async () => {
    const res = await h.http.get(`/v1/orgs/${orgId}/test-events`).set('cookie', member.cookie).expect(200);
    expect(res.body).toEqual({
      userId: member.userId,
      organizationId: orgId,
      isOwner: false,
      eventPermissions: { [eventId]: MANAGER },
      // Story 11.4: mốc hết quyền theo Sự kiện (Map, ra JSON là `{}`).
      eventAccessEndsAt: {},
    });
    const forbidden = await h.http.get(`/v1/orgs/${orgId}`).set('cookie', member.cookie);
    expect(forbidden.status).toBe(403);
    // Story 11.1: `MemberAccountGuard` chặn trước `PermissionGuard` (route ngoài danh sách), không kèm `details`.
    expect(errorOf(forbidden.body).code).toBe('FORBIDDEN_ROLE');
    const org = await h.http.get(`/v1/orgs/${orgId}`).set('cookie', owner.cookie).expect(200);
    expect(org.body).toMatchObject({ id: orgId, role: 'owner' });
  });

  it.each([
    ['không phải thành viên', () => orgId],
    ['BTC không tồn tại', () => randomUUID()],
    ['orgId sai dạng', () => 'khong-phai-uuid'],
    ['orgId gần giống uuid', () => `${orgId}x`],
  ])('%s → 403 NOT_A_MEMBER', async (_label, target) => {
    for (const path of [`/v1/orgs/${target()}`, `/v1/orgs/${target()}/test-owner-only`, `/v1/orgs/${target()}/test-events`]) {
      const res = await h.http.get(path).set('cookie', outsider.cookie);
      expect(res.status, path).toBe(403);
      expect(errorOf(res.body).code, path).toBe('NOT_A_MEMBER');
    }
  });

  it('@RequirePermission trên route không có :orgId → 500 (lỗi cấu hình), không lặng lẽ trả NOT_A_MEMBER', async () => {
    const res = await h.http.get('/v1/test-missing-org-param').set('cookie', owner.cookie);
    expect(res.status).toBe(500);
    expect(errorOf(res.body).code).toBe('INTERNAL_ERROR');
  });

  it('orgId chữ hoa vẫn là cùng BTC', async () => {
    const res = await h.http.get(`/v1/orgs/${orgId.toUpperCase()}`).set('cookie', owner.cookie).expect(200);
    expect(res.body.id).toBe(orgId);
  });

  it('chưa đăng nhập → 401 UNAUTHENTICATED (guard session chạy trước)', async () => {
    const res = await h.http.get(`/v1/orgs/${orgId}/test-owner-only`);
    expect(res.status).toBe(401);
    expect(errorOf(res.body).code).toBe('UNAUTHENTICATED');
  });

  it('chưa đồng ý NĐ 13 → 403 CONSENT_REQUIRED (guard đồng ý chạy trước guard quyền)', async () => {
    // Tài khoản mới tạo chưa đồng ý NĐ 13; `signIn` đăng nhập bằng mật khẩu nhưng không gọi consent.
    const cookie = await signIn(h, newEmail());
    const res = await h.http.get(`/v1/orgs/${orgId}`).set('cookie', cookie);
    expect(res.status).toBe(403);
    expect(errorOf(res.body).code).toBe('CONSENT_REQUIRED');
  });
});
