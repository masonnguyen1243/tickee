import { createHash, randomUUID } from 'node:crypto';
import { Controller, Get, Inject } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import {
  DASHBOARD_EVENT_PERMISSIONS,
  ErrorResponse,
  EventList,
  EventSaleStatusList,
  IDEMPOTENCY_KEY_HEADER,
  MEMBER_ACCOUNT_ROUTES,
  Permission,
  REAUTH_HEADER,
  REVIEW_ACTIONS,
  StatusNoticeList,
} from '@tickee/contracts';
import { and } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { events } from '../../src/modules/event/schema.js';
import { Access, eventScope, orgScope, RequirePermission, type AccessContext } from '../../src/platform/access/index.js';
import { DATABASE, type Database } from '../../src/platform/db/index.js';
import { Public } from '../../src/platform/http/index.js';
import { createHarness, reauthToken, signUp, type Harness } from '../identity/harness.js';
import { listen, openSse } from '../platform/sse-client.js';
import { addEventMember, MANAGER, SCANNER, signUpEventMember, signUpMember } from '../support/event-members.js';
import {
  CHECKIN_EVENT_ROUTE,
  discoverRoutes,
  guardBranchOf,
  ORG_ROUTE,
  PERMISSION_ROUTE_PREFIXES,
  type DiscoveredRoute,
} from './routes.js';
import { EventsTestController, OwnerOnlyTestController } from './test-controllers.js';
import { createOrg } from './org-fixtures.js';

/*
 * Bộ test cách ly (AD-27): tự tìm mọi route có `@RequirePermission` rồi gọi chéo BTC bằng cookie Owner BTC A trên
 * id BTC B. Route BTC (`/v1/orgs/:orgId/…`) thay `:orgId`; route CTV (`/v1/checkin/events/:eventId/…`, Story 5.2) thay
 * `:eventId` bằng Sự kiện của BTC B. Route của story sau tự rơi vào đây mà không phải sửa test.
 *
 * Story 10.1 thêm hai lượt cách ly theo Sự kiện (describe "cách ly theo Sự kiện"): Thành viên `manager` của Sự kiện A gọi
 * mọi route có `:eventId` với Sự kiện khác cùng BTC và mọi route danh sách gộp; và gọi mọi route quyền cấp BTC.
 */

/**
 * Route SSE (quy ước đường `…/live`, AD-17): trên chính BTC của người gọi, route mở được mà không cần id nào khác (vd.
 * stream cấp BTC, Story 4.2-b) sống mãi, supertest chờ hết body sẽ treo. Test đối chứng bỏ qua mọi route `…/live`; ca riêng
 * mở bằng client SSE thật rồi đóng. Gọi chéo BTC vẫn chạy ở cả hai (guard trả 403 JSON trước khi mở stream).
 */
const isStreamRoute = (route: DiscoveredRoute) => route.method === 'GET' && route.path.endsWith('/live');

/** Route quản lý Thành viên Sự kiện (Story 10.2), dưới `/v1/orgs/:orgId/events/:eventId`. */
const EVENT_MEMBER_ROUTES = [
  ['GET', '/members'],
  // Story 11.3: gán Tài khoản Thành viên.
  ['POST', '/members'],
  ['POST', '/invitations'],
  ['POST', '/invitations/:invitationId/revoke'],
  // Story 10.5-c: "Gửi lại" email của một lời mời đang chờ.
  ['POST', '/invitations/:invitationId/resend'],
  ['PATCH', '/members/:memberId'],
  ['POST', '/members/:memberId/revoke'],
  ['POST', '/members/:memberId/restore'],
] as const;

let h: Harness;
let routes: DiscoveredRoute[];
let ownerA: Awaited<ReturnType<typeof signUp>>;
let orgA: string;
let orgB: string;
let eventA: string;
let eventB: string;

const draft = {
  name: 'Sự kiện kiểm cách ly',
  startsAt: '2099-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  refundPolicy: 'Không hoàn vé.',
};

beforeAll(async () => {
  h = await createHarness({}, { imports: [DiscoveryModule], controllers: [OwnerOnlyTestController, EventsTestController, LeakyAggregateTestController] });
  routes = discoverRoutes(h.app);
  ownerA = await signUp(h);
  const ownerB = await signUp(h);
  orgA = (await createOrg(h, ownerA, { name: 'BTC A' })).id;
  orgB = (await createOrg(h, ownerB, { name: 'BTC B' })).id;
  eventA = (await h.http.post(`/v1/orgs/${orgA}/events`).set('cookie', ownerA.cookie).send(draft).expect(201)).body.id;
  eventB = (await h.http.post(`/v1/orgs/${orgB}/events`).set('cookie', ownerB.cookie).send(draft).expect(201)).body.id;
});
afterAll(async () => {
  await h.close();
});

/** `:orgId` và (nếu cho) `:eventId` là id cho trước; tham số khác (và `:eventId` khi không cho) ngẫu nhiên. */
const fill = (path: string, orgId: string, eventId?: string) =>
  path
    .replace(/:orgId\b/g, orgId)
    .replace(/:eventId\b/g, () => eventId ?? randomUUID())
    .replace(/:[A-Za-z0-9_]+/g, () => randomUUID());

/** Route CTV: `:eventId` là Sự kiện cho trước, tham số khác ngẫu nhiên. */
const fillEvent = (path: string, eventId: string) =>
  path.replace(/:eventId\b/g, eventId).replace(/:[A-Za-z0-9_]+/g, () => randomUUID());

function request(route: DiscoveredRoute, path: string, cookie: string) {
  const method = route.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
  const req = h.http[method](path).set('cookie', cookie);
  return method === 'get' || method === 'delete' ? req : req.send({});
}

const call = (route: DiscoveredRoute, orgId: string, cookie: string, eventId?: string) =>
  request(route, fill(route.path, orgId, eventId), cookie);

/** Route BTC có `@RequirePermission` (phần thay `:orgId`). */
const orgRoutes = () => routes.filter((r) => r.permission && ORG_ROUTE.test(r.path));

const label = (r: DiscoveredRoute) => `${r.method} ${r.path} (${r.handler})`;

