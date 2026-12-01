ALTER TABLE "organizations" DROP CONSTRAINT "organizations_closed_beta_status_check";--> statement-breakpoint
DROP INDEX "organizations_closed_beta_status_created_at_idx";--> statement-breakpoint
ALTER TABLE "organizations" DROP COLUMN "closed_beta_status";--> statement-breakpoint
ALTER TABLE "organizations" DROP COLUMN "closed_beta_changed_at";