-- Map Corner: geocode persistence columns on account & godown + per-tenant daily API budget counter
BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE "account"
  ADD COLUMN IF NOT EXISTS "place_id" text,
  ADD COLUMN IF NOT EXISTS "latitude" numeric(9,6),
  ADD COLUMN IF NOT EXISTS "longitude" numeric(9,6),
  ADD COLUMN IF NOT EXISTS "geo_refreshed_at" timestamptz;

ALTER TABLE "godown"
  ADD COLUMN IF NOT EXISTS "place_id" text,
  ADD COLUMN IF NOT EXISTS "latitude" numeric(9,6),
  ADD COLUMN IF NOT EXISTS "longitude" numeric(9,6),
  ADD COLUMN IF NOT EXISTS "geo_refreshed_at" timestamptz;

CREATE TABLE IF NOT EXISTS "maps_usage_daily" (
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "usage_date" date NOT NULL,
  "operation" text NOT NULL DEFAULT 'all',
  "call_count" integer NOT NULL DEFAULT 0,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("company_id", "usage_date", "operation")
);

CREATE INDEX IF NOT EXISTS "maps_usage_daily_date_idx"
  ON "maps_usage_daily" ("usage_date");

ALTER TABLE "maps_usage_daily" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "maps_usage_daily" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "maps_usage_daily_tenant_isolation" ON "maps_usage_daily";
CREATE POLICY "maps_usage_daily_tenant_isolation" ON "maps_usage_daily"
  FOR ALL
  USING ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid);

COMMIT;
