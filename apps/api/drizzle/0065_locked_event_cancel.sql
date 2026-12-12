-- Story 7.5: Quản trị Tingee hủy Sự kiện đang bị khóa.
-- 1. `events.cancelled_by_platform`: cờ "Tingee hủy", đặt cùng lệnh chuyển `cancelled` của `flows.cancelLockedEvent`; chỉ
--    `true` khi `status = 'cancelled'` (CHECK). Sự kiện đã hủy trước đây đều do BTC hủy: mặc định `false` là đúng.
-- 2. `moderation_log` nhận hành động `cancelled` (lý do và người hủy), chỉ với đối tượng `event`.
-- Không đổi dữ liệu cũ. `tickee_app` tự được cấp UPDATE cột mới sau migrate (`grantAppRole`).
ALTER TABLE "moderation_log" DROP CONSTRAINT "moderation_log_action_check";--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "cancelled_by_platform" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "moderation_log" ADD CONSTRAINT "moderation_log_cancelled_target_check" CHECK ("moderation_log"."action" <> 'cancelled' OR "moderation_log"."target" = 'event');--> statement-breakpoint
ALTER TABLE "moderation_log" ADD CONSTRAINT "moderation_log_action_check" CHECK ("moderation_log"."action" IN ('locked', 'unlocked', 'cancelled'));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_cancelled_by_platform_check" CHECK (NOT "events"."cancelled_by_platform" OR "events"."status" = 'cancelled');
