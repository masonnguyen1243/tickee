CREATE TABLE "event_reports" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"event_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"reporter_user_id" uuid NOT NULL,
	"reporter_ip_hmac" text NOT NULL,
	"reason" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_reports_reason_check" CHECK ("event_reports"."reason" IN ('scam', 'misleading', 'impersonation', 'prohibited', 'other')),
	CONSTRAINT "event_reports_status_check" CHECK ("event_reports"."status" IN ('open', 'closed'))
);
--> statement-breakpoint
ALTER TABLE "event_reports" ADD CONSTRAINT "event_reports_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_reports" ADD CONSTRAINT "event_reports_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_reports_one_open_per_reporter_event_key" ON "event_reports" USING btree ("event_id","reporter_user_id") WHERE "event_reports"."status" = 'open';--> statement-breakpoint
CREATE INDEX "event_reports_reporter_user_id_created_at_idx" ON "event_reports" USING btree ("reporter_user_id","created_at");--> statement-breakpoint
CREATE INDEX "event_reports_reporter_ip_hmac_created_at_idx" ON "event_reports" USING btree ("reporter_ip_hmac","created_at");