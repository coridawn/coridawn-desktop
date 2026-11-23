CREATE TABLE IF NOT EXISTS "import_mapping_preset" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "entity_type" text NOT NULL,
  "preset_name" text NOT NULL,
  "column_map" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_import_mapping_preset_company_entity_name"
  ON "import_mapping_preset" ("company_id", "entity_type", "preset_name");

ALTER TABLE "import_mapping_preset" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_mapping_preset" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "import_mapping_preset_tenant_isolation" ON "import_mapping_preset";
CREATE POLICY "import_mapping_preset_tenant_isolation"
  ON "import_mapping_preset"
  FOR ALL
  USING ("company_id"::text = current_setting('app.company_id', true))
  WITH CHECK ("company_id"::text = current_setting('app.company_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "import_mapping_preset" TO "app";