describe('cách ly BTC', () => {
  it('duyệt được route BTC thật và route test', () => {
    const guarded = routes.filter((r) => r.permission).map((r) => `${r.method} ${r.path}`);
    expect(guarded).toContain('GET /v1/orgs/:orgId');
    // Story 2.4: route thành viên tự rơi vào bộ cách ly. Story 10.1 gỡ lời mời Admin, xóa Admin và chuyển quyền Owner.
    expect(guarded).toContain('GET /v1/orgs/:orgId/members');
    for (const removed of [
      'POST /v1/orgs/:orgId/invitations',
      'DELETE /v1/orgs/:orgId/invitations/:invitationId',
      'DELETE /v1/orgs/:orgId/members/:memberId',
      'POST /v1/orgs/:orgId/members/:memberId/ownership-transfer',
    ]) {
      expect(guarded).not.toContain(removed);
    }
    // Story 10.5-a: chuyển quyền Owner theo email (flows; chỉ Owner). Đường cũ ở trên và `/v1/org-invitations/*` vẫn cấm.
    for (const added of [
      'GET /v1/orgs/:orgId/ownership-transfer',
      'POST /v1/orgs/:orgId/ownership-transfer',
      'POST /v1/orgs/:orgId/ownership-transfer/cancel',
    ]) {
      expect(guarded).toContain(added);
      const [method, path] = added.split(' ') as [string, string];
      expect(routes.find((r) => r.method === method && r.path === path)?.permission, added).toBe(Permission.MEMBERS_MANAGE);
    }
    expect(routes.filter((r) => r.path.startsWith('/v1/org-invitations')).map((r) => `${r.method} ${r.path}`)).toEqual([]);
    // Story 10.5-c: ba route mới, đều `members.manage` (chỉ Owner): bảng "ai đang ở Sự kiện nào" và hai route "Gửi lại".
    for (const added of [
      'GET /v1/orgs/:orgId/event-members',
      'POST /v1/orgs/:orgId/events/:eventId/invitations/:invitationId/resend',
      'POST /v1/orgs/:orgId/ownership-transfer/:transferId/resend',
    ]) {
      expect(guarded).toContain(added);
      const [method, path] = added.split(' ') as [string, string];
      const route = routes.find((r) => r.method === method && r.path === path)!;
      expect(route.permission, added).toBe(Permission.MEMBERS_MANAGE);
      expect(guardBranchOf(route), added).toBe('organization');
    }
    // Story 2.5: thông báo trạng thái của `reporting`.
    expect(guarded).toContain('GET /v1/orgs/:orgId/notices');
    // Story 2.6: tài khoản nhận tiền (chỉ Owner).
    expect(guarded).toContain('GET /v1/orgs/:orgId/payout-account');
    expect(guarded).toContain('POST /v1/orgs/:orgId/payout-account/credential');
    // Đợt 2 Task 5: liên kết ngân hàng qua Bank Link (chỉ Owner).
    expect(guarded).toContain('POST /v1/orgs/:orgId/payout-account/link-session');
    expect(guarded).toContain('POST /v1/orgs/:orgId/payout-account/sync');
    expect(guarded).toContain('GET /v1/orgs/:orgId/payout-account/options');
    expect(guarded).toContain('POST /v1/orgs/:orgId/payout-account');
    expect(guarded).toContain('DELETE /v1/orgs/:orgId/payout-account/:accountId');
    expect(guarded).toContain('POST /v1/orgs/:orgId/payout-account/:accountId/default');
    // Story 2.13-b: đổi key Tingee.
    expect(guarded).toContain('POST /v1/orgs/:orgId/payout-account/credential/replacement/begin');
    expect(guarded).toContain('POST /v1/orgs/:orgId/payout-account/credential/replacement/preview');
    expect(guarded).toContain('POST /v1/orgs/:orgId/payout-account/credential/replacement');
    // Story 4.2-a: "Kiểm tra lại" dịch vụ thanh toán (chỉ Owner).
    expect(guarded).toContain('POST /v1/orgs/:orgId/payment-service/check');
    // Story 2.7: Sự kiện (Owner và Admin).
    expect(guarded).toContain('POST /v1/orgs/:orgId/events');
    expect(guarded).toContain('GET /v1/orgs/:orgId/events');
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId');
    expect(guarded).toContain('PATCH /v1/orgs/:orgId/events/:eventId');
    // Story 2.8: Hạng vé (flows) và giới hạn Vé/Đơn.
    expect(guarded).toContain('PATCH /v1/orgs/:orgId/events/:eventId/order-limit');
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/ticket-types');
    expect(guarded).toContain('POST /v1/orgs/:orgId/events/:eventId/ticket-types');
    expect(guarded).toContain('PATCH /v1/orgs/:orgId/events/:eventId/ticket-types/:ticketTypeId');
    expect(guarded).toContain('DELETE /v1/orgs/:orgId/events/:eventId/ticket-types/:ticketTypeId');
    // Story 2.9: form mua vé.
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/form');
    expect(guarded).toContain('POST /v1/orgs/:orgId/events/:eventId/form/questions');
    expect(guarded).toContain('PATCH /v1/orgs/:orgId/events/:eventId/form/questions/:questionId');
    expect(guarded).toContain('DELETE /v1/orgs/:orgId/events/:eventId/form/questions/:questionId');
    expect(guarded).toContain('PUT /v1/orgs/:orgId/events/:eventId/form/order');
    // Story 2.10: điều kiện mở bán và mở bán.
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/publish-readiness');
    expect(guarded).toContain('POST /v1/orgs/:orgId/events/:eventId/publish');
    // Story 2.12: Ẩn, Hiện lại, Kết thúc sớm.
    expect(guarded).toContain('POST /v1/orgs/:orgId/events/:eventId/hide');
    expect(guarded).toContain('POST /v1/orgs/:orgId/events/:eventId/unhide');
    expect(guarded).toContain('POST /v1/orgs/:orgId/events/:eventId/end');
    // Story 3.10: PATCH Sự kiện chuyển sang flows (cùng đường dẫn) và số Người mua.
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/buyer-count');
    // E3-2: số Đơn đang chờ thanh toán trước `Dialog` "Kết thúc" (flows, `event.edit`).
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/pending-payment-count');
    // Story 7.1: hủy Sự kiện và số liệu xem trước (flows, `event.lifecycle`).
    expect(guarded).toContain('POST /v1/orgs/:orgId/events/:eventId/cancel');
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/cancel-preview');
    // Story 3.11: Tổng quan Sự kiện của `reporting` (REST và SSE, `orders.view`).
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/overview');
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/overview/live');
    // Story 6.1: tab Đơn của `reporting` (danh sách và chi tiết, `orders.view`).
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/orders');
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/orders/:code');
    // Story 6.3: xuất CSV danh sách Đơn của `reporting` (`orders.view`).
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/orders/export');
    // Story 7.2: danh sách hoàn tiền và CSV của `reporting` (`orders.view`), "Đã hoàn tay" phần 1 của `ordering`
    // (`review_queue.handle`).
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/refunds');
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/refunds/export');
    expect(guarded).toContain('POST /v1/orgs/:orgId/events/:eventId/orders/:code/refund');
    // Story 6.4: kết nối Google Sheets của `integration` (`event.edit`).
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/google-sheets');
    expect(guarded).toContain('POST /v1/orgs/:orgId/events/:eventId/google-sheets/connect');
    expect(guarded).toContain('DELETE /v1/orgs/:orgId/events/:eventId/google-sheets');
    // Story 4.2-b: stream cấp BTC của `reporting` (Owner và Admin, như `notices`).
    expect(guarded).toContain('GET /v1/orgs/:orgId/live');
    // Story 4.2-c: trạng thái bán trên dashboard của `ordering` (ngoài tiền tố `…/events/`, như danh sách Sự kiện).
    expect(guarded).toContain('GET /v1/orgs/:orgId/event-sale-status');
    // Story 4.8-a: presign ảnh Sự kiện của `event` (Owner và Admin; theo BTC nên ngoài tiền tố `…/events`).
    expect(guarded).toContain('POST /v1/orgs/:orgId/event-images');
    // Story 4.3: hàng Cần xử lý của `reporting` (Owner và Admin, `review_queue.handle`).
    expect(guarded).toContain('GET /v1/orgs/:orgId/review-items');
    expect(guarded).toContain('GET /v1/orgs/:orgId/review-items/summary');
    expect(guarded).toContain('GET /v1/orgs/:orgId/review-items/:itemId');
    // Story 4.4-a, 4.4-b: thao tác trên mục của `payment` (Owner và Admin, `review_queue.handle`), kể cả "Ghép với Đơn".
    for (const action of REVIEW_ACTIONS) expect(guarded).toContain(`POST /v1/orgs/:orgId/review-items/:itemId/${action}`);
    expect(guarded).toContain('POST /v1/orgs/:orgId/review-items/:itemId/match');
    // Story 4.4-b: Đơn ứng viên của "Ghép với Đơn" (`reporting`).
    expect(guarded).toContain('GET /v1/orgs/:orgId/review-items/:itemId/match-candidates');
    // Story 4.5-a: trang Token của `organizer` (Owner và Admin, `token.view`).
    expect(guarded).toContain('GET /v1/orgs/:orgId/token');
    // Story 4.5-b: ngưỡng cảnh báo Token (chỉ Owner, `token_alert.manage`).
    expect(guarded).toContain('PUT /v1/orgs/:orgId/token/alert-threshold');
    // Story 5.1: link soát vé của `event-access` (Owner và Thành viên Sự kiện có `checkers.manage`).
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/checker-invite');
    expect(guarded).toContain('POST /v1/orgs/:orgId/events/:eventId/checker-invite');
    // Story 5.6: danh sách CTV (flows), thu hồi và khôi phục CTV (`event-access`; Owner và Thành viên Sự kiện có
    // `checkers.manage`).
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/checkers');
    expect(guarded).toContain('POST /v1/orgs/:orgId/events/:eventId/checkers/:checkerId/revoke');
    expect(guarded).toContain('POST /v1/orgs/:orgId/events/:eventId/checkers/:checkerId/restore');
    // Story 11.3: ô chọn và gán người soát vé (flows; Owner và Thành viên Sự kiện có `checkers.manage`).
    expect(guarded).toContain('GET /v1/orgs/:orgId/events/:eventId/checkers/assignable');
    expect(guarded).toContain('POST /v1/orgs/:orgId/events/:eventId/checkers');
    const permissionOf = (path: string, method = 'GET') =>
      routes.find((r) => r.method === method && r.path === path)?.permission;
    // Story 10.2: tab Thành viên của Sự kiện (flows; chỉ Owner, `members.manage`).
    for (const [method, path] of EVENT_MEMBER_ROUTES) {
      expect(guarded).toContain(`${method} /v1/orgs/:orgId/events/:eventId${path}`);
      expect(permissionOf(`/v1/orgs/:orgId/events/:eventId${path}`, method), path).toBe(Permission.MEMBERS_MANAGE);
    }
    for (const path of ['', '/summary', '/:itemId', '/:itemId/match-candidates']) {
      expect(permissionOf(`/v1/orgs/:orgId/review-items${path}`), path).toBe(Permission.REVIEW_QUEUE_HANDLE);
    }
    for (const action of REVIEW_ACTIONS) {
      expect(permissionOf(`/v1/orgs/:orgId/review-items/:itemId/${action}`, 'POST'), action).toBe(
        Permission.REVIEW_QUEUE_HANDLE,
      );
    }
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/overview')).toBe(Permission.ORDERS_VIEW);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/overview/live')).toBe(Permission.ORDERS_VIEW);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/orders')).toBe(Permission.ORDERS_VIEW);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/orders/:code')).toBe(Permission.ORDERS_VIEW);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/orders/export')).toBe(Permission.ORDERS_VIEW);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/refunds')).toBe(Permission.ORDERS_VIEW);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/refunds/export')).toBe(Permission.ORDERS_VIEW);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/orders/:code/refund', 'POST')).toBe(
      Permission.REVIEW_QUEUE_HANDLE,
    );
    // Story 10.1: quyền Sự kiện cũ tách thành tạo (cấp BTC), sửa, vòng đời; route đọc cần một quyền dashboard.
    expect(permissionOf('/v1/orgs/:orgId/events', 'POST')).toBe(Permission.EVENTS_CREATE);
    expect(permissionOf('/v1/orgs/:orgId/events')).toEqual(DASHBOARD_EVENT_PERMISSIONS);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId')).toEqual(DASHBOARD_EVENT_PERMISSIONS);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/ticket-types')).toEqual(DASHBOARD_EVENT_PERMISSIONS);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId', 'PATCH')).toBe(Permission.EVENT_EDIT);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/order-limit', 'PATCH')).toBe(Permission.EVENT_EDIT);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/buyer-count')).toBe(Permission.EVENT_EDIT);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/ticket-types', 'POST')).toBe(Permission.EVENT_EDIT);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/form')).toBe(Permission.EVENT_EDIT);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/publish-readiness')).toEqual([
      Permission.EVENT_EDIT,
      Permission.EVENT_LIFECYCLE,
    ]);
    for (const action of ['publish', 'hide', 'unhide', 'end']) {
      expect(permissionOf(`/v1/orgs/:orgId/events/:eventId/${action}`, 'POST'), action).toBe(Permission.EVENT_LIFECYCLE);
    }
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/pending-payment-count')).toEqual([
      Permission.EVENT_EDIT,
      Permission.EVENT_LIFECYCLE,
    ]);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/cancel', 'POST')).toBe(Permission.EVENT_LIFECYCLE);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/cancel-preview')).toBe(Permission.EVENT_LIFECYCLE);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/payout-account', 'PUT')).toBe(Permission.PAYOUT_ACCOUNT_MANAGE);
    expect(permissionOf('/v1/orgs/:orgId/dashboard')).toBe(Permission.ORG_REPORTS_VIEW);
    expect(permissionOf('/v1/orgs/:orgId/orders')).toBe(Permission.ORG_REPORTS_VIEW);
    expect(routes.find((r) => r.method === 'POST' && r.path === '/v1/orgs/:orgId/events/:eventId/cancel')?.handler).toMatch(
      /^EventCancelController\./,
    );
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/google-sheets')).toBe(Permission.SHEETS_MANAGE);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/google-sheets/connect', 'POST')).toBe(Permission.SHEETS_MANAGE);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/google-sheets', 'DELETE')).toBe(Permission.SHEETS_MANAGE);
    expect(permissionOf('/v1/orgs/:orgId/members')).toBe(Permission.MEMBERS_MANAGE);
    expect(permissionOf('/v1/orgs/:orgId')).toBe(Permission.ORG_READ);
    expect(permissionOf('/v1/orgs/:orgId/live')).toEqual(DASHBOARD_EVENT_PERMISSIONS);
    expect(permissionOf('/v1/orgs/:orgId/notices')).toEqual(DASHBOARD_EVENT_PERMISSIONS);
    expect(permissionOf('/v1/orgs/:orgId/event-sale-status')).toEqual(DASHBOARD_EVENT_PERMISSIONS);
    expect(permissionOf('/v1/orgs/:orgId/event-images', 'POST')).toBe(Permission.EVENT_EDIT);
    expect(permissionOf('/v1/orgs/:orgId/token')).toBe(Permission.TOKEN_VIEW);
    expect(permissionOf('/v1/orgs/:orgId/token/alert-threshold', 'PUT')).toBe(Permission.TOKEN_ALERT_MANAGE);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/checker-invite')).toBe(Permission.CHECKERS_MANAGE);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/checker-invite', 'POST')).toBe(Permission.CHECKERS_MANAGE);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/checkers')).toBe(Permission.CHECKERS_MANAGE);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/checkers', 'POST')).toBe(Permission.CHECKERS_MANAGE);
    expect(permissionOf('/v1/orgs/:orgId/events/:eventId/checkers/assignable')).toBe(Permission.CHECKERS_MANAGE);
    for (const action of ['revoke', 'restore']) {
      expect(permissionOf(`/v1/orgs/:orgId/events/:eventId/checkers/:checkerId/${action}`, 'POST'), action).toBe(
        Permission.CHECKERS_MANAGE,
      );
    }
    expect(routes.find((r) => r.method === 'POST' && r.path === '/v1/orgs/:orgId/payment-service/check')?.permission).toBe(
      Permission.PAYOUT_ACCOUNT_MANAGE,
    );
    expect(guarded).toContain('GET /v1/orgs/:orgId/test-owner-only');
    expect(guarded).toContain('POST /v1/orgs/:orgId/test-owner-only/items/:itemId');
    // Story 5.2: route CTV của `checkin` (Owner, Admin và CTV `active`, `checkin.scan`).
    expect(guarded).toContain('GET /v1/checkin/events/:eventId');
    expect(permissionOf('/v1/checkin/events/:eventId')).toBe(Permission.CHECKIN_SCAN);
    // Story 5.3: quét Mã QR vé (flows; Owner, Admin và CTV `active`, `checkin.scan`).
    expect(guarded).toContain('POST /v1/checkin/events/:eventId/scans');
    expect(permissionOf('/v1/checkin/events/:eventId/scans', 'POST')).toBe(Permission.CHECKIN_SCAN);
    // Story 5.5: tra tay và check-in tay (flows; Owner, Admin và CTV `active`, `checkin.lookup`).
    expect(guarded).toContain('POST /v1/checkin/events/:eventId/lookups');
    expect(permissionOf('/v1/checkin/events/:eventId/lookups', 'POST')).toBe(Permission.CHECKIN_LOOKUP);
    expect(guarded).toContain('POST /v1/checkin/events/:eventId/tickets/:ticketId/check-in');
    expect(permissionOf('/v1/checkin/events/:eventId/tickets/:ticketId/check-in', 'POST')).toBe(Permission.CHECKIN_LOOKUP);
  });

  it('kho route: báo cáo Sự kiện của Người mua (Story 7.3) cần đăng nhập, không @Public, không quyền BTC, không Quản trị Tingee', () => {
    const route = routes.find((r) => r.method === 'POST' && r.path === '/v1/events/:slug/reports');
    expect(route).toMatchObject({
      permission: undefined,
      isPublic: false,
      platformAdmin: false,
      handler: 'EventReportsController.create',
    });
  });

  it('kho route: xem trước và nhận lời mời Sự kiện (Story 10.2) nằm ngoài nhánh BTC, không quyền BTC; xem trước không bắt buộc đăng nhập, nhận cần đăng nhập', async () => {
    for (const action of ['preview', 'accept']) {
      const route = routes.find((r) => r.method === 'POST' && r.path === `/v1/event-invitations/${action}`);
      expect(route, action).toMatchObject({ permission: undefined, platformAdmin: false, handler: `EventInvitationController.${action}` });
    }
    await h.http.post('/v1/event-invitations/accept').send({ token: 'A'.repeat(22) }).expect(401);
    await h.http.post('/v1/event-invitations/preview').send({ token: 'A'.repeat(22) }).expect(404);
  });

  it('kho route: xem trước và nhận quyền Owner (Story 10.5-a) nằm ngoài nhánh BTC, không quyền BTC; xem trước không bắt buộc đăng nhập, nhận cần đăng nhập', async () => {
    for (const action of ['preview', 'accept']) {
      const route = routes.find((r) => r.method === 'POST' && r.path === `/v1/ownership-transfers/${action}`);
      expect(route, action).toMatchObject({
        permission: undefined,
        platformAdmin: false,
        handler: `OwnershipTransferAcceptanceController.${action}`,
      });
    }
    await h.http.post('/v1/ownership-transfers/accept').send({ token: 'A'.repeat(22) }).expect(401);
    await h.http.post('/v1/ownership-transfers/preview').send({ token: 'A'.repeat(22) }).expect(404);
  });

  it('kho route: "Rời Sự kiện" (Story 10.5-b) nằm dưới /v1/me như memberships, ngoài nhánh BTC: không quyền BTC, không @Public, cần đăng nhập; không route nào khác dưới /v1/me', async () => {
    expect(routes.filter((r) => r.path.startsWith('/v1/me/')).map((r) => `${r.method} ${r.path}`).sort()).toEqual([
      'GET /v1/me/memberships',
      'POST /v1/me/events/:eventId/leave',
    ]);
    const route = routes.find((r) => r.method === 'POST' && r.path === '/v1/me/events/:eventId/leave');
    expect(route).toMatchObject({
      permission: undefined,
      isPublic: false,
      platformAdmin: false,
      handler: 'MembershipsController.leave',
    });
    await h.http.post(`/v1/me/events/${eventA}/leave`).expect(401);
    // Owner BTC A (không có dòng thành viên) và tài khoản ngoài BTC: cùng `404 NOT_FOUND`, không lộ Sự kiện có thật.
    for (const cookie of [ownerA.cookie, (await signUp(h)).cookie]) {
      const res = await h.http.post(`/v1/me/events/${eventA}/leave`).set('cookie', cookie);
      expect(res.status).toBe(404);
      expect(ErrorResponse.parse(res.body).error.code).toBe('NOT_FOUND');
    }
  });

  it('kho route: không route nào vừa @Public() vừa @RequirePermission; route có quyền chỉ dưới /v1/orgs/:orgId hoặc /v1/checkin/events/:eventId', () => {
    const publicAndGuarded = routes.filter((r) => r.isPublic && r.permission).map(label);
    expect(publicAndGuarded).toEqual([]);
    const outside = routes
      .filter((r) => r.permission && !PERMISSION_ROUTE_PREFIXES.some((prefix) => prefix.test(r.path)))
      .map(label);
    expect(outside).toEqual([]);
  });

  it('mọi route dưới /v1/orgs/:orgId và /v1/checkin/events/:eventId đều mang @RequirePermission', () => {
    const missing = routes
      .filter((r) => (ORG_ROUTE.test(r.path) || CHECKIN_EVENT_ROUTE.test(r.path)) && !r.permission)
      .map(label);
    expect(missing).toEqual([]);
  });

  it('Owner BTC A gọi mọi route BTC @RequirePermission trên BTC B → 403 NOT_A_MEMBER', async () => {
    const guarded = orgRoutes();
    expect(guarded.length).toBeGreaterThan(0);
    for (const route of guarded) {
      const res = await call(route, orgB, ownerA.cookie);
      expect(res.status, label(route)).toBe(403);
      expect(ErrorResponse.parse(res.body).error.code, label(route)).toBe('NOT_A_MEMBER');
    }
  });

  it('đối chứng: cùng route trên BTC A không trả NOT_A_MEMBER', async () => {
    for (const route of orgRoutes().filter((r) => !isStreamRoute(r))) {
      const res = await call(route, orgA, ownerA.cookie, eventA);
      // Body `{}` và id ngẫu nhiên ra 4xx (400/404…), không bao giờ 500.
      expect(res.status, label(route)).toBeLessThan(500);
      const code = res.status === 403 ? ErrorResponse.parse(res.body).error.code : null;
      expect(code, label(route)).not.toBe('NOT_A_MEMBER');
    }
  });

  it('đối chứng route SSE (`…/live`): trên BTC A mở được stream hoặc trả 4xx JSON, không NOT_A_MEMBER; trên BTC B → 403 NOT_A_MEMBER', async () => {
    const streams = orgRoutes().filter(isStreamRoute);
    expect(streams.map((r) => `${r.method} ${r.path}`)).toEqual(
      expect.arrayContaining(['GET /v1/orgs/:orgId/live', 'GET /v1/orgs/:orgId/events/:eventId/overview/live']),
    );
    const http = await listen(h.app);
    try {
      for (const route of streams) {
        const own = await openSse(http.baseUrl, fill(route.path, orgA, eventA), { cookie: ownerA.cookie });
        if (own.status === 200) {
          own.close();
          expect(own.headers['content-type'], label(route)).toBe('text/event-stream; charset=utf-8');
        } else {
          // Id ngẫu nhiên (vd. Sự kiện) → 4xx JSON trước khi mở stream.
          await own.ended;
          expect(own.status, label(route)).toBeLessThan(500);
          expect(ErrorResponse.parse(JSON.parse(own.text())).error.code, label(route)).not.toBe('NOT_A_MEMBER');
        }
        // Stream cấp BTC không cần id nào khác: luôn mở được trên BTC của mình.
        if (route.path === '/v1/orgs/:orgId/live') expect(own.status, label(route)).toBe(200);
        const cross = await openSse(http.baseUrl, fill(route.path, orgB), { cookie: ownerA.cookie });
        await cross.ended;
        expect(cross.status, label(route)).toBe(403);
        expect(ErrorResponse.parse(JSON.parse(cross.text())).error.code, label(route)).toBe('NOT_A_MEMBER');
      }
    } finally {
      await http.close();
    }
  });

  it('route đòi xác nhận lại (Story 2.13-a, 2.13-b): lần xác nhận hợp lệ của Owner A không mở được BTC B, và không bị tiêu', async () => {
    // Mã lỗi trên chính BTC A khi thiếu header (sau kiểm quyền, không bao giờ NOT_A_MEMBER): id ngẫu nhiên →
    // REAUTH_REQUIRED; đổi key trên BTC chưa từng liên kết → 409 (bước 1) hoặc body `{}` → 400 (bước 2, 3).
    const reauthRoutes: Record<string, string> = {
      'DELETE /v1/orgs/:orgId/payout-account/:accountId': 'REAUTH_REQUIRED',
      'POST /v1/orgs/:orgId/payout-account/:accountId/default': 'REAUTH_REQUIRED',
      'POST /v1/orgs/:orgId/payout-account/credential/replacement/begin': 'PAYOUT_ACCOUNT_NOT_LINKED_YET',
      'POST /v1/orgs/:orgId/payout-account/credential/replacement/preview': 'VALIDATION_FAILED',
      'POST /v1/orgs/:orgId/payout-account/credential/replacement': 'VALIDATION_FAILED',
      // Story 10.5-a: mời chuyển quyền Owner (body `{}` → 400 trước khi xét lần xác nhận).
      'POST /v1/orgs/:orgId/ownership-transfer': 'VALIDATION_FAILED',
      // Story 11.2: nhóm Tài khoản Thành viên (grant nhóm; grant dùng một lần không qua). Tạo thiếu Idempotency-Key và
      // đặt lại mật khẩu body `{}` → 400 trước khi xét grant; mở khóa id ngẫu nhiên → REAUTH_REQUIRED (trước khi tra tài khoản).
      'POST /v1/orgs/:orgId/member-accounts': 'VALIDATION_FAILED',
      'POST /v1/orgs/:orgId/member-accounts/:accountId/enable': 'REAUTH_REQUIRED',
      'POST /v1/orgs/:orgId/member-accounts/:accountId/reset-password': 'VALIDATION_FAILED',
    };
    const guarded = routes.filter((r) => r.permission && `${r.method} ${r.path}` in reauthRoutes);
    expect(guarded).toHaveLength(Object.keys(reauthRoutes).length);
    const token = await reauthToken(h, ownerA);
    for (const route of guarded) {
      const res = await call(route, orgB, ownerA.cookie).set(REAUTH_HEADER, token);
      expect(res.status, label(route)).toBe(403);
      expect(ErrorResponse.parse(res.body).error.code, label(route)).toBe('NOT_A_MEMBER');
      const own = await call(route, orgA, ownerA.cookie);
      expect(ErrorResponse.parse(own.body).error.code, label(route)).toBe(reauthRoutes[`${route.method} ${route.path}`]);
    }
    const hash = createHash('sha256').update(token, 'utf8').digest('hex');
    const { rows } = await h.db.pool.query('SELECT used_at FROM reauth_grants WHERE token_hash = $1', [hash]);
    expect(rows).toEqual([{ used_at: null }]);
  });

  it('route Cần xử lý trên BTC A (Story 4.3, 4.4-a, 4.4-b): danh sách và summary → 200; mục id ngẫu nhiên → 404 REVIEW_ITEM_NOT_FOUND; thao tác thiếu Idempotency-Key → 400', async () => {
    const reviewRoutes = routes.filter((r) => r.permission && r.path.startsWith('/v1/orgs/:orgId/review-items'));
    // 3 GET của 4.3, GET Đơn ứng viên của 4.4-b, một POST mỗi thao tác.
    expect(reviewRoutes).toHaveLength(4 + REVIEW_ACTIONS.length);
    /** Body đúng theo thao tác: lý do của "Bỏ qua", mã Đơn của "Ghép với Đơn"; còn lại không đọc body. */
    const bodyOf = (path: string) => (path.endsWith('/match') ? { orderCode: 'TK5R8W1CAB' } : { reason: 'Bỏ qua' });
    for (const route of reviewRoutes) {
      const res = await call(route, orgA, ownerA.cookie);
      if (route.method === 'POST') {
        // Thao tác (Story 4.4): header kiểm trước mục → thiếu khóa 400; có khóa (và body đúng) → mục lạ 404.
        expect(res.status, label(route)).toBe(400);
        expect(ErrorResponse.parse(res.body).error.code, label(route)).toBe('VALIDATION_FAILED');
        const keyed = await h.http
          .post(fill(route.path, orgA))
          .set('cookie', ownerA.cookie)
          .set(IDEMPOTENCY_KEY_HEADER, randomUUID())
          .send(bodyOf(route.path));
        expect(keyed.status, label(route)).toBe(404);
        expect(ErrorResponse.parse(keyed.body).error.code, label(route)).toBe('REVIEW_ITEM_NOT_FOUND');
        // Có khóa vẫn không mở được BTC B.
        const cross = await h.http
          .post(fill(route.path, orgB))
          .set('cookie', ownerA.cookie)
          .set(IDEMPOTENCY_KEY_HEADER, randomUUID())
          .send(bodyOf(route.path));
        expect(cross.status, label(route)).toBe(403);
        expect(ErrorResponse.parse(cross.body).error.code, label(route)).toBe('NOT_A_MEMBER');
        continue;
      }
      // Route theo mục (chi tiết, Đơn ứng viên) với id ngẫu nhiên → 404; danh sách và summary → 200.
      const expected = route.path.includes('/:itemId') ? 404 : 200;
      expect(res.status, label(route)).toBe(expected);
      if (expected === 404) expect(ErrorResponse.parse(res.body).error.code, label(route)).toBe('REVIEW_ITEM_NOT_FOUND');
    }
  });

  it('route CTV (Story 5.2): Owner BTC A trên Sự kiện của BTC B hoặc Sự kiện không có, CTV của Sự kiện khác cùng BTC → 403 NOT_A_MEMBER; dòng bị thu hồi → 403 EVENT_ACCESS_REVOKED; đối chứng Sự kiện của A không NOT_A_MEMBER', async () => {
    const checkinRoutes = routes.filter((r) => r.permission && CHECKIN_EVENT_ROUTE.test(r.path));
    expect(checkinRoutes.map((r) => `${r.method} ${r.path}`)).toContain('GET /v1/checkin/events/:eventId');
    // CTV `active` của một Sự kiện khác cùng BTC A, và CTV đã bị thu hồi ở `eventA` (dòng `event_members` chèn bằng SQL).
    const otherEventA = (await h.http.post(`/v1/orgs/${orgA}/events`).set('cookie', ownerA.cookie).send(draft).expect(201))
      .body.id as string;
    const ctvOther = await signUpEventMember(h, otherEventA, SCANNER);
    const ctvRevoked = await signUpMember(h, orgA);
    await addEventMember(h, {
      eventId: eventA,
      userId: ctvRevoked.userId,
      permissions: SCANNER,
      status: 'revoked',
      revokedBy: ownerA.userId,
      invitedVia: 'link',
    });
    for (const route of checkinRoutes) {
      for (const eventId of [eventB, randomUUID(), 'khong-phai-uuid']) {
        const res = await request(route, fillEvent(route.path, eventId), ownerA.cookie);
        expect(res.status, `${label(route)} ${eventId}`).toBe(403);
        expect(ErrorResponse.parse(res.body).error.code, `${label(route)} ${eventId}`).toBe('NOT_A_MEMBER');
        expect(res.text).not.toContain(draft.name);
      }
      for (const [caller, expected] of [
        [ctvOther, 'NOT_A_MEMBER'],
        [ctvRevoked, 'EVENT_ACCESS_REVOKED'],
      ] as const) {
        const res = await request(route, fillEvent(route.path, eventA), caller.cookie);
        expect(res.status, `${label(route)} ${expected}`).toBe(403);
        expect(ErrorResponse.parse(res.body).error.code, `${label(route)} ${expected}`).toBe(expected);
        expect(res.text).not.toContain(draft.name);
      }
      if (isStreamRoute(route)) continue;
      const own = await request(route, fillEvent(route.path, eventA), ownerA.cookie);
      expect(own.status, label(route)).toBeLessThan(500);
      const code = own.status === 403 ? ErrorResponse.parse(own.body).error.code : null;
      expect(code, label(route)).not.toBe('NOT_A_MEMBER');
    }
  });

  it('check-in tay (Story 5.5): Sự kiện của A thiếu Idempotency-Key → 400; có khóa → 200 invalid (Vé ngẫu nhiên); có khóa vẫn không mở được Sự kiện của B → 403 NOT_A_MEMBER', async () => {
    const path = '/v1/checkin/events/:eventId/tickets/:ticketId/check-in';
    const route = routes.find((r) => r.method === 'POST' && r.path === path);
    expect(route?.permission).toBe(Permission.CHECKIN_LOOKUP);
    const own = await request(route!, fillEvent(path, eventA), ownerA.cookie);
    expect(own.status).toBe(400);
    expect(ErrorResponse.parse(own.body).error.code).toBe('VALIDATION_FAILED');
    const keyed = await h.http
      .post(fillEvent(path, eventA))
      .set('cookie', ownerA.cookie)
      .set(IDEMPOTENCY_KEY_HEADER, randomUUID());
    expect(keyed.status, keyed.text).toBe(200);
    expect(keyed.body).toEqual({ outcome: 'invalid', reason: 'BAD_SIGNATURE' });
    const cross = await h.http
      .post(fillEvent(path, eventB))
      .set('cookie', ownerA.cookie)
      .set(IDEMPOTENCY_KEY_HEADER, randomUUID());
    expect(cross.status).toBe(403);
    expect(ErrorResponse.parse(cross.body).error.code).toBe('NOT_A_MEMBER');
    expect(cross.text).not.toContain(draft.name);
  });

  it('"Đã hoàn tay" phần 1 (Story 7.2): thiếu hay sai Idempotency-Key → 400 trước mọi kiểm khác; có khóa → Sự kiện chưa hủy 409 EVENT_NOT_CANCELLED; Sự kiện ngẫu nhiên hay của BTC khác → 403 NOT_A_MEMBER (guard); có khóa vẫn không mở được BTC B → 403 NOT_A_MEMBER', async () => {
    const path = '/v1/orgs/:orgId/events/:eventId/orders/:code/refund';
    const route = routes.find((r) => r.method === 'POST' && r.path === path);
    expect(route?.permission).toBe(Permission.REVIEW_QUEUE_HANDLE);
    const own = (eventId: string) => `/v1/orgs/${orgA}/events/${eventId}/orders/TK5R8W1CAB/refund`;
    for (const key of [undefined, 'khong-phai-uuid']) {
      const req = h.http.post(own(eventA)).set('cookie', ownerA.cookie);
      const res = await (key === undefined ? req : req.set(IDEMPOTENCY_KEY_HEADER, key));
      expect(res.status, String(key)).toBe(400);
      expect(ErrorResponse.parse(res.body).error.code).toBe('VALIDATION_FAILED');
    }
    const keyed = (url: string) => h.http.post(url).set('cookie', ownerA.cookie).set(IDEMPOTENCY_KEY_HEADER, randomUUID());
    const missing = await keyed(own(randomUUID()));
    expect(missing.status).toBe(403);
    expect(ErrorResponse.parse(missing.body).error.code).toBe('NOT_A_MEMBER');
    const draftEvent = await keyed(own(eventA));
    expect(draftEvent.status).toBe(409);
    expect(ErrorResponse.parse(draftEvent.body).error.code).toBe('EVENT_NOT_CANCELLED');
    // Sự kiện thật của BTC B qua đường BTC A: không lộ là có.
    const crossEvent = await keyed(own(eventB));
    expect(crossEvent.status).toBe(403);
    expect(ErrorResponse.parse(crossEvent.body).error.code).toBe('NOT_A_MEMBER');
    expect(ErrorResponse.parse(crossEvent.body).error.message).toBe(ErrorResponse.parse(missing.body).error.message);
    const cross = await keyed(`/v1/orgs/${orgB}/events/${eventB}/orders/TK5R8W1CAB/refund`);
    expect(cross.status).toBe(403);
    expect(ErrorResponse.parse(cross.body).error.code).toBe('NOT_A_MEMBER');
    expect(cross.text).not.toContain(draft.name);
  });

  it('route Sự kiện trên BTC A với Sự kiện ngẫu nhiên: quyền cấp Sự kiện → 403 NOT_A_MEMBER (guard, trước body); quyền cấp BTC → body {} 400', async () => {
    const eventRoutes = routes.filter((r) => r.permission && r.path.startsWith('/v1/orgs/:orgId/events'));
    // Story 5.1: thêm `GET`/`POST …/checker-invite` (25). Story 5.6: danh sách, thu hồi, khôi phục CTV (28). Story 6.1:
    // danh sách và chi tiết Đơn (30). Story 6.3: xuất CSV danh sách Đơn (31). Story 6.4: trạng thái, kết nối và ngắt
    // kết nối Google Sheets (34). Story 7.1: hủy Sự kiện và xem trước (36). Story 7.2: danh sách hoàn tiền, CSV và "Đã
    // hoàn tay" phần 1 (39). Tài khoản nhận tiền của Sự kiện: `PUT …/payout-account` (40). Story 10.2: danh sách thành
    // viên, mời, thu hồi lời mời, sửa quyền, thu hồi, khôi phục (46). Story 10.5-c: gửi lại email lời mời (47). Story 11.3:
    // gán Tài khoản Thành viên ở tab Thành viên, ô chọn và gán người soát vé ở tab Check-in (50).
    expect(eventRoutes).toHaveLength(50);
    const memberRoutes = new Set<string>(EVENT_MEMBER_ROUTES.map(([method, path]) => `${method} /v1/orgs/:orgId/events/:eventId${path}`));
    for (const route of eventRoutes) {
      const res = await call(route, orgA, ownerA.cookie);
      const branch = guardBranchOf(route);
      if (branch === 'event') {
        // Story 10.1 (AD-26): Sự kiện không tồn tại trả cùng mã với "không có quyền", kể cả với Owner.
        expect(res.status, label(route)).toBe(403);
        expect(ErrorResponse.parse(res.body).error.code, label(route)).toBe('NOT_A_MEMBER');
      } else if (route.path === '/v1/orgs/:orgId/events') {
        // Tạo Sự kiện (quyền cấp BTC) với body {} → 400; danh sách Sự kiện (gộp) → 200.
        expect(res.status, label(route)).toBe(route.method === 'POST' ? 400 : 200);
      } else if (memberRoutes.has(`${route.method} ${route.path}`)) {
        // Story 10.2: route quyền cấp BTC có `:eventId`; guard không tra Sự kiện. Route có body kiểm body trước ({} →
        // 400); route không body trả `404 EVENT_NOT_FOUND` từ flow (Sự kiện lạ với Owner).
        expect(branch, label(route)).toBe('organization');
        const hasBody =
          route.method === 'PATCH' ||
          route.path.endsWith('/invitations') ||
          (route.method === 'POST' && route.path.endsWith('/members'));
        expect(res.status, label(route)).toBe(hasBody ? 400 : 404);
        expect(ErrorResponse.parse(res.body).error.code, label(route)).toBe(hasBody ? 'VALIDATION_FAILED' : 'EVENT_NOT_FOUND');
      } else if (route.path.startsWith('/v1/orgs/:orgId/events/:eventId/google-sheets')) {
        // Story 11.1: Google Sheets thành quyền cấp BTC (`sheets.manage`); guard không tra Sự kiện, service trả 404 hay
        // 400 (body) cho Sự kiện lạ, không bao giờ 403.
        expect(branch, label(route)).toBe('organization');
        expect([400, 404], label(route)).toContain(res.status);
      } else {
        // Route quyền cấp BTC có `:eventId` (tài khoản nhận tiền của Sự kiện): guard không tra Sự kiện, body {} → 400.
        expect(branch, label(route)).toBe('organization');
        expect(res.status, label(route)).toBe(400);
      }
    }
  });
});

