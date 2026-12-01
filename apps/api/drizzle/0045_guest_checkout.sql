ALTER TABLE "orders" ADD COLUMN "buyer_gender" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "buyer_age" integer;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "access_token" text;--> statement-breakpoint
CREATE INDEX "orders_organization_id_created_at_idx" ON "orders" USING btree ("organization_id","created_at");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_buyer_gender_check" CHECK ("orders"."buyer_gender" IS NULL OR "orders"."buyer_gender" IN ('male', 'female', 'other'));--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_buyer_age_check" CHECK ("orders"."buyer_age" IS NULL OR "orders"."buyer_age" BETWEEN 1 AND 120);