CREATE TABLE "sign_in_locks" (
	"key_hmac" text PRIMARY KEY NOT NULL,
	"locked_until" timestamp with time zone NOT NULL
);
