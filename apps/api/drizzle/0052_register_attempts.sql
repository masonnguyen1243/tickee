CREATE TABLE "register_attempts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"ip_hmac" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "register_attempts_ip_hmac_created_at_idx" ON "register_attempts" USING btree ("ip_hmac","created_at");