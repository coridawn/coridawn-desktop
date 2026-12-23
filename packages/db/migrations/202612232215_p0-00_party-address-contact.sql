-- P0-00 (D15): Structured party_address and party_contact tables with FORCE RLS.
-- Additive, idempotent migration aligned with packages/db/src/schema/party.ts.

CREATE TABLE IF NOT EXISTS "party_address" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "account_id" uuid NOT NULL REFERENCES "account"("id") ON DELETE CASCADE,
  "address_type" text DEFAULT 'billing' NOT NULL,
  "label" text,
  "attention" text,
  "line1" text NOT NULL,
  "line2" text,
  "city" text,
  "state_code" text,
  "state_name" text,
  "postal_code" text,
  "country" text DEFAULT 'India' NOT NULL,
  "gstin" text,
  "is_default" boolean DEFAULT false NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "party_address_company_account_idx"
  ON "party_address" ("company_id", "account_id");
CREATE INDEX IF NOT EXISTS "party_address_company_type_idx"
  ON "party_address" ("company_id", "address_type");

ALTER TABLE "party_address" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "party_address" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tenant_isolation" ON "party_address";
CREATE POLICY "tenant_isolation" ON "party_address"
  USING ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS "party_contact" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "account_id" uuid NOT NULL REFERENCES "account"("id") ON DELETE CASCADE,
  "full_name" text NOT NULL,
  "designation" text,
  "department" text,
  "email" text,
  "phone" text,
  "whatsapp_phone" text,
  "is_primary" boolean DEFAULT false NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "party_contact_company_account_idx"
  ON "party_contact" ("company_id", "account_id");
CREATE INDEX IF NOT EXISTS "party_contact_company_email_idx"
  ON "party_contact" ("company_id", "email");

ALTER TABLE "party_contact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "party_contact" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tenant_isolation" ON "party_contact";
CREATE POLICY "tenant_isolation" ON "party_contact"
  USING ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid);

DO $$
DECLARE
  app_role text;
BEGIN
  FOREACH app_role IN ARRAY ARRAY['app', 'indisoftpro_app']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = app_role) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "party_address", "party_contact" TO %I', app_role);
    END IF;
  END LOOP;
END $$;
