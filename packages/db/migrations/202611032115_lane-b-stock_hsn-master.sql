-- Lane B: HSN/SAC Master and Trigram Indexes

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS "hsn_sac_master" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "code" text NOT NULL,
  "description" text NOT NULL,
  "unit" text,
  "is_service" boolean NOT NULL DEFAULT false,
  "cgst_rate" numeric(5, 2) NOT NULL DEFAULT '0.00',
  "sgst_rate" numeric(5, 2) NOT NULL DEFAULT '0.00',
  "igst_rate" numeric(5, 2) NOT NULL DEFAULT '0.00',
  "cess_rate" numeric(5, 2) NOT NULL DEFAULT '0.00',
  "compensation_cess_rate" numeric(5, 2) NOT NULL DEFAULT '0.00',
  "effective_from" date NOT NULL DEFAULT '2017-07-01',
  "effective_to" date,
  "notification_ref" text,
  "notification_date" date,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "hsn_sac_master_code_effective_from_key" UNIQUE ("code", "effective_from")
);

CREATE INDEX IF NOT EXISTS "hsn_sac_master_code_idx" ON "hsn_sac_master" ("code");
CREATE INDEX IF NOT EXISTS "hsn_sac_master_effective_idx" ON "hsn_sac_master" ("effective_from", "effective_to");
CREATE INDEX IF NOT EXISTS "hsn_sac_master_active_idx" ON "hsn_sac_master" ("is_active");
CREATE INDEX IF NOT EXISTS "hsn_sac_master_desc_trgm_idx" ON "hsn_sac_master" USING gin ("description" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "hsn_sac_master_code_trgm_idx" ON "hsn_sac_master" USING gin ("code" gin_trgm_ops);

COMMIT;
