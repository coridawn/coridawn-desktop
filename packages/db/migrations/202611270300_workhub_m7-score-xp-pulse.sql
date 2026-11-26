-- M7: Business Health Score snapshots, verified XP ledger, badges & Team Pulse preferences

CREATE TABLE IF NOT EXISTS "work_xp_ledger" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "event_key" text NOT NULL,
  "source_type" text NOT NULL,
  "source_ref" text NOT NULL,
  "xp" integer NOT NULL CHECK ("xp" > 0),
  "awarded_ist_date" date NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "uq_work_xp_ledger_company_user_event" UNIQUE ("company_id", "user_id", "event_key")
);

CREATE INDEX IF NOT EXISTS "idx_work_xp_ledger_company_user_date"
  ON "work_xp_ledger" ("company_id", "user_id", "awarded_ist_date" DESC);

ALTER TABLE "work_xp_ledger" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "work_xp_ledger" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "work_xp_ledger_isolation" ON "work_xp_ledger";
CREATE POLICY "work_xp_ledger_isolation"
  ON "work_xp_ledger"
  USING ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "work_xp_ledger" TO "app";

CREATE TABLE IF NOT EXISTS "work_badge_award" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "badge_key" text NOT NULL,
  "unlocked_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "uq_work_badge_award_company_user_badge" UNIQUE ("company_id", "user_id", "badge_key")
);

CREATE INDEX IF NOT EXISTS "idx_work_badge_award_company_user"
  ON "work_badge_award" ("company_id", "user_id");

ALTER TABLE "work_badge_award" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "work_badge_award" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "work_badge_award_isolation" ON "work_badge_award";
CREATE POLICY "work_badge_award_isolation"
  ON "work_badge_award"
  USING ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "work_badge_award" TO "app";

CREATE TABLE IF NOT EXISTS "work_health_snapshot" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "formula_version" text NOT NULL DEFAULT 'v1',
  "score" integer,
  "band" text NOT NULL,
  "is_building_history" boolean NOT NULL DEFAULT false,
  "is_gst_registered" boolean NOT NULL DEFAULT false,
  "pillars" jsonb NOT NULL,
  "opportunities" jsonb NOT NULL,
  "computed_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_work_health_snapshot_company_computed"
  ON "work_health_snapshot" ("company_id", "computed_at" DESC);

ALTER TABLE "work_health_snapshot" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "work_health_snapshot" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "work_health_snapshot_isolation" ON "work_health_snapshot";
CREATE POLICY "work_health_snapshot_isolation"
  ON "work_health_snapshot"
  USING ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "work_health_snapshot" TO "app";

CREATE TABLE IF NOT EXISTS "work_score_pref" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "show_xp_ui" boolean NOT NULL DEFAULT true,
  "pulse_opt_in" boolean NOT NULL DEFAULT false,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "uq_work_score_pref_company_user" UNIQUE ("company_id", "user_id")
);

CREATE INDEX IF NOT EXISTS "idx_work_score_pref_company_user"
  ON "work_score_pref" ("company_id", "user_id");

ALTER TABLE "work_score_pref" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "work_score_pref" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "work_score_pref_isolation" ON "work_score_pref";
CREATE POLICY "work_score_pref_isolation"
  ON "work_score_pref"
  USING ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "work_score_pref" TO "app";
