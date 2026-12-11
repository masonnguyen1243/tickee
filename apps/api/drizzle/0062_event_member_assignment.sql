-- Story 11.3 (AD-30, AD-36): gán Tài khoản Thành viên vào Sự kiện. Chỉ thêm (tương thích ngược): `invited_via` nhận thêm
-- `assigned` (dòng do Owner hoặc người có `checkers.manage` gán, kèm `assigned_by`). Dòng cũ vẫn đúng CHECK mới; bản api
-- trước Story 11.3 không chèn giá trị mới. Cột `invited_via` bị bỏ ở migration phiên bản 2 (Story 11.5).
ALTER TABLE "event_members" DROP CONSTRAINT "event_members_invited_via_check";--> statement-breakpoint
ALTER TABLE "event_members" ADD CONSTRAINT "event_members_invited_via_check" CHECK ("event_members"."invited_via" IN ('email', 'link', 'assigned'));