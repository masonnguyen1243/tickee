-- Bỏ grant nhóm Tài khoản Thành viên (11/12/2026: Mason bỏ xác nhận lại ở 5 thao tác Tài khoản Thành viên). Xác nhận lại
-- dùng một lần (`scope` NULL) giữ nguyên. Xóa grant nhóm còn lại trước khi gỡ cột để không dòng nào thành grant dùng một
-- lần. Epic 11 chưa lên production: đi cùng 0063 trong cùng lần deploy.
DELETE FROM "reauth_grants" WHERE "scope" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "reauth_grants" DROP CONSTRAINT "reauth_grants_scope_check";--> statement-breakpoint
ALTER TABLE "reauth_grants" DROP COLUMN "scope";
