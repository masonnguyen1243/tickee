-- Story 10.5-a (AD-26): lời mời chuyển quyền Owner theo email. Chỉ thêm bảng; `token_hash` NULL cho tới khi worker gửi email.
CREATE TABLE "ownership_transfers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"email" text NOT NULL,
	"token_hash" text,
	"expires_at" timestamp with time zone NOT NULL,
	"email_sent_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"accepted_by" uuid,
	"revoked_at" timestamp with time zone,
	"invited_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ownership_transfers_token_hash_check" CHECK ("ownership_transfers"."token_hash" IS NULL OR "ownership_transfers"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "ownership_transfers_accepted_check" CHECK (("ownership_transfers"."accepted_at" IS NULL) = ("ownership_transfers"."accepted_by" IS NULL) AND NOT ("ownership_transfers"."accepted_at" IS NOT NULL AND "ownership_transfers"."revoked_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "ownership_transfers" ADD CONSTRAINT "ownership_transfers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ownership_transfers_token_hash_key" ON "ownership_transfers" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "ownership_transfers_one_pending_per_organization_key" ON "ownership_transfers" USING btree ("organization_id") WHERE "ownership_transfers"."accepted_at" IS NULL AND "ownership_transfers"."revoked_at" IS NULL;--> statement-breakpoint
CREATE INDEX "ownership_transfers_organization_id_created_at_idx" ON "ownership_transfers" USING btree ("organization_id","created_at");