/** Route gộp cố ý quên `eventScope`: chứng minh lượt 1b đỏ khi một route thật quên lọc. */
const LEAKY_ROUTE = 'GET /v1/orgs/:orgId/test-leaky-events';

/*
 * Story 10.1 (AD-13, AD-26): hai lượt cách ly theo Sự kiện. BTC A có `eventA` và `siblingA` (đã mở bán, có tên riêng);
 * `manager` là Thành viên Sự kiện bộ `manager` của riêng `eventA`. Mọi route lấy từ `discoverRoutes` và phân nhánh bằng
 * `guardBranchOf` (cùng luật với guard), nên route mới tự rơi vào đúng lượt; route gộp mới phải được khai báo ở
 * `AGGREGATE_ROUTES` (không thì test đỏ) để người thêm route kiểm `eventScope` của nó.
 */
describe('cách ly theo Sự kiện (Story 10.1)', () => {
  const SIBLING_NAME = 'Sự kiện anh em không được lộ';
  let manager: { cookie: string; userId: string };
  let siblingA: string;

  /**
   * Route gộp (chỉ `:orgId`, quyền cấp Sự kiện) đã biết: mỗi route ở đây có service lọc `eventScope` và test riêng với dữ
   * liệu thật (`events.test`, `event-sale-status.test`, `notices.test`, `organization-live.test`, `review-queue.test`,
   * `review-actions.test`, `event-image.test`).
   */
  const AGGREGATE_ROUTES = [
    'GET /v1/orgs/:orgId/events',
    'GET /v1/orgs/:orgId/event-sale-status',
    'GET /v1/orgs/:orgId/notices',
    'GET /v1/orgs/:orgId/live',
    'POST /v1/orgs/:orgId/event-images',
    'GET /v1/orgs/:orgId/review-items',
    'GET /v1/orgs/:orgId/review-items/summary',
    'GET /v1/orgs/:orgId/review-items/:itemId',
    'GET /v1/orgs/:orgId/review-items/:itemId/match-candidates',
    ...[...new Set([...REVIEW_ACTIONS, 'match'])].map((action) => `POST /v1/orgs/:orgId/review-items/:itemId/${action}`),
    // Route test của file này.
    'GET /v1/orgs/:orgId/test-events',
    LEAKY_ROUTE,
    `${LEAKY_ROUTE}/scoped`,
  ];

  const guardedRoutes = () => routes.filter((r) => r.permission && PERMISSION_ROUTE_PREFIXES.some((p) => p.test(r.path)));
  const key = (r: DiscoveredRoute) => `${r.method} ${r.path}`;

  beforeAll(async () => {
    const events = `/v1/orgs/${orgA}/events`;
    siblingA = (
      await h.http.post(events).set('cookie', ownerA.cookie).send({ ...draft, name: SIBLING_NAME }).expect(201)
    ).body.id as string;
    // Cả hai Sự kiện mở bán: có mặt trong danh sách Sự kiện và trạng thái bán của Owner.
    for (const eventId of [eventA, siblingA]) {
      await h.http
        .post(`${events}/${eventId}/ticket-types`)
        .set('cookie', ownerA.cookie)
        .send({ name: 'Miễn phí', price: 0, capacity: 10 })
        .expect(201);
      await h.http.post(`${events}/${eventId}/publish`).set('cookie', ownerA.cookie).expect(200);
    }
    // Sự kiện anh em bị Quản trị Tingee khóa: có một thông báo `EVENT_LOCKED` mang id và tên của nó.
    await h.db.pool.query(
      `UPDATE events SET locked_at = now(), locked_by = $2, lock_reason = 'Kiểm cách ly' WHERE id = $1`,
      [siblingA, ownerA.userId],
    );
    // Story 11.1: chỉ Tài khoản Thành viên có quyền qua `event_members`.
    manager = await signUpMember(h, orgA);
    await addEventMember(h, { eventId: eventA, userId: manager.userId, permissions: MANAGER });
  });

  it('mọi route có quyền thuộc đúng một nhánh; danh sách route gộp khớp AGGREGATE_ROUTES', () => {
    const aggregate = guardedRoutes()
      .filter((r) => guardBranchOf(r) === 'aggregate')
      .map(key);
    expect(aggregate.sort()).toEqual([...AGGREGATE_ROUTES].sort());
    // Route quyền cấp Sự kiện có `:eventId` chỉ nằm dưới hai tiền tố; route quyền cấp BTC luôn có `:orgId`.
    for (const route of guardedRoutes()) {
      if (guardBranchOf(route) !== 'event') expect(route.path, label(route)).toMatch(/^\/v1\/orgs\/:orgId(\/|$)/);
    }
  });

  it('lượt 1a: Thành viên manager của Sự kiện A gọi mọi route có :eventId với Sự kiện khác cùng BTC → 403 NOT_A_MEMBER, không lộ Sự kiện', async () => {
    const eventRoutes = guardedRoutes().filter((r) => guardBranchOf(r) === 'event');
    expect(eventRoutes.length).toBeGreaterThan(30);
    for (const route of eventRoutes) {
      const res = await call(route, orgA, manager.cookie, siblingA);
      expect(res.status, label(route)).toBe(403);
      expect(ErrorResponse.parse(res.body).error.code, label(route)).toBe('NOT_A_MEMBER');
      expect(res.text, label(route)).not.toContain(SIBLING_NAME);
    }
  });

  it('lượt 1b: mọi route danh sách gộp trả cho Thành viên của Sự kiện A không chứa dòng nào của Sự kiện khác', async () => {
    // Route cố ý quên `eventScope` (`LEAKY_ROUTE`) kiểm riêng ở ca cuối: nó PHẢI trượt phép kiểm này.
    const aggregate = guardedRoutes().filter(
      (r) => guardBranchOf(r) === 'aggregate' && !isStreamRoute(r) && key(r) !== LEAKY_ROUTE,
    );
    for (const route of aggregate) {
      const res = await call(route, orgA, manager.cookie);
      // Qua guard (có quyền ở Sự kiện A); body {} hay id ngẫu nhiên ra 4xx của route, không bao giờ 403 hay 5xx.
      expect(res.status, label(route)).toBeLessThan(500);
      expect(res.status, label(route)).not.toBe(403);
      expect(res.text, label(route)).not.toContain(siblingA);
      expect(res.text, label(route)).not.toContain(SIBLING_NAME);
    }
    // Route theo mục trỏ thẳng vào Sự kiện khác qua query: như không tồn tại.
    const filtered = await h.http.get(`/v1/orgs/${orgA}/review-items?eventId=${siblingA}`).set('cookie', manager.cookie);
    expect(filtered.status).toBe(404);
    expect(ErrorResponse.parse(filtered.body).error.code).toBe('EVENT_NOT_FOUND');

    // Đối chứng: phép kiểm trên có răng. Owner thấy Sự kiện anh em ở danh sách, trạng thái bán và thông báo; Thành viên
    // chỉ thấy Sự kiện A.
    const owned = async (path: string) => (await h.http.get(`/v1/orgs/${orgA}${path}`).set('cookie', ownerA.cookie).expect(200)).text;
    for (const path of ['/events', '/event-sale-status', '/notices']) expect(await owned(path), path).toContain(siblingA);
    const mine = await h.http.get(`/v1/orgs/${orgA}/events`).set('cookie', manager.cookie).expect(200);
    expect(EventList.parse(mine.body).map((event) => event.id)).toEqual([eventA]);
    const sale = await h.http.get(`/v1/orgs/${orgA}/event-sale-status`).set('cookie', manager.cookie).expect(200);
    expect(EventSaleStatusList.parse(sale.body).events.map((event) => event.eventId)).toEqual([eventA]);
    const notices = await h.http.get(`/v1/orgs/${orgA}/notices`).set('cookie', manager.cookie).expect(200);
    // Story 10.5-b: banner cấp BTC đang chặn việc (ở đây: chưa liên kết tài khoản nhận tiền) hiện cho thành viên; không
    // notice nào gắn Sự kiện khác.
    const mineNotices = StatusNoticeList.parse(notices.body);
    expect(mineNotices.map((n) => n.code)).toEqual(['PAYOUT_ACCOUNT_NOT_LINKED']);
    expect(mineNotices.every((n) => n.data.eventId === undefined)).toBe(true);
    expect(notices.text).not.toContain(siblingA);
  });

  it('lượt 2: Thành viên manager gọi mọi route quyền cấp BTC → 403 FORBIDDEN_ROLE (kể cả route có :eventId của Sự kiện mình)', async () => {
    const ownerOnly = guardedRoutes().filter((r) => guardBranchOf(r) === 'organization');
    expect(ownerOnly.map(key)).toEqual(
      expect.arrayContaining([
        'GET /v1/orgs/:orgId',
        'POST /v1/orgs/:orgId/events',
        'GET /v1/orgs/:orgId/members',
        'GET /v1/orgs/:orgId/payout-account',
        'PUT /v1/orgs/:orgId/events/:eventId/payout-account',
        'GET /v1/orgs/:orgId/ownership-transfer',
        'POST /v1/orgs/:orgId/ownership-transfer',
        'POST /v1/orgs/:orgId/ownership-transfer/cancel',
        'POST /v1/orgs/:orgId/ownership-transfer/:transferId/resend',
        'GET /v1/orgs/:orgId/event-members',
        ...EVENT_MEMBER_ROUTES.map(([method, path]) => `${method} /v1/orgs/:orgId/events/:eventId${path}`),
        'GET /v1/orgs/:orgId/token',
        'GET /v1/orgs/:orgId/dashboard',
        'GET /v1/orgs/:orgId/orders',
      ]),
    );
    for (const route of ownerOnly) {
      const res = await call(route, orgA, manager.cookie, eventA);
      expect(res.status, label(route)).toBe(403);
      expect(ErrorResponse.parse(res.body).error.code, label(route)).toBe('FORBIDDEN_ROLE');
      // Đối chứng: Owner không bị guard chặn ở chính route đó.
      const own = await call(route, orgA, ownerA.cookie, eventA);
      const code = own.status === 403 ? ErrorResponse.parse(own.body).error.code : null;
      expect(code, label(route)).not.toBe('FORBIDDEN_ROLE');
      expect(code, label(route)).not.toBe('NOT_A_MEMBER');
    }
  });

  it('route gộp quên eventScope bị phép kiểm của lượt 1b bắt (route cố ý sai trượt, bản có eventScope qua)', async () => {
    // `LeakyAggregateTestController` (cuối file) trả mọi Sự kiện của BTC mà không lọc: phép kiểm của lượt 1b thấy ngay.
    const res = await h.http.get(`/v1/orgs/${orgA}/test-leaky-events`).set('cookie', manager.cookie).expect(200);
    expect(res.text).toContain(siblingA);
    const scoped = await h.http.get(`/v1/orgs/${orgA}/test-leaky-events/scoped`).set('cookie', manager.cookie).expect(200);
    expect(scoped.text).not.toContain(siblingA);
    expect(scoped.text).toContain(eventA);
  });

  // Chạy sau cùng: các lệnh ghi không body (Ẩn, Kết thúc, Hủy…) chạy thật trên Sự kiện A của Thành viên.
  it('lượt 1a đối chứng: cùng các route đó với Sự kiện A của mình không bị coi là người ngoài hay thiếu quyền', async () => {
    for (const route of guardedRoutes().filter((r) => guardBranchOf(r) === 'event' && !isStreamRoute(r))) {
      const res = await call(route, orgA, manager.cookie, eventA);
      expect(res.status, label(route)).toBeLessThan(500);
      const code = res.status === 403 ? ErrorResponse.parse(res.body).error.code : null;
      // Sau khi vòng lặp tự hủy Sự kiện A, route Soát vé trả mã hết quyền theo Sự kiện (AD-14): vẫn là nhận ra thành viên.
      expect(['NOT_A_MEMBER', 'FORBIDDEN_ROLE', 'EVENT_ACCESS_REVOKED'], label(route)).not.toContain(code);
    }
  });
});

