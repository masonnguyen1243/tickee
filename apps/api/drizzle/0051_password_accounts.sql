CREATE TABLE "sign_in_attempts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"identifier_hmac" text NOT NULL,
	"ip_hmac" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "phone" text;--> statement-breakpoint
CREATE INDEX "sign_in_attempts_identifier_hmac_created_at_idx" ON "sign_in_attempts" USING btree ("identifier_hmac","created_at");--> statement-breakpoint
CREATE INDEX "sign_in_attempts_ip_hmac_created_at_idx" ON "sign_in_attempts" USING btree ("ip_hmac","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "users_phone_key" ON "users" USING btree ("phone") WHERE "users"."phone" IS NOT NULL;--> statement-breakpoint
-- Chép số liên hệ của BTC thành số đăng nhập: chỉ với tài khoản là Owner của đúng một BTC có số liên hệ, và số đó không
-- trùng với số của Owner khác (số trùng thì không ai nhận, người đó tự đặt số khi cần). `users.name` rỗng thì lấy tên BTC.
-- Không tạo mật khẩu cho ai: tài khoản cũ đặt mật khẩu qua "Quên mật khẩu".
WITH owner_orgs AS (
  SELECT m.user_id, o.name AS org_name, o.contact_phone
  FROM "members" m
  JOIN "organizations" o ON o.id = m.organization_id
  WHERE m.role = 'owner' AND o.contact_phone IS NOT NULL AND o.contact_phone ~ '^0[0-9]{9}$'
),
single_owner AS (
  SELECT m.user_id FROM "members" m WHERE m.role = 'owner' GROUP BY m.user_id HAVING count(*) = 1
),
unique_phone AS (
  SELECT contact_phone FROM owner_orgs GROUP BY contact_phone HAVING count(DISTINCT user_id) = 1
)
UPDATE "users" u
SET "phone" = oo.contact_phone,
    "name" = CASE WHEN u."name" = '' THEN oo.org_name ELSE u."name" END
FROM owner_orgs oo
WHERE u.id = oo.user_id
  AND oo.user_id IN (SELECT user_id FROM single_owner)
  AND oo.contact_phone IN (SELECT contact_phone FROM unique_phone);
