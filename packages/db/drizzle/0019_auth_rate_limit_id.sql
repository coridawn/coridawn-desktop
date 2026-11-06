ALTER TABLE "auth_rate_limit" ADD COLUMN "id" text;
--> statement-breakpoint
UPDATE "auth_rate_limit" SET "id" = gen_random_uuid()::text WHERE "id" IS NULL;
--> statement-breakpoint
ALTER TABLE "auth_rate_limit" ALTER COLUMN "id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "auth_rate_limit" DROP CONSTRAINT "auth_rate_limit_pkey";
--> statement-breakpoint
ALTER TABLE "auth_rate_limit" ADD CONSTRAINT "auth_rate_limit_pkey" PRIMARY KEY ("id");
--> statement-breakpoint
ALTER TABLE "auth_rate_limit" ADD CONSTRAINT "auth_rate_limit_key_unique" UNIQUE("key");
