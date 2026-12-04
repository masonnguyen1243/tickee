CREATE TABLE "platform_payment_state" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"paused_since" timestamp with time zone,
	"paused_reason" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_payment_state_singleton_check" CHECK ("platform_payment_state"."id")
);
--> statement-breakpoint
ALTER TABLE "payout_accounts" ALTER COLUMN "tingee_credential_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "contact_address" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "tingee_merchant_id" bigint;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "tingee_merchant_state" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "tingee_merchant_conflict_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "tingee_shop_id" bigint;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "tingee_legacy_verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "payout_accounts" ADD COLUMN "tingee_account_number_id" bigint;--> statement-breakpoint
ALTER TABLE "payout_accounts" ADD COLUMN "blocked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payout_accounts" ADD COLUMN "blocked_code" text;--> statement-breakpoint
CREATE UNIQUE INDEX "organizations_ready_contact_phone_key" ON "organizations" USING btree ("contact_phone") WHERE "organizations"."tingee_merchant_state" = 'ready';--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_tingee_merchant_id_key" UNIQUE("tingee_merchant_id");--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_tingee_merchant_state_check" CHECK ("organizations"."tingee_merchant_state" IN ('none', 'ready', 'conflict'));
--> statement-breakpoint
INSERT INTO "platform_payment_state" ("id") VALUES (true);