DROP TABLE "totp_recovery_codes" CASCADE;--> statement-breakpoint
DROP TABLE "totp_verify_failures" CASCADE;--> statement-breakpoint
DROP TABLE "two_factors" CASCADE;--> statement-breakpoint
ALTER TABLE "sessions" DROP COLUMN "step_up_at";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "two_factor_enabled";