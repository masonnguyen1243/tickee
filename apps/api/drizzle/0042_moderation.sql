CREATE TABLE "moderation_log" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"event_id" uuid,
	"target" text NOT NULL,
	"action" text NOT NULL,
	"reason" text NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "moderation_log_target_check" CHECK ("moderation_log"."target" IN ('event', 'organization')),
	CONSTRAINT "moderation_log_action_check" CHECK ("moderation_log"."action" IN ('locked', 'unlocked')),
	CONSTRAINT "moderation_log_target_event_check" CHECK (("moderation_log"."target" = 'event' AND "moderation_log"."event_id" IS NOT NULL) OR ("moderation_log"."target" = 'organization' AND "moderation_log"."event_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "event_reports" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "event_reports" ADD COLUMN "closed_by" uuid;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "locked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "locked_by" uuid;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "lock_reason" text;--> statement-breakpoint
ALTER TABLE "moderation_log" ADD CONSTRAINT "moderation_log_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_log" ADD CONSTRAINT "moderation_log_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "moderation_log_event_id_created_at_idx" ON "moderation_log" USING btree ("event_id","created_at");--> statement-breakpoint
CREATE INDEX "moderation_log_organization_id_created_at_idx" ON "moderation_log" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "event_reports_event_id_created_at_idx" ON "event_reports" USING btree ("event_id","created_at");--> statement-breakpoint
-- Story 7.4: trước migration này không lệnh nào của api đóng báo cáo hay ghi cột khóa (chỉ SQL tay ở dev/test). Báo cáo
-- `closed` thiếu người đóng lấy lúc gửi làm lúc đóng và uuid rỗng làm người đóng; Sự kiện có `locked_at` (luật bán đọc
-- cột này) điền cột khóa còn thiếu, không có `locked_at` thì xóa hai cột kia.
UPDATE "event_reports" SET "closed_at" = "created_at", "closed_by" = '00000000-0000-0000-0000-000000000000' WHERE "status" = 'closed';--> statement-breakpoint
UPDATE "events" SET "locked_by" = coalesce("locked_by", '00000000-0000-0000-0000-000000000000'), "lock_reason" = coalesce("lock_reason", 'Khóa trước Story 7.4') WHERE "locked_at" IS NOT NULL AND ("locked_by" IS NULL OR "lock_reason" IS NULL);--> statement-breakpoint
UPDATE "events" SET "locked_by" = NULL, "lock_reason" = NULL WHERE "locked_at" IS NULL AND ("locked_by" IS NOT NULL OR "lock_reason" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "event_reports" ADD CONSTRAINT "event_reports_closed_check" CHECK (("event_reports"."status" = 'open' AND "event_reports"."closed_at" IS NULL AND "event_reports"."closed_by" IS NULL) OR ("event_reports"."status" = 'closed' AND "event_reports"."closed_at" IS NOT NULL AND "event_reports"."closed_by" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_lock_check" CHECK (("events"."locked_at" IS NULL AND "events"."locked_by" IS NULL AND "events"."lock_reason" IS NULL) OR ("events"."locked_at" IS NOT NULL AND "events"."locked_by" IS NOT NULL AND "events"."lock_reason" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_lock_check" CHECK (("organizations"."locked_at" IS NULL AND "organizations"."locked_by" IS NULL AND "organizations"."lock_reason" IS NULL) OR ("organizations"."locked_at" IS NOT NULL AND "organizations"."locked_by" IS NOT NULL AND "organizations"."lock_reason" IS NOT NULL));