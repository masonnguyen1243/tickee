-- Story 10.1 (AD-26, AD-30): quyền theo từng Sự kiện. Nhịp một của migration hai nhịp (tương thích ngược): thêm bảng
-- `event_members`, chép CTV sang, bỏ vai Admin toàn BTC. Bảng `checkers`, bảng lời mời Admin và CHECK `members.role` giữ
-- nguyên tới Story 10.5.
CREATE TABLE "event_members" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"permissions" text[] NOT NULL,
	"status" text NOT NULL,
	"invited_via" text NOT NULL,
	"invited_by" uuid,
	"revoked_by" uuid,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_members_status_check" CHECK ("event_members"."status" IN ('active', 'revoked')),
	CONSTRAINT "event_members_invited_via_check" CHECK ("event_members"."invited_via" IN ('email', 'link')),
	CONSTRAINT "event_members_permissions_check" CHECK (cardinality("event_members"."permissions") > 0 AND "event_members"."permissions" <@ ARRAY['event.edit', 'event.lifecycle', 'orders.view', 'review_queue.handle', 'checkers.manage', 'checkin.scan', 'checkin.lookup']::text[]),
	CONSTRAINT "event_members_revoked_check" CHECK (("event_members"."status" = 'active' AND "event_members"."revoked_at" IS NULL AND "event_members"."revoked_by" IS NULL) OR ("event_members"."status" = 'revoked' AND "event_members"."revoked_at" IS NOT NULL AND "event_members"."revoked_by" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "event_members" ADD CONSTRAINT "event_members_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_members_event_id_user_id_key" ON "event_members" USING btree ("event_id","user_id");--> statement-breakpoint
CREATE INDEX "event_members_user_id_organization_id_idx" ON "event_members" USING btree ("user_id","organization_id");--> statement-breakpoint
-- CTV hiện có thành Thành viên Sự kiện bộ Soát vé (`scanner`), vào bằng link chung; giữ id (audit cũ trỏ tới id này),
-- trạng thái, người và lúc thu hồi, lúc nhận lời mời.
INSERT INTO "event_members" ("id", "organization_id", "event_id", "user_id", "permissions", "status", "invited_via", "revoked_by", "revoked_at", "created_at")
SELECT "id", "organization_id", "event_id", "user_id", ARRAY['checkin.scan', 'checkin.lookup']::text[], "status", 'link', "revoked_by", "revoked_at", "created_at"
FROM "checkers";--> statement-breakpoint
-- Kết nối Google Sheets do một Admin của chính BTC đó cấp chuyển "Mất quyền" (`auth_revoked`, mã `grantor_removed`), như
-- luồng xóa Admin cũ vẫn làm: worker không ghi tiếp bằng token của người sắp mất quyền. Không gửi email; banner hiện cho
-- Owner để "Kết nối lại". Phải chạy trước lệnh xóa dòng admin bên dưới.
UPDATE "sheet_connections" AS sc
SET "status" = 'auth_revoked', "last_error_code" = 'grantor_removed', "auth_revoked_at" = now(), "updated_at" = now()
FROM "members" AS m
WHERE m."organization_id" = sc."organization_id" AND m."user_id" = sc."granted_by_user_id" AND m."role" = 'admin'
  AND sc."status" <> 'auth_revoked';--> statement-breakpoint
-- Bỏ vai Admin toàn BTC (chưa có dữ liệu production nên không chuyển đổi): cấp BTC chỉ còn Owner.
DELETE FROM "members" WHERE "role" = 'admin';--> statement-breakpoint
-- Lời mời Admin đang chờ hết hiệu lực (luồng mời và nhận đã gỡ).
UPDATE "organization_invitations" SET "revoked_at" = now() WHERE "accepted_at" IS NULL AND "revoked_at" IS NULL;
