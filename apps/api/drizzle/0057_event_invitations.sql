-- Story 10.2 (AD-30): lời mời vào một Sự kiện qua email. Chỉ thêm bảng; `token_hash` NULL cho tới khi worker gửi email.
CREATE TABLE "event_invitations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"email" text NOT NULL,
	"permissions" text[] NOT NULL,
	"token_hash" text,
	"expires_at" timestamp with time zone NOT NULL,
	"email_sent_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"accepted_by" uuid,
	"revoked_at" timestamp with time zone,
	"invited_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_invitations_token_hash_check" CHECK ("event_invitations"."token_hash" IS NULL OR "event_invitations"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "event_invitations_permissions_check" CHECK (cardinality("event_invitations"."permissions") > 0 AND "event_invitations"."permissions" <@ ARRAY['event.edit', 'event.lifecycle', 'orders.view', 'review_queue.handle', 'checkers.manage', 'checkin.scan', 'checkin.lookup']::text[]),
	CONSTRAINT "event_invitations_accepted_check" CHECK (("event_invitations"."accepted_at" IS NULL) = ("event_invitations"."accepted_by" IS NULL) AND NOT ("event_invitations"."accepted_at" IS NOT NULL AND "event_invitations"."revoked_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "event_invitations" ADD CONSTRAINT "event_invitations_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_invitations_token_hash_key" ON "event_invitations" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "event_invitations_one_pending_per_email_key" ON "event_invitations" USING btree ("event_id","email") WHERE "event_invitations"."accepted_at" IS NULL AND "event_invitations"."revoked_at" IS NULL;--> statement-breakpoint
CREATE INDEX "event_invitations_event_id_created_at_idx" ON "event_invitations" USING btree ("event_id","created_at");