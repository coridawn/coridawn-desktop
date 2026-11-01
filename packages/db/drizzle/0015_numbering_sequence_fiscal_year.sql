-- Keep legacy rows with a null fiscal_year_id as migration templates. Runtime
-- allocation lazily creates per-year rows from their settings and history.
ALTER TABLE "fiscal_year"
  ADD CONSTRAINT "fiscal_year_company_id_id_unique"
  UNIQUE ("company_id", "id");
--> statement-breakpoint
ALTER TABLE "numbering_sequence"
  ADD COLUMN "fiscal_year_id" uuid;
--> statement-breakpoint
ALTER TABLE "numbering_sequence"
  ADD CONSTRAINT "numbering_sequence_company_fiscal_year_fkey"
  FOREIGN KEY ("company_id", "fiscal_year_id")
  REFERENCES "fiscal_year" ("company_id", "id")
  ON DELETE CASCADE;
--> statement-breakpoint
CREATE UNIQUE INDEX "numbering_sequence_company_type_fiscal_year_unique"
  ON "numbering_sequence" ("company_id", "voucher_type", "fiscal_year_id");
