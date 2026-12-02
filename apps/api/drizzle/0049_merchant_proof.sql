ALTER TABLE "organizations" ADD COLUMN "tingee_verified_merchant_id" bigint;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "tingee_conflict_merchant_id" bigint;--> statement-breakpoint
ALTER TABLE "organizations" DROP COLUMN "tingee_legacy_verified";--> statement-breakpoint
-- Đưa dữ liệu hiện có về đúng bất biến trước khi thêm CHECK: BTC `conflict` giữ id ở cột chờ duyệt; BTC chưa `ready` không
-- giữ `tingee_merchant_id`; BTC `ready` không có id (không chứng minh được) về `none`.
UPDATE "organizations" SET "tingee_conflict_merchant_id" = "tingee_merchant_id", "tingee_merchant_id" = NULL WHERE "tingee_merchant_state" = 'conflict';--> statement-breakpoint
UPDATE "organizations" SET "tingee_merchant_id" = NULL WHERE "tingee_merchant_state" = 'none';--> statement-breakpoint
UPDATE "organizations" SET "tingee_merchant_state" = 'none', "tingee_merchant_conflict_since" = NULL WHERE "tingee_merchant_state" = 'ready' AND "tingee_merchant_id" IS NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_tingee_merchant_consistent_check" CHECK (("organizations"."tingee_merchant_state" = 'ready') = ("organizations"."tingee_merchant_id" IS NOT NULL) AND ("organizations"."tingee_conflict_merchant_id" IS NULL OR "organizations"."tingee_merchant_state" = 'conflict'));