/*
 * Story 11.1 (AD-19, AD-26): lượt cách ly của Tài khoản Thành viên. `member` là Tài khoản Thành viên của BTC A, được giao
 * riêng `assigned` (bộ `manager`); `unassigned` là Sự kiện khác của BTC A. `MemberAccountGuard` giữ tài khoản trong danh
 * sách route cho phép (`MEMBER_ACCOUNT_ROUTES`): mọi route của BTC khác, mọi route quyền cấp BTC, mọi route không khai
 * quyền cấp Sự kiện (trừ danh sách tường minh và route công khai) → `403 FORBIDDEN_ROLE`; Sự kiện không được giao → 403;
 * Sự kiện được giao qua như Thành viên Sự kiện.
 */
describe('cách ly Tài khoản Thành viên (Story 11.1)', () => {
  let member: { cookie: string; userId: string };
  let assigned: string;
  let unassigned: string;

  beforeAll(async () => {
    const create = async () =>
      (await h.http.post(`/v1/orgs/${orgA}/events`).set('cookie', ownerA.cookie).send(draft).expect(201)).body.id as string;
    assigned = await create();
    unassigned = await create();
    member = await signUpMember(h, orgA);
    await addEventMember(h, { eventId: assigned, userId: member.userId, permissions: MANAGER });
  });

  const forbiddenRole = async (route: DiscoveredRoute, path: string) => {
    const res = await request(route, path, member.cookie);
    expect(res.status, label(route)).toBe(403);
    expect(ErrorResponse.parse(res.body).error.code, label(route)).toBe('FORBIDDEN_ROLE');
    expect(res.text, label(route)).not.toContain(draft.name);
  };

  it('mọi route có :orgId với BTC khác → 403 FORBIDDEN_ROLE (kể cả route Sự kiện của BTC B)', async () => {
    const guarded = orgRoutes();
    expect(guarded.length).toBeGreaterThan(50);
    for (const route of guarded) await forbiddenRole(route, fill(route.path, orgB, eventB));
  });

  it('mọi route quyền cấp BTC của chính BTC mình → 403 FORBIDDEN_ROLE', async () => {
    const ownerOnly = orgRoutes().filter((r) => guardBranchOf(r) === 'organization');
    expect(ownerOnly.map((r) => `${r.method} ${r.path}`)).toContain('GET /v1/orgs/:orgId/payout-account');
    for (const route of ownerOnly) await forbiddenRole(route, fill(route.path, orgA, assigned));
  });

  it('mọi route đăng nhập không khai quyền cấp Sự kiện, ngoài danh sách tường minh → 403 FORBIDDEN_ROLE', async () => {
    const explicit = new Set<string>(MEMBER_ACCOUNT_ROUTES.explicit.map((r) => `${r.method} ${r.path}`));
    const others = routes.filter(
      (r) => !r.isPublic && !r.permission && !explicit.has(`${r.method} ${r.path}`),
    );
    expect(others.map((r) => `${r.method} ${r.path}`)).toEqual(
      expect.arrayContaining(['POST /v1/ownership-transfers/accept', 'POST /v1/identity/reauth']),
    );
    for (const route of others) {
      if (route.path === '/v1/integrations/google-sheets/callback') {
        // Callback OAuth đổi mọi lỗi (kể cả 403 của guard) thành redirect về trang lỗi kết nối.
        const res = await request(route, route.path, member.cookie);
        expect(res.status, label(route)).toBe(302);
        expect(res.headers.location, label(route)).toContain('sheets-failed');
        continue;
      }
      await forbiddenRole(route, fill(route.path, orgA, assigned));
    }
  });

  it('Sự kiện không được giao của chính BTC → 403; Sự kiện được giao → qua', async () => {
    const eventRoutes = orgRoutes().filter((r) => guardBranchOf(r) === 'event');
    for (const route of eventRoutes) {
      const res = await call(route, orgA, member.cookie, unassigned);
      expect(res.status, label(route)).toBe(403);
      expect(ErrorResponse.parse(res.body).error.code, label(route)).toBe('NOT_A_MEMBER');
    }
    const own = await h.http.get(`/v1/orgs/${orgA}/events/${assigned}`).set('cookie', member.cookie).expect(200);
    expect(own.body.id).toBe(assigned);
    await h.http.get(`/v1/checkin/events/${assigned}`).set('cookie', member.cookie).expect(200);
    for (const path of ['/v1/identity/me', '/v1/me/memberships']) {
      await h.http.get(path).set('cookie', member.cookie).expect(200);
    }
  });
});

