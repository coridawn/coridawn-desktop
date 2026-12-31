-- Document Studio v2: additive blueprint, DAG posting graph, and catalog metadata columns
-- Existing table custom_document_type already enforces ENABLE + FORCE ROW LEVEL SECURITY.

ALTER TABLE "custom_document_type"
  ADD COLUMN IF NOT EXISTS "blueprint_json" jsonb;

ALTER TABLE "custom_document_type"
  ADD COLUMN IF NOT EXISTS "posting_graph_json" jsonb;

ALTER TABLE "custom_document_type"
  ADD COLUMN IF NOT EXISTS "is_system" boolean NOT NULL DEFAULT false;

ALTER TABLE "custom_document_type"
  ADD COLUMN IF NOT EXISTS "schema_version" integer NOT NULL DEFAULT 1;

ALTER TABLE "custom_document_type"
  ADD COLUMN IF NOT EXISTS "ai_generated" boolean NOT NULL DEFAULT false;

ALTER TABLE "custom_document_type"
  ADD COLUMN IF NOT EXISTS "source_template_code" text;

CREATE INDEX IF NOT EXISTS "idx_custom_document_type_company_cat"
  ON "custom_document_type" ("company_id", "category");
