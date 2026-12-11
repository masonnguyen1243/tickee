-- Story 11.2 (AD-12, AD-26, AD-31, AD-36): Owner quản lý Tài khoản Thành viên. Chỉ thêm (tương thích ngược, không cần
-- backfill): bản api trước Story 11.2 vẫn chạy được trên schema này.
-- - `reauth_grants.scope`: NULL = grant dùng một lần như cũ (bản cũ chèn không có cột → NULL); `member_accounts` = grant
--   nhóm Tài khoản Thành viên;
-- - `users.last_signed_in_at`: "Đăng nhập gần nhất", NULL = chưa từng (dòng cũ không có dữ liệu để backfill);
-- - `member_account_creations`: bộ đếm tạo Tài khoản Thành viên theo Owner (`MEMBER_ACCOUNT_CREATE_LIMITS`);
-- - `member_account_notice_items`: thao tác nhóm đã vào đợt email tóm tắt nào (mỗi thao tác vào đúng một đợt).
CREATE TABLE "member_account_creations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "member_account_notice_items" (
	"audit_event_id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reauth_grants" ADD COLUMN "scope" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_signed_in_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "member_account_creations_owner_user_id_created_at_idx" ON "member_account_creations" USING btree ("owner_user_id","created_at");--> statement-breakpoint
CREATE INDEX "member_account_notice_items_batch_id_idx" ON "member_account_notice_items" USING btree ("batch_id");--> statement-breakpoint
ALTER TABLE "reauth_grants" ADD CONSTRAINT "reauth_grants_scope_check" CHECK ("reauth_grants"."scope" IS NULL OR "reauth_grants"."scope" IN ('member_accounts'));