describe('cách ly Tài khoản Thành viên (Story 11.2)', () => {
  /** Route `/v1/orgs/:orgId/member-accounts/:accountId…` (tự dò: route mới của story sau tự rơi vào đây). */
  const accountRoutes = () => orgRoutes().filter((r) => r.path.startsWith('/v1/orgs/:orgId/member-accounts/:accountId'));

  /** Gọi route `:accountId` trên BTC A với id cho trước, kèm grant nhóm và body hợp lệ (để chỉ còn phép tra tài khoản). */
  const callAccount = (route: DiscoveredRoute, accountId: string, token: string) => {
    const path = route.path.replace(':orgId', orgA).replace(':accountId', accountId);
    const method = route.method.toLowerCase() as 'post' | 'delete';
    const req = h.http[method](path).set('cookie', ownerA.cookie).set(REAUTH_HEADER, token);
    return method === 'delete' ? req : req.send(route.path.endsWith('/reset-password') ? { password: 'MatKhauMoi#2026' } : {});
  };

  it('Owner BTC A gọi mọi route :accountId với id của BTC B, của `owner_account`, của tài khoản đã xóa, id sai dạng → 404 MEMBER_ACCOUNT_NOT_FOUND, không ghi gì', async () => {
    const routesOfAccount = accountRoutes();
    expect(routesOfAccount.map((r) => `${r.method} ${r.path.replace('/v1/orgs/:orgId/member-accounts/:accountId', '')}`).sort()).toEqual(
      ['DELETE ', 'POST /disable', 'POST /enable', 'POST /reset-password', 'POST /unlock-sign-in'].sort(),
    );
    const ofB = await signUpMember(h, orgB);
    const deleted = await signUpMember(h, orgA);
    await h.db.pool.query('UPDATE users SET deleted_at = now() WHERE id = $1', [deleted.userId]);
    const grant = await h.http
      .post('/v1/identity/reauth')
      .set('cookie', ownerA.cookie)
      .send({ password: 'Matkhau@123', scope: 'member_accounts' })
      .expect(200);
    const token = grant.body.reauthToken as string;
    for (const route of routesOfAccount) {
      for (const id of [ofB.userId, ownerA.userId, deleted.userId, 'khong-phai-uuid']) {
        const res = await callAccount(route, id, token);
        expect(res.status, `${label(route)} ${id}`).toBe(404);
        expect(ErrorResponse.parse(res.body).error.code, label(route)).toBe('MEMBER_ACCOUNT_NOT_FOUND');
      }
    }
    const { rows } = await h.db.pool.query(
      `SELECT count(*)::int AS n FROM audit_events WHERE target_type = 'member_account' AND target_id = ANY($1::text[])`,
      [[ofB.userId, ownerA.userId, deleted.userId]],
    );
    expect(rows[0].n).toBe(0);
    // Tài khoản của B vẫn đăng nhập được, không bị khóa hay xóa.
    await h.http.get('/v1/identity/me').set('cookie', ofB.cookie).expect(200);
  });

  it('stream SSE của Tài khoản Thành viên đóng khi Owner khóa, đặt lại mật khẩu, xóa (access_changed, AD-17)', async () => {
    const http = await listen(h.app);
    try {
      const eventId = (await h.http.post(`/v1/orgs/${orgA}/events`).set('cookie', ownerA.cookie).send(draft).expect(201)).body
        .id as string;
      const grant = await h.http
        .post('/v1/identity/reauth')
        .set('cookie', ownerA.cookie)
        .send({ password: 'Matkhau@123', scope: 'member_accounts' })
        .expect(200);
      const actions: [string, (id: string) => Promise<unknown>][] = [
        ['khóa', (id) => h.http.post(`/v1/orgs/${orgA}/member-accounts/${id}/disable`).set('cookie', ownerA.cookie).expect(204)],
        [
          'đặt lại mật khẩu',
          (id) =>
            h.http
              .post(`/v1/orgs/${orgA}/member-accounts/${id}/reset-password`)
              .set('cookie', ownerA.cookie)
              .set(REAUTH_HEADER, grant.body.reauthToken as string)
              .send({ password: 'MatKhauMoi#2026' })
              .expect(204),
        ],
        ['xóa', (id) => h.http.delete(`/v1/orgs/${orgA}/member-accounts/${id}`).set('cookie', ownerA.cookie).expect(204)],
      ];
      for (const [name, act] of actions) {
        const member = await signUpMember(h, orgA);
        await addEventMember(h, { eventId, userId: member.userId, permissions: MANAGER });
        const stream = await openSse(http.baseUrl, `/v1/orgs/${orgA}/events/${eventId}/overview/live`, {
          cookie: member.cookie,
        });
        expect(stream.status, name).toBe(200);
        const ownerStream = await openSse(http.baseUrl, `/v1/orgs/${orgA}/events/${eventId}/overview/live`, {
          cookie: ownerA.cookie,
        });
        await act(member.userId);
        await Promise.race([stream.ended, new Promise((resolve) => setTimeout(resolve, 1_500))]);
        expect(stream.isEnded(), name).toBe(true);
        expect(ownerStream.isEnded(), name).toBe(false);
        ownerStream.close();
        const again = await openSse(http.baseUrl, `/v1/orgs/${orgA}/events/${eventId}/overview/live`, { cookie: member.cookie });
        await again.ended;
        expect(again.status, name).toBeGreaterThanOrEqual(401);
        expect(again.status, name).toBeLessThanOrEqual(403);
      }
    } finally {
      await http.close();
    }
  });
});

