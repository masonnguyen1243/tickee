---
title: 'Retro Epic 11 E11-1: đóng stream SSE của người không phải Owner khi hủy, kết thúc hay sửa giờ kết thúc Sự kiện'
type: 'bugfix'
created: '2026-12-11'
status: 'ready-for-dev'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Retro Epic 11 (`epic-11-retro-2026-12-11.md`, F1, V1). Stream SSE của người không phải Owner tính `validUntil` một lần lúc mở. Hủy Sự kiện, bấm "Kết thúc" hay sửa giờ kết thúc đổi mốc hết quyền (`accessEndsAt`) nhưng không phát `access_changed`, nên stream còn mở tới mốc cũ hoặc tới trần khoảng 16 phút, trong khi request REST kế tiếp đã nhận 403. Không test nào kiểm ba đường này.

**Approach:** Thêm dạng `access_changed` theo Sự kiện (không có `userId`): khi ba lệnh trên commit, hub đóng mọi stream của người không phải Owner gắn với Sự kiện đó, gồm stream của chính Sự kiện và stream cấp BTC (`/v1/orgs/:orgId/live`) có tính Sự kiện đó. Client mở lại qua guard, nên `validUntil` được tính lại hoặc nhận 403.

## Boundaries & Constraints

**Always:**
- Tín hiệu phát bằng `tx` của lệnh đổi (`pg_notify` trong transaction), như `realtime.accessChanged`: rollback thì không ai nhận gì.
- Phát khi: hủy Sự kiện (`flows/event-cancel.flow.ts`), "Kết thúc" (`EventStatusService.end`), và sửa Sự kiện làm đổi `effective_end_at` (`applyEventEdit`, cả dời sớm lẫn dời muộn). Sửa mà `effective_end_at` không đổi (đổi tên, địa điểm, đổi `endsAt` khi đã bấm "Kết thúc") thì không phát.
- Stream của Owner không đóng. Stream công khai (Đơn theo mã truy cập, không có `subscriber`) không đóng.
- Stream cấp BTC chỉ đóng khi người đó có quyền ở đúng Sự kiện của tín hiệu (theo ctx lúc mở stream); stream của Sự kiện khác không đóng.
- `access_changed` dạng cũ (theo người) giữ nguyên hành vi và payload.
- Tín hiệu không bao giờ đẩy ra client; payload không có PII.
- `event` không import `event-access` (luật `module-graph.cjs`, `lint:deps`).

**Never:**
- Không đổi luật cửa sổ quyền (`permissionEndsAt`, ân hạn 30 ngày) hay luật `checkers.manage` ở web: việc của E11-2.
- Không đóng stream khi Ẩn, Hiện lại, khóa hay mở khóa Sự kiện/BTC: retro chỉ nêu ba đường, và các lệnh này không đổi `accessEndsAt`.
- Không đụng các mục khác của retro (E11-2 đến E11-7) và không làm E3-4/E5-2 (heartbeat, watchdog).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Hủy Sự kiện | Thành viên có Soát vé đang mở Màn quét `/v1/checkin/events/:id/live`, cùng một stream `/v1/orgs/:orgId/live` của thành viên có `orders.view`; Owner hủy | Hai stream đóng ngay sau commit; mở lại Màn quét → 403 | Hủy lỗi (409) → không đóng gì |
| Kết thúc sớm | Thành viên Soát vé mở Màn quét; Owner bấm "Kết thúc" | Stream đóng ngay; mở lại → 403 | N/A |
| Rút giờ kết thúc | Thành viên mở `/v1/orgs/:orgId/events/:id/live`; Owner đổi `endsAt` sớm hơn | Stream đóng; mở lại nhận `validUntil` mới | N/A |
| Dời muộn | Như trên, đổi `endsAt` muộn hơn | Stream đóng rồi mở lại được (200) với mốc mới | N/A |
| Sửa không đổi mốc | Đổi tên Sự kiện | Stream không đóng | N/A |
| Owner | Owner mở cả ba loại stream; hủy Sự kiện | Stream của Owner vẫn mở | N/A |
| Sự kiện khác | Thành viên chỉ ở Sự kiện B mở stream cấp BTC và stream của B; hủy Sự kiện A | Không stream nào đóng | N/A |

</frozen-after-approval>

## Code Map

