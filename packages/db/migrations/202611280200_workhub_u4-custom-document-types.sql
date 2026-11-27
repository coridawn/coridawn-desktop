-- Wave 4 (wh-u4): Paid-plan Custom Document Types with strict RLS + additive voucher columns

CREATE TABLE IF NOT EXISTS "custom_document_type" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "code" text NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "category" text NOT NULL DEFAULT 'accounting',
  "base_voucher_type" text NOT NULL DEFAULT 'journal',
  "prefix" text NOT NULL DEFAULT 'CDOC',
  "numbering_format" text NOT NULL DEFAULT '{PREFIX}-{FY}-{SEQ:4}',
  "icon_name" text NOT NULL DEFAULT 'file-text',
  "layout_json" jsonb NOT NULL DEFAULT '{"columns":12,"fields":[]}'::jsonb,
  "posting_rules_json" jsonb NOT NULL DEFAULT '{"mode":"double_entry","defaultDebitAccountId":null,"defaultCreditAccountId":null,"allowAccountOverride":true,"amountFieldKey":"amount"}'::jsonb,
  "status" text NOT NULL DEFAULT 'active',
  "created_by" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "uq_custom_document_type_company_code" UNIQUE("company_id", "code")
);

CREATE INDEX IF NOT EXISTS "idx_custom_document_type_company_status"
  ON "custom_document_type" ("company_id", "status");

ALTER TABLE "custom_document_type" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "custom_document_type" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation" ON "custom_document_type";
CREATE POLICY "tenant_isolation" ON "custom_document_type"
  USING ("company_id"::text = current_setting('app.company_id', true))
  WITH CHECK ("company_id"::text = current_setting('app.company_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "custom_document_type" TO "app";
  END IF;
END
$$;

ALTER TABLE "voucher"
  ADD COLUMN IF NOT EXISTS "custom_document_type_id" uuid REFERENCES "custom_document_type"("id") ON DELETE SET NULL;

ALTER TABLE "voucher"
  ADD COLUMN IF NOT EXISTS "custom_fields_json" jsonb;

CREATE INDEX IF NOT EXISTS "idx_voucher_custom_doc_type"
  ON "voucher" ("company_id", "custom_document_type_id")
  WHERE "custom_document_type_id" IS NOT NULL;
