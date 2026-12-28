-- Phase 2 Onboarding & Billing Overhaul (Additive & Reversible)
-- Sequential additive migration strictly after 202612251900_stock_item-type-and-discounts.sql.

-- 1. Account-level persona & default workspace mode on "user"
ALTER TABLE "user"
  ADD COLUMN IF NOT EXISTS "account_persona" text,
  ADD COLUMN IF NOT EXISTS "default_mode" text;

-- 2. Account-level B2B GSTIN billing profile (works with 0, 1, or N companies)
CREATE TABLE IF NOT EXISTS "account_billing_profile" (
  "user_id" text PRIMARY KEY REFERENCES "user"("id") ON DELETE CASCADE,
  "legal_name" text,
  "gstin" text,
  "state_code" text,
  "billing_email" text,
  "address" text,
  "city" text,
  "pincode" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_account_billing_profile_gstin"
  ON "account_billing_profile" ("gstin")
  WHERE "gstin" IS NOT NULL;

ALTER TABLE "account_billing_profile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "account_billing_profile" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "account_billing_profile_user_isolation" ON "account_billing_profile";
CREATE POLICY "account_billing_profile_user_isolation" ON "account_billing_profile"
  USING ("user_id" = NULLIF(current_setting('app.user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.user_id', true), ''));

-- 3. Allow authenticated invitees to view & accept pending invitations addressed to their email
DROP POLICY IF EXISTS "company_invitation_isolation" ON "company_invitation";
CREATE POLICY "company_invitation_isolation" ON "company_invitation"
  USING (
    "company_id"::text = current_setting('app.company_id', true)
    OR (
      NULLIF(current_setting('app.invitation_token_hash', true), '') IS NOT NULL
      AND "token_hash" = current_setting('app.invitation_token_hash', true)
    )
    OR (
      NULLIF(current_setting('app.user_email', true), '') IS NOT NULL
      AND LOWER("email") = LOWER(current_setting('app.user_email', true))
    )
  )
  WITH CHECK (
    "company_id"::text = current_setting('app.company_id', true)
    OR (
      NULLIF(current_setting('app.invitation_token_hash', true), '') IS NOT NULL
      AND "token_hash" = current_setting('app.invitation_token_hash', true)
    )
    OR (
      NULLIF(current_setting('app.user_email', true), '') IS NOT NULL
      AND LOWER("email") = LOWER(current_setting('app.user_email', true))
    )
  );

-- 4. Role grants
DO $$
DECLARE
  app_role text;
BEGIN
  FOREACH app_role IN ARRAY ARRAY['app', 'indisoftpro_app']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = app_role) THEN
      EXECUTE format(
        'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "account_billing_profile" TO %I',
        app_role
      );
    END IF;
  END LOOP;
END $$;