- `apps/api/src/platform/realtime/notify.ts` -- `AccessChangedSignal` (zod strict, `userId` bắt buộc) và `realtime.accessChanged`. Thêm dạng theo Sự kiện `{type:'access_changed', organizationId, eventId}` (vd. union hai `strictObject`) và hàm `realtime.eventAccessChanged(tx, { organizationId, eventId })`.
- `apps/api/src/platform/realtime/realtime-hub.ts:47-57,283-326` -- `StreamSubscriber`, `dispatch`, `closeStreamsOf`. Thêm vào `StreamSubscriber` `isOwner` và `eventIds` (Sự kiện mà stream cấp BTC tính); nhánh tín hiệu không có `userId`: đóng stream có `subscriber`, cùng BTC, không phải Owner, và (`subscriber.eventId === eventId` hoặc `subscriber.eventId` vắng và `eventIds` chứa `eventId`). Giữ log như `closeStreamsOf`.
- `apps/api/src/platform/realtime/subscriber.ts` -- `streamSubscriberOf(req, scope, validUntil)`: mở rộng `scope` để nhận `isOwner` và `eventIds`.
- `apps/api/src/modules/reporting/organization-live.controller.ts:36-56` -- truyền `isOwner: ctx.isOwner`, `eventIds: [...ctx.eventPermissions.keys()]`.
- `apps/api/src/modules/reporting/event-overview.controller.ts:55-70`, `apps/api/src/modules/checkin/checkin-event.controller.ts:47-62` -- truyền `isOwner`.
- `apps/api/src/flows/event-cancel.flow.ts:56` -- sau `cancelEventRow`, trong cùng `tx`, gọi `realtime.eventAccessChanged`.
- `apps/api/src/modules/event/event-status.service.ts:131-170` -- `transition`; chỉ `END` phát (vd. cờ trên `Transition`), trong `tx`, sau `update`.
- `apps/api/src/modules/event/event.service.ts:207-245` -- `applyEventEdit`; phát khi `current.effectiveEndAt.getTime() !== updated.effectiveEndAt.getTime()`.
- `apps/api/test/platform/realtime-lifetime.test.ts:120-160` -- mẫu test hub với `realtime.accessChanged`; thêm ca tín hiệu theo Sự kiện (Owner, Sự kiện khác, stream cấp BTC có/không có `eventIds`, stream công khai).
- `apps/api/test/event-access/event-access-expiry.test.ts:422-455` -- mẫu test SSE thật (`openSse`, `member`, `setEnd`, `s.ended`); thêm ba đường hủy, "Kết thúc", sửa giờ.
- Không đổi: `platform/access/org-scope.ts` (`streamValidUntil`), `@tickee/contracts`, web.

## Tasks & Acceptance

**Execution:**
- [ ] `apps/api/src/platform/realtime/notify.ts` -- thêm dạng tín hiệu theo Sự kiện và `eventAccessChanged`; cập nhật JSDoc -- nguồn tín hiệu.
- [ ] `apps/api/src/platform/realtime/realtime-hub.ts`, `subscriber.ts` -- `isOwner`, `eventIds` trên `StreamSubscriber`; nhánh đóng theo Sự kiện -- hub biết stream nào phải đóng.
- [ ] `apps/api/src/modules/reporting/organization-live.controller.ts`, `event-overview.controller.ts`, `apps/api/src/modules/checkin/checkin-event.controller.ts` -- truyền `isOwner` (và `eventIds` ở stream cấp BTC).
- [ ] `apps/api/src/flows/event-cancel.flow.ts`, `apps/api/src/modules/event/event-status.service.ts`, `apps/api/src/modules/event/event.service.ts` -- phát tín hiệu ở ba đường, trong `tx`.
- [ ] `apps/api/test/platform/realtime-lifetime.test.ts` -- test hub cho các hàng Owner, Sự kiện khác, stream công khai, tín hiệu theo người không đổi.
- [ ] `apps/api/test/event-access/event-access-expiry.test.ts` -- test stack thật cho hủy, "Kết thúc", rút giờ, dời muộn, sửa tên (không đóng).

**Acceptance Criteria:**
- Given thành viên không phải Owner đang mở stream có `validUntil` xa, when Owner hủy, bấm "Kết thúc" hay đổi giờ kết thúc của Sự kiện đó, then stream đóng trong vài giây sau commit (test chờ tối đa 5 giây, không đợi mốc cũ hay trần 15 phút).
- Given lệnh hủy hay "Kết thúc" bị từ chối (409), when lệnh trả lỗi, then không stream nào đóng.
- Given toàn bộ suite api, when chạy `typecheck`, `lint:deps` và test, then xanh.

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Design Notes

Tín hiệu theo Sự kiện thay vì lặp `accessChanged` cho từng thành viên: `EventStatusService.end` nằm trong `event`, không được đọc `event_members` (`event-access`); hub đã giữ ctx lúc mở nên tự biết stream nào thuộc Sự kiện. Đóng dư (dời muộn) vô hại: client mở lại qua guard với `retry` 1–5 giây.

## Verification

**Commands:**
- `pnpm --filter @tickee/api typecheck` -- expected: không lỗi
- `pnpm --filter @tickee/api lint:deps` -- expected: không vi phạm
- `pnpm --filter @tickee/api test -- test/platform/realtime-lifetime.test.ts test/event-access/event-access-expiry.test.ts` -- expected: xanh
- `pnpm --filter @tickee/api test` -- expected: xanh toàn bộ
