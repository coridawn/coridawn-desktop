-- User table (for Better Auth)
CREATE TABLE IF NOT EXISTS "user" (
	"id" text PRIMARY KEY,
	"name" text,
	"email" text NOT NULL UNIQUE,
	"email_verified" timestamp,
	"image" text,
	"created_at" timestamp NOT NULL DEFAULT NOW(),
	"updated_at" timestamp NOT NULL DEFAULT NOW()
);