describe('cách ly theo thời gian: stream SSE đóng khi quá hạn (Story 11.4)', () => {
  it('stream overview/live của Tài khoản Thành viên đóng ở mốc hết ân hạn; mở lại → 403 EVENT_ACCESS_EXPIRED; stream của Owner vẫn mở', async () => {
    const http = await listen(h.app);
    try {
      const eventId = (await h.http.post(`/v1/orgs/${orgA}/events`).set('cookie', ownerA.cookie).send(draft).expect(201)).body
        .id as string;
      const member = await signUpMember(h, orgA);
      await addEventMember(h, { eventId, userId: member.userId, permissions: MANAGER });
      // Ân hạn hết sau ~3 giây theo đồng hồ DB.
      await h.db.pool.query(
        `UPDATE events SET effective_end_at = now() - interval '30 days' + interval '3 seconds',
           ends_at = now() - interval '31 days', starts_at = now() - interval '32 days' WHERE id = $1`,
        [eventId],
      );
      const path = `/v1/orgs/${orgA}/events/${eventId}/overview/live`;
      const stream = await openSse(http.baseUrl, path, { cookie: member.cookie });
      expect(stream.status).toBe(200);
      const ownerStream = await openSse(http.baseUrl, path, { cookie: ownerA.cookie });
      await Promise.race([stream.ended, new Promise((resolve) => setTimeout(resolve, 8_000))]);
      expect(stream.isEnded()).toBe(true);
      expect(ownerStream.isEnded()).toBe(false);
      ownerStream.close();
      const again = await openSse(http.baseUrl, path, { cookie: member.cookie });
      await again.ended;
      expect(again.status).toBe(403);
      expect(ErrorResponse.parse(JSON.parse(again.text())).error.code).toBe('EVENT_ACCESS_EXPIRED');
    } finally {
      await http.close();
    }
  });
});

