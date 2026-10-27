-- Plan table
CREATE TABLE IF NOT EXISTS "plan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"name" text NOT NULL UNIQUE,
	"display_name" text NOT NULL,
	"created_at" timestamp NOT NULL DEFAULT NOW(),
	"updated_at" timestamp NOT NULL DEFAULT NOW()
);

-- Entitlement table
CREATE TABLE IF NOT EXISTS "entitlement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"plan_id" uuid NOT NULL REFERENCES "plan"("id") ON DELETE CASCADE,
	"key" text NOT NULL,
	"value" jsonb NOT NULL,
	"created_at" timestamp NOT NULL DEFAULT NOW(),
	"updated_at" timestamp NOT NULL DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS "idx_entitlement_plan_id" ON "entitlement"("plan_id");
CREATE INDEX IF NOT EXISTS "idx_entitlement_key" ON "entitlement"("key");

-- Seed free plan
INSERT INTO "plan" ("name", "display_name")
VALUES ('free', 'Free Plan')
ON CONFLICT ("name") DO NOTHING;

-- Seed free plan entitlements (configurable values will be set by owner)
INSERT INTO "entitlement" ("plan_id", "key", "value")
SELECT
	(SELECT id FROM "plan" WHERE name = 'free'),
	'max_companies',
	'1'::jsonb
ON CONFLICT DO NOTHING;

INSERT INTO "entitlement" ("plan_id", "key", "value")
SELECT
	(SELECT id FROM "plan" WHERE name = 'free'),
	'max_members_per_company',
	'5'::jsonb
ON CONFLICT DO NOTHING;

INSERT INTO "entitlement" ("plan_id", "key", "value")
SELECT
	(SELECT id FROM "plan" WHERE name = 'free'),
	'ai_queries_per_day',
	'10'::jsonb
ON CONFLICT DO NOTHING;
