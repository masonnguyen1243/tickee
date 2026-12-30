---
title: 'Tạm ẩn mục Google Sheets ở Cài đặt Sự kiện'
type: 'chore'
created: '2026-12-29'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Mason muốn tạm thời không hiện mục "Google Sheets" ở tab Cài đặt của Sự kiện.

**Approach:** Ẩn phần giao diện bằng một cờ dễ bật lại; không gỡ mã, không đổi api hay worker đồng bộ. Banner "Mất quyền
ghi Google Sheets" dẫn về chính mục này nên ẩn theo.

</frozen-after-approval>

## Implementation Notes

- Cờ `GOOGLE_SHEETS_SECTION_VISIBLE = false` ở `apps/web/lib/integration/google-sheets.ts`. `event-settings.tsx` chỉ dựng
  `GoogleSheetsSection` khi cờ bật; `components/tickee/status-banner-stack.tsx` bỏ notice `SHEETS_AUTH_REVOKED` khi cờ tắt
  (nút "Kết nối lại" của banner dẫn về mục đã ẩn, nếu giữ sẽ thành ngõ cụt).
- Chỉ ẩn giao diện: Sự kiện đã kết nối vẫn đồng bộ lên Sheet; api, worker, email "mất quyền" không đổi. Trong lúc ẩn, BTC
  không ngắt kết nối hay kết nối lại được từ giao diện, và không thấy cảnh báo trên Dashboard nếu kết nối mất quyền.
- Hiện lại: đổi cờ thành `true`, đổi `SECTION_HIDDEN` ở `e2e/event-google-sheets.spec.ts` và `SHEETS_HIDDEN` ở
  `e2e/status-banners.spec.ts` thành `false`.
- Test: hai spec trên bỏ qua các test của mục và của banner khi đang ẩn, và thêm mỗi nơi một test kiểm mục/banner không hiện.
- Tài liệu kế hoạch (EXPERIENCE.md) chưa sửa: đây là ẩn tạm, thiết kế của mục không đổi.
- Kiểm chứng (29/12/2026): `pnpm typecheck`, `pnpm lint:deps`, `pnpm test` (1240 đạt); Playwright `event-google-sheets`,
  `status-banners`, `event-settings`, `dashboard-shell`: 367 đạt, 62 bỏ qua, 1 lỗi là test switcher WebKit chập chờn đã có
  mục hoãn (ghi "Gặp lại"). Không chạy lượt review độc lập cho thay đổi nhỏ này.
- Sau khi mở PR (30/12/2026): CI đỏ ở `e2e/event-member-dashboard.spec.ts` › "banner mất quyền Google Sheets (Story 11.1:
  chỉ Owner)…": test này cũng dựa vào banner đã ẩn nhưng lúc làm không nằm trong các spec chạy lại. Sửa: test theo hằng
  `SHEETS_BANNER_HIDDEN` (đang ẩn thì kiểm banner vắng mặt). Hiện lại mục thì đổi thêm hằng này thành `false`.

