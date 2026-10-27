-- Add owner_user_id column to company table
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "owner_user_id" text;

-- For existing companies without an owner, set the first member as owner
UPDATE "company"
SET "owner_user_id" = (
  SELECT "user_id"
  FROM "membership"
  WHERE "membership"."company_id" = "company"."id"
  ORDER BY "created_at" ASC
  LIMIT 1
)
WHERE "owner_user_id" IS NULL;

-- Make the column NOT NULL after backfilling
ALTER TABLE "company" ALTER COLUMN "owner_user_id" SET NOT NULL;

-- Update RLS policy for company to also check owner access
DROP POLICY IF EXISTS "company_isolation" ON "company";

CREATE POLICY "company_isolation" ON "company"
	FOR ALL
	USING (
		current_setting('app.user_id', true) IS NOT NULL
		AND (
			id IN (
				SELECT company_id FROM membership
				WHERE user_id = current_setting('app.user_id', true)
					AND is_active = true
			)
			OR owner_user_id = current_setting('app.user_id', true)
		)
	);
