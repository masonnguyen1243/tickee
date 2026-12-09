-- Story 10.5-c (AD-26, AD-30): nhịp hai của migration hai nhịp, dọn mô hình cũ. Xóa bảng `checkers` (CTV, đã chép sang
-- `event_members` ở 0056) và bảng `organization_invitations` (lời mời Admin, luồng đã gỡ ở Story 10.1); CHECK
-- `members_role_check` chỉ còn nhận `owner`. Chưa có dữ liệu production nên không chép hay giữ dữ liệu.
-- ĐIỀU KIỆN TRIỂN KHAI: dừng mọi bản api và worker cũ hơn Story 10.3 trước khi chạy (bản cũ còn đọc/ghi `checkers`);
-- mọi bản từ Story 10.3 trở đi không còn mã nào chạm hai bảng này, nên chạy được khi chúng đang phục vụ.
DROP TABLE "checkers";--> statement-breakpoint
DROP TABLE "organization_invitations";--> statement-breakpoint
ALTER TABLE "members" DROP CONSTRAINT "members_role_check";--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_role_check" CHECK ("members"."role" = 'owner');--> statement-breakpoint
-- Bảng "ai đang ở Sự kiện nào" của trang Thành viên cấp BTC đọc `event_members` theo BTC rồi theo Sự kiện.
CREATE INDEX "event_members_organization_id_event_id_idx" ON "event_members" USING btree ("organization_id","event_id");
