-- Story 11.1 (AD-19, AD-30): Tài khoản Thành viên do BTC tạo — migration phiên bản 1, tương thích ngược (AD-36): chỉ
-- thêm cột, bảng, CHECK có backfill, trigger; không xóa gì. Bản api trước Story 11.1 vẫn chạy được trên schema này:
-- - `users.kind` mặc định `owner_account` (dòng bản cũ chèn mang mặc định); trigger `users_kind_guard` chỉ chặn đổi `kind`;
-- - `events.cancelled_at`: trigger `events_cancelled_at_fill` tự đặt khi một lệnh (bản cũ) chuyển `cancelled` mà không
--   đặt cột này, nên CHECK `events_cancelled_at_check` không làm hỏng lệnh hủy của bản cũ. Bản mới tự đặt cột.
-- Phiên bản 2 (Story 11.5, sau khi bản cũ thoát hết) mới xóa dòng `event_members` của người không phải `member_account`.
CREATE TABLE "member_username_prefixes" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"prefix" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_username_prefixes_prefix_unique" UNIQUE("prefix")
);
--> statement-breakpoint
ALTER TABLE "event_members" ADD COLUMN "assigned_by" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "kind" text DEFAULT 'owner_account' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "organization_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "username" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "display_name" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "disabled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "creation_idempotency_key" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "consent_basis" text;--> statement-breakpoint
-- Backfill `kind`: đúng quy tắc "dòng người mua" của `identity.isBuyerRow` (không dòng `accounts` nào, không SĐT, tên
-- rỗng, chưa đồng ý NĐ 13, không là Quản trị Tingee, không từng có phiên, không là thành viên BTC hay Thành viên Sự kiện)
-- → `buyer_record`; mọi dòng khác (kể cả tài khoản cũ đăng nhập bằng mã, chưa có mật khẩu) giữ `owner_account`.
UPDATE "users" u SET "kind" = 'buyer_record'
WHERE u."phone" IS NULL AND u."name" = '' AND u."consented_at" IS NULL AND NOT u."platform_admin"
  AND NOT EXISTS (SELECT 1 FROM "accounts" a WHERE a."user_id" = u."id")
  AND NOT EXISTS (SELECT 1 FROM "sessions" s WHERE s."user_id" = u."id")
  AND NOT EXISTS (SELECT 1 FROM "members" m WHERE m."user_id" = u."id")
  AND NOT EXISTS (SELECT 1 FROM "event_members" em WHERE em."user_id" = u."id");--> statement-breakpoint
-- Đồng ý NĐ 13 trước Story 11.1 đều do chính người dùng.
UPDATE "users" SET "consent_basis" = 'self' WHERE "consented_at" IS NOT NULL;--> statement-breakpoint
-- Backfill `cancelled_at` của Sự kiện đã hủy: audit `event.cancelled` muộn nhất, không có thì `updated_at`.
UPDATE "events" e SET "cancelled_at" = COALESCE(
  (SELECT max(ae."created_at") FROM "audit_events" ae
   WHERE ae."action" = 'event.cancelled' AND ae."target_type" = 'event' AND ae."target_id" = e."id"::text),
  e."updated_at"
)
WHERE e."status" = 'cancelled';--> statement-breakpoint
CREATE UNIQUE INDEX "users_username_key" ON "users" USING btree ("username");--> statement-breakpoint
CREATE UNIQUE INDEX "users_organization_id_creation_idempotency_key_key" ON "users" USING btree ("organization_id","creation_idempotency_key") WHERE "users"."creation_idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "users_organization_id_idx" ON "users" USING btree ("organization_id") WHERE "users"."organization_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_cancelled_at_check" CHECK (("events"."status" = 'cancelled') = ("events"."cancelled_at" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_kind_check" CHECK ("users"."kind" IN ('owner_account', 'member_account', 'buyer_record'));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_member_account_organization_check" CHECK (("users"."kind" = 'member_account') = ("users"."organization_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_consent_basis_check" CHECK ("users"."consent_basis" IS NULL OR "users"."consent_basis" IN ('self', 'owner_attested'));--> statement-breakpoint
-- `kind` chỉ đổi được `buyer_record` → `owner_account` (đăng ký bằng email của dòng người mua, `identity.createAccount`);
-- `member_account` không bao giờ đổi loại, không dòng nào đổi thành `member_account` (AD-19). Chặn ở DB cho mọi role.
CREATE FUNCTION "users_kind_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."kind" IS DISTINCT FROM OLD."kind"
     AND NOT (OLD."kind" = 'buyer_record' AND NEW."kind" = 'owner_account') THEN
    RAISE EXCEPTION 'users.kind không đổi được từ % sang %', OLD."kind", NEW."kind" USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "users_kind_guard" BEFORE UPDATE OF "kind" ON "users"
  FOR EACH ROW EXECUTE FUNCTION "users_kind_guard"();--> statement-breakpoint
-- Tương thích ngược: bản api cũ chuyển `cancelled` mà không đặt `cancelled_at`; trigger đặt `now()` để CHECK đứng. Bản
-- mới đặt cột trong cùng lệnh nên trigger không đổi gì. Gỡ ở phiên bản 2.
CREATE FUNCTION "events_cancelled_at_fill"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."status" = 'cancelled' AND NEW."cancelled_at" IS NULL THEN
    NEW."cancelled_at" := now();
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "events_cancelled_at_fill" BEFORE INSERT OR UPDATE OF "status" ON "events"
  FOR EACH ROW EXECUTE FUNCTION "events_cancelled_at_fill"();