describe('cách ly gán Tài khoản Thành viên vào Sự kiện (Story 11.3)', () => {
  const grantOf = async (cookie: string) =>
    (
      await h.http
        .post('/v1/identity/reauth')
        .set('cookie', cookie)
        .send({ password: 'Matkhau@123', scope: 'member_accounts' })
        .expect(200)
    ).body.reauthToken as string;

  it('Owner BTC A gán `username` của BTC B (tab Thành viên, tab Check-in) → 404 MEMBER_ACCOUNT_NOT_FOUND, không ghi gì; ô chọn của A không có tài khoản của B', async () => {
    const ofB = await signUpMember(h, orgB);
    const token = await grantOf(ownerA.cookie);
    for (const permissions of [SCANNER, MANAGER]) {
      const res = await h.http
        .post(`/v1/orgs/${orgA}/events/${eventA}/members`)
        .set('cookie', ownerA.cookie)
        .set(REAUTH_HEADER, token)
        .send({ username: ofB.username, permissions });
      expect(res.status).toBe(404);
      expect(ErrorResponse.parse(res.body).error.code).toBe('MEMBER_ACCOUNT_NOT_FOUND');
    }
    const checker = await h.http
      .post(`/v1/orgs/${orgA}/events/${eventA}/checkers`)
      .set('cookie', ownerA.cookie)
      .send({ username: ofB.username });
    expect(checker.status).toBe(404);
    expect(ErrorResponse.parse(checker.body).error.code).toBe('MEMBER_ACCOUNT_NOT_FOUND');
    const assignable = await h.http.get(`/v1/orgs/${orgA}/events/${eventA}/checkers/assignable`).set('cookie', ownerA.cookie).expect(200);
    expect(assignable.text).not.toContain(ofB.username);
    const { rows } = await h.db.pool.query('SELECT 1 FROM event_members WHERE user_id = $1', [ofB.userId]);
    expect(rows).toEqual([]);
  });

  it('Thành viên Sự kiện A (có checkers.manage) gọi các route gán với Sự kiện B (cùng BTC hay BTC khác) → 403, không ghi gì', async () => {
    const eventA2 = (await h.http.post(`/v1/orgs/${orgA}/events`).set('cookie', ownerA.cookie).send(draft).expect(201)).body
      .id as string;
    const member = await signUpEventMember(h, eventA, MANAGER);
    const target = await signUpMember(h, orgA);
    const calls: [string, string, () => ReturnType<typeof h.http.get>][] = [];
    for (const [org, event] of [
      [orgA, eventA2],
      [orgB, eventB],
      [orgA, eventB],
    ] as const) {
      const path = `/v1/orgs/${org}/events/${event}`;
      calls.push(
        ['GET assignable', path, () => h.http.get(`${path}/checkers/assignable`)],
        ['POST checkers', path, () => h.http.post(`${path}/checkers`).send({ username: target.username })],
        ['POST members', path, () => h.http.post(`${path}/members`).send({ username: target.username, permissions: SCANNER })],
      );
    }
    for (const [name, path, call] of calls) {
      const res = await call().set('cookie', member.cookie);
      expect(res.status, `${name} ${path}`).toBe(403);
    }
    const { rows } = await h.db.pool.query('SELECT 1 FROM event_members WHERE user_id = $1', [target.userId]);
    expect(rows).toEqual([]);
  });
});

