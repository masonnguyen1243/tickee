-- Story 11.5 (AD-26, AD-30, AD-36): migration phiên bản 2 của Epic 11, dọn mô hình lời mời. Sau Story 11.1–11.4 chỉ còn
-- một đường cho người không phải Owner có quyền ở Sự kiện: Owner gán Tài khoản Thành viên. Gồm:
-- 1. sửa dòng người mua bị gắn sai `owner_account` lúc triển khai cuốn chiếu 0060 (bản api cũ chèn dòng người mua mang
--    mặc định `owner_account`), cùng vị từ `identity.isBuyerRow`, chạy TRƯỚC bước 2 nên mệnh đề `event_members` đọc
--    đúng dữ liệu cũ; `users_kind_guard` chặn `owner_account` → `buyer_record` nên tạm tắt trong migration;
-- 2. xóa mọi dòng `event_members` của người không phải `member_account` (lời mời email, link soát vé chung: không cho
--    quyền gì từ Story 11.1);
-- 3. bỏ bảng `event_invitations`, `checker_invites`; bỏ cột `event_members.invited_via`, `invited_by` cùng CHECK (index
--    và grant theo cột đi cùng cột; grant theo cột của `tickee_app` được cấp lại sau mỗi lần migrate);
-- 4. bỏ trigger tương thích `events_cancelled_at_fill` (0060 hẹn gỡ ở phiên bản 2): mọi bản api từ Story 11.1 tự đặt
--    `cancelled_at` cùng lệnh hủy.
-- 5. thu hồi (`auth_revoked`, `grantor_removed`) mọi kết nối Google Sheets chưa `auth_revoked` do người không phải Owner
--    hiện tại của BTC cấp, chỉ ở BTC có ít nhất một Owner (AD-23; cùng luật với job một lần
--    `integration.revoke-non-owner-sheet-grants` của Story 11.1, đã gỡ và chưa từng chạy vì Epic 11 lên một lần). SQL
--    không xóa trắng được refresh token (CHECK `^v[1-9]` đòi bản đã niêm phong): token cũ vẫn nằm trong DB nhưng không
--    dùng nữa (worker bỏ qua kết nối `auth_revoked`, nối lại thì ghi token mới); không gửi email mất quyền.
-- Mason xác nhận M11 (10/12/2026): staging không có dữ liệu cần giữ, nên không chép hay giữ dữ liệu.
-- KHÔNG CÓ ROLLBACK: dữ liệu bị xóa/bỏ không lấy lại được; cần dữ liệu thì sao lưu DB trước.
-- ĐIỀU KIỆN TRIỂN KHAI: dừng mọi bản api và worker cũ hơn Story 11.5 trước khi chạy (bản cũ còn đọc/ghi
-- `event_invitations`, `checker_invites`, `invited_via`, và hủy Sự kiện mà không đặt `cancelled_at` nếu cũ hơn 11.1).
-- Bản từ Story 11.5 trở đi không còn mã nào chạm các bảng, cột và trigger này.
ALTER TABLE "users" DISABLE TRIGGER "users_kind_guard";--> statement-breakpoint
UPDATE "users" u SET "kind" = 'buyer_record'
WHERE u."kind" = 'owner_account'
  AND u."phone" IS NULL AND u."name" = '' AND u."consented_at" IS NULL AND NOT u."platform_admin"
  AND NOT EXISTS (SELECT 1 FROM "accounts" a WHERE a."user_id" = u."id")
  AND NOT EXISTS (SELECT 1 FROM "sessions" s WHERE s."user_id" = u."id")
  AND NOT EXISTS (SELECT 1 FROM "members" m WHERE m."user_id" = u."id")
  AND NOT EXISTS (SELECT 1 FROM "event_members" em WHERE em."user_id" = u."id");--> statement-breakpoint
ALTER TABLE "users" ENABLE TRIGGER "users_kind_guard";--> statement-breakpoint
DELETE FROM "event_members" em
WHERE NOT EXISTS (SELECT 1 FROM "users" u WHERE u."id" = em."user_id" AND u."kind" = 'member_account');--> statement-breakpoint
UPDATE "sheet_connections" sc
SET "status" = 'auth_revoked', "last_error_code" = 'grantor_removed', "auth_revoked_at" = now(), "updated_at" = now()
WHERE sc."status" <> 'auth_revoked'
  AND EXISTS (SELECT 1 FROM "members" o WHERE o."organization_id" = sc."organization_id" AND o."role" = 'owner')
  AND NOT EXISTS (
    SELECT 1 FROM "members" o
    WHERE o."organization_id" = sc."organization_id" AND o."role" = 'owner' AND o."user_id" = sc."granted_by_user_id"
  );--> statement-breakpoint
DROP TABLE "checker_invites";--> statement-breakpoint
DROP TABLE "event_invitations";--> statement-breakpoint
ALTER TABLE "event_members" DROP CONSTRAINT "event_members_invited_via_check";--> statement-breakpoint
ALTER TABLE "event_members" DROP COLUMN "invited_via";--> statement-breakpoint
ALTER TABLE "event_members" DROP COLUMN "invited_by";--> statement-breakpoint
DROP TRIGGER "events_cancelled_at_fill" ON "events";--> statement-breakpoint
DROP FUNCTION "events_cancelled_at_fill"();