/** Hai route gộp test: bản quên `eventScope` (lộ mọi Sự kiện của BTC) và bản lọc đúng. */
@Controller('orgs/:orgId/test-leaky-events')
class LeakyAggregateTestController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get()
  @RequirePermission(DASHBOARD_EVENT_PERMISSIONS)
  async leaky(@Access() ctx: AccessContext): Promise<string[]> {
    const rows = await this.db.orm.select({ id: events.id }).from(events).where(orgScope(ctx)(events));
    return rows.map((row) => row.id);
  }

  @Get('scoped')
  @RequirePermission(DASHBOARD_EVENT_PERMISSIONS)
  async scoped(@Access() ctx: AccessContext): Promise<string[]> {
    const rows = await this.db.orm
      .select({ id: events.id })
      .from(events)
      .where(and(orgScope(ctx)(events), eventScope(ctx, DASHBOARD_EVENT_PERMISSIONS)({ eventId: events.id })));
    return rows.map((row) => row.id);
  }
}

@Controller('orgs/:orgId/quen-decorator')
class MissingDecoratorController {
  @Get()
  get(): string {
    return 'lộ dữ liệu';
  }

  @Get('ok')
  @RequirePermission(Permission.ORG_READ)
  ok(): string {
    return 'ok';
  }
}

/** Cấu hình sai mà bộ kiểm kho route phải bắt: công khai mà đòi quyền; đòi quyền ngoài hai tiền tố. */
@Controller('checkin/events/:eventId/cau-hinh-sai')
class MisconfiguredController {
  @Get('cong-khai')
  @Public()
  @RequirePermission(Permission.CHECKIN_SCAN)
  open(): string {
    return 'sai';
  }
}

@Controller('checkin/khong-co-su-kien/:eventId')
class OutsidePrefixController {
  @Get()
  @RequirePermission(Permission.CHECKIN_SCAN)
  get(): string {
    return 'sai';
  }
}

describe('bộ kiểm route tự phát hiện route BTC thiếu decorator', () => {
  it('route dưới /v1/orgs/:orgId thiếu @RequirePermission bị báo', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [DiscoveryModule],
      controllers: [MissingDecoratorController],
    }).compile();
    try {
      const missing = discoverRoutes(moduleRef).filter((r) => ORG_ROUTE.test(r.path) && !r.permission);
      expect(missing.map((r) => r.path)).toEqual(['/v1/orgs/:orgId/quen-decorator']);
    } finally {
      await moduleRef.close();
    }
  });

  it('route vừa @Public() vừa @RequirePermission, hoặc đòi quyền ngoài hai tiền tố, bị báo', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [DiscoveryModule],
      controllers: [MisconfiguredController, OutsidePrefixController],
    }).compile();
    try {
      const found = discoverRoutes(moduleRef);
      expect(found.filter((r) => r.isPublic && r.permission).map((r) => r.path)).toEqual([
        '/v1/checkin/events/:eventId/cau-hinh-sai/cong-khai',
      ]);
      const outside = found.filter((r) => r.permission && !PERMISSION_ROUTE_PREFIXES.some((p) => p.test(r.path)));
      expect(outside.map((r) => r.path)).toEqual(['/v1/checkin/khong-co-su-kien/:eventId']);
    } finally {
      await moduleRef.close();
    }
  });
});
