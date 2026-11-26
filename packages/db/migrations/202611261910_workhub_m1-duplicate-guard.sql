-- WorkHub M1: Duplicate Guard Core (pg_trgm GIN indexes, normalized key function,
-- conditional partial unique hard-key indexes, and FORCE RLS duplicate_override_log)

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Immutable normalization function for indexed lookup & partial unique constraints.
-- Strips zero-width characters, folds ASCII/Devanagari digits, converts `&` -> ` and `,
-- strips punctuation while preserving Latin & Devanagari scripts, joins numeric+unit pairs,
-- and collapses whitespace.
CREATE OR REPLACE FUNCTION public.norm_dup_key(raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
  SELECT btrim(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            translate(
              regexp_replace(
                lower($1),
                U&'[\200B\200C\200D\FEFF\00AD]',
                '',
                'g'
              ),
              U&'\0966\0967\0968\0969\096A\096B\096C\096D\096E\096F',
              '0123456789'
            ),
            '\s*&\s*',
            ' and ',
            'g'
          ),
          '[^[:alnum:]\s' || U&'\0900-\097F' || ']+',
          ' ',
          'g'
        ),
        '(\d+(?:\.\d+)?)\s+(mm|cm|m|kg|g|l|ml|nos|pcs|in|ft|w|v|a)\y',
        '\1\2',
        'gi'
      ),
      '\s+',
      ' ',
      'g'
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.norm_dup_id(raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
  SELECT upper(
    regexp_replace(
      translate(
        regexp_replace($1, U&'[\200B\200C\200D\FEFF\00AD]', '', 'g'),
        U&'\0966\0967\0968\0969\096A\096B\096C\096D\096E\096F',
        '0123456789'
      ),
      '[^A-Za-z0-9]+',
      '',
      'g'
    )
  );
$$;

-- Append-only soft-duplicate override log (tenant isolated via FORCE RLS)
CREATE TABLE IF NOT EXISTS "duplicate_override_log" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "entity" text NOT NULL,
  "created_record_id" uuid,
  "candidate_label" text NOT NULL,
  "matched_ids" text[] NOT NULL,
  "max_score" numeric(5, 4) NOT NULL,
  "reasons" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_dup_override_log_company_entity"
  ON "duplicate_override_log" ("company_id", "entity", "created_at" DESC);

ALTER TABLE "duplicate_override_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "duplicate_override_log" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "duplicate_override_log_tenant_isolation" ON "duplicate_override_log";
CREATE POLICY "duplicate_override_log_tenant_isolation"
  ON "duplicate_override_log"
  FOR ALL
  USING ("company_id"::text = current_setting('app.company_id', true))
  WITH CHECK ("company_id"::text = current_setting('app.company_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT ON TABLE "duplicate_override_log" TO "app";
  END IF;
END $$;

-- Track whether conditional partial unique indexes could be created or await cleanup
CREATE TABLE IF NOT EXISTS "duplicate_index_status" (
  "index_name" text PRIMARY KEY,
  "entity" text NOT NULL,
  "status" text NOT NULL,
  "duplicate_group_count" integer NOT NULL DEFAULT 0,
  "checked_at" timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT ON TABLE "duplicate_index_status" TO "app";
  END IF;
END $$;

-- Trigram GIN indexes for sub-80ms server-side similarity search
CREATE INDEX IF NOT EXISTS "idx_stock_item_norm_name_trgm"
  ON "stock_item" USING gin ((public.norm_dup_key("name")) gin_trgm_ops)
  WHERE "is_active" = true;

CREATE INDEX IF NOT EXISTS "idx_stock_group_norm_name_trgm"
  ON "stock_group" USING gin ((public.norm_dup_key("name")) gin_trgm_ops)
  WHERE "is_active" = true;

CREATE INDEX IF NOT EXISTS "idx_stock_category_norm_name_trgm"
  ON "stock_category" USING gin ((public.norm_dup_key("name")) gin_trgm_ops)
  WHERE "is_active" = true;

CREATE INDEX IF NOT EXISTS "idx_unit_norm_name_trgm"
  ON "unit" USING gin ((public.norm_dup_key("name")) gin_trgm_ops)
  WHERE "is_active" = true;

CREATE INDEX IF NOT EXISTS "idx_godown_norm_name_trgm"
  ON "godown" USING gin ((public.norm_dup_key("name")) gin_trgm_ops)
  WHERE "is_active" = true;

CREATE INDEX IF NOT EXISTS "idx_account_norm_name_trgm"
  ON "account" USING gin ((public.norm_dup_key("name")) gin_trgm_ops)
  WHERE "is_archived" = false;

CREATE INDEX IF NOT EXISTS "idx_cost_centre_norm_name_trgm"
  ON "cost_centre" USING gin ((public.norm_dup_key("name")) gin_trgm_ops)
  WHERE "status" = 'active';

CREATE INDEX IF NOT EXISTS "idx_profit_centre_norm_name_trgm"
  ON "profit_centre" USING gin ((public.norm_dup_key("name")) gin_trgm_ops)
  WHERE "status" = 'active';

-- Safe partial unique index installer: creates index only when zero conflicts exist;
-- otherwise marks pending_cleanup in duplicate_index_status without failing migration.
DO $$
DECLARE
  v_dups integer;
  v_nil uuid := '00000000-0000-0000-0000-000000000000'::uuid;
BEGIN
  -- 1. stock_item active name
  SELECT count(*) INTO v_dups FROM (
    SELECT 1 FROM "stock_item"
    WHERE "is_active" = true AND public.norm_dup_key("name") <> ''
    GROUP BY "company_id", public.norm_dup_key("name") HAVING count(*) > 1
  ) t;
  IF v_dups = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "ux_stock_item_company_norm_name_active"
      ON "stock_item" ("company_id", public.norm_dup_key("name"))
      WHERE "is_active" = true AND public.norm_dup_key("name") <> '';
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_stock_item_company_norm_name_active', 'stock_item', 'active', 0, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'active', duplicate_group_count = 0, checked_at = now();
  ELSE
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_stock_item_company_norm_name_active', 'stock_item', 'pending_cleanup', v_dups, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'pending_cleanup', duplicate_group_count = v_dups, checked_at = now();
  END IF;

  -- 2. stock_item active sku
  SELECT count(*) INTO v_dups FROM (
    SELECT 1 FROM "stock_item"
    WHERE "is_active" = true AND "sku" IS NOT NULL AND public.norm_dup_id("sku") <> ''
    GROUP BY "company_id", public.norm_dup_id("sku") HAVING count(*) > 1
  ) t;
  IF v_dups = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "ux_stock_item_company_norm_sku_active"
      ON "stock_item" ("company_id", public.norm_dup_id("sku"))
      WHERE "is_active" = true AND "sku" IS NOT NULL AND public.norm_dup_id("sku") <> '';
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_stock_item_company_norm_sku_active', 'stock_item', 'active', 0, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'active', duplicate_group_count = 0, checked_at = now();
  ELSE
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_stock_item_company_norm_sku_active', 'stock_item', 'pending_cleanup', v_dups, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'pending_cleanup', duplicate_group_count = v_dups, checked_at = now();
  END IF;

  -- 3. stock_item active barcode
  SELECT count(*) INTO v_dups FROM (
    SELECT 1 FROM "stock_item"
    WHERE "is_active" = true AND "barcode" IS NOT NULL AND public.norm_dup_id("barcode") <> ''
    GROUP BY "company_id", public.norm_dup_id("barcode") HAVING count(*) > 1
  ) t;
  IF v_dups = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "ux_stock_item_company_norm_barcode_active"
      ON "stock_item" ("company_id", public.norm_dup_id("barcode"))
      WHERE "is_active" = true AND "barcode" IS NOT NULL AND public.norm_dup_id("barcode") <> '';
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_stock_item_company_norm_barcode_active', 'stock_item', 'active', 0, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'active', duplicate_group_count = 0, checked_at = now();
  ELSE
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_stock_item_company_norm_barcode_active', 'stock_item', 'pending_cleanup', v_dups, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'pending_cleanup', duplicate_group_count = v_dups, checked_at = now();
  END IF;

  -- 4. stock_group active sibling name
  SELECT count(*) INTO v_dups FROM (
    SELECT 1 FROM "stock_group"
    WHERE "is_active" = true AND public.norm_dup_key("name") <> ''
    GROUP BY "company_id", COALESCE("parent_id", v_nil), public.norm_dup_key("name") HAVING count(*) > 1
  ) t;
  IF v_dups = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "ux_stock_group_company_parent_norm_name_active"
      ON "stock_group" ("company_id", COALESCE("parent_id", '00000000-0000-0000-0000-000000000000'::uuid), public.norm_dup_key("name"))
      WHERE "is_active" = true AND public.norm_dup_key("name") <> '';
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_stock_group_company_parent_norm_name_active', 'stock_group', 'active', 0, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'active', duplicate_group_count = 0, checked_at = now();
  ELSE
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_stock_group_company_parent_norm_name_active', 'stock_group', 'pending_cleanup', v_dups, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'pending_cleanup', duplicate_group_count = v_dups, checked_at = now();
  END IF;

  -- 5. stock_category active sibling name
  SELECT count(*) INTO v_dups FROM (
    SELECT 1 FROM "stock_category"
    WHERE "is_active" = true AND public.norm_dup_key("name") <> ''
    GROUP BY "company_id", COALESCE("parent_id", v_nil), public.norm_dup_key("name") HAVING count(*) > 1
  ) t;
  IF v_dups = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "ux_stock_category_company_parent_norm_name_active"
      ON "stock_category" ("company_id", COALESCE("parent_id", '00000000-0000-0000-0000-000000000000'::uuid), public.norm_dup_key("name"))
      WHERE "is_active" = true AND public.norm_dup_key("name") <> '';
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_stock_category_company_parent_norm_name_active', 'stock_category', 'active', 0, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'active', duplicate_group_count = 0, checked_at = now();
  ELSE
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_stock_category_company_parent_norm_name_active', 'stock_category', 'pending_cleanup', v_dups, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'pending_cleanup', duplicate_group_count = v_dups, checked_at = now();
  END IF;

  -- 6. unit active name
  SELECT count(*) INTO v_dups FROM (
    SELECT 1 FROM "unit"
    WHERE "is_active" = true AND public.norm_dup_key("name") <> ''
    GROUP BY "company_id", public.norm_dup_key("name") HAVING count(*) > 1
  ) t;
  IF v_dups = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "ux_unit_company_norm_name_active"
      ON "unit" ("company_id", public.norm_dup_key("name"))
      WHERE "is_active" = true AND public.norm_dup_key("name") <> '';
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_unit_company_norm_name_active', 'unit', 'active', 0, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'active', duplicate_group_count = 0, checked_at = now();
  ELSE
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_unit_company_norm_name_active', 'unit', 'pending_cleanup', v_dups, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'pending_cleanup', duplicate_group_count = v_dups, checked_at = now();
  END IF;

  -- 7. unit active symbol
  SELECT count(*) INTO v_dups FROM (
    SELECT 1 FROM "unit"
    WHERE "is_active" = true AND "symbol" IS NOT NULL AND public.norm_dup_id("symbol") <> ''
    GROUP BY "company_id", public.norm_dup_id("symbol") HAVING count(*) > 1
  ) t;
  IF v_dups = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "ux_unit_company_norm_symbol_active"
      ON "unit" ("company_id", public.norm_dup_id("symbol"))
      WHERE "is_active" = true AND "symbol" IS NOT NULL AND public.norm_dup_id("symbol") <> '';
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_unit_company_norm_symbol_active', 'unit', 'active', 0, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'active', duplicate_group_count = 0, checked_at = now();
  ELSE
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_unit_company_norm_symbol_active', 'unit', 'pending_cleanup', v_dups, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'pending_cleanup', duplicate_group_count = v_dups, checked_at = now();
  END IF;

  -- 8. godown active name
  SELECT count(*) INTO v_dups FROM (
    SELECT 1 FROM "godown"
    WHERE "is_active" = true AND public.norm_dup_key("name") <> ''
    GROUP BY "company_id", public.norm_dup_key("name") HAVING count(*) > 1
  ) t;
  IF v_dups = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "ux_godown_company_norm_name_active"
      ON "godown" ("company_id", public.norm_dup_key("name"))
      WHERE "is_active" = true AND public.norm_dup_key("name") <> '';
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_godown_company_norm_name_active', 'godown', 'active', 0, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'active', duplicate_group_count = 0, checked_at = now();
  ELSE
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_godown_company_norm_name_active', 'godown', 'pending_cleanup', v_dups, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'pending_cleanup', duplicate_group_count = v_dups, checked_at = now();
  END IF;

  -- 9. godown active code
  SELECT count(*) INTO v_dups FROM (
    SELECT 1 FROM "godown"
    WHERE "is_active" = true AND "code" IS NOT NULL AND public.norm_dup_id("code") <> ''
    GROUP BY "company_id", public.norm_dup_id("code") HAVING count(*) > 1
  ) t;
  IF v_dups = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "ux_godown_company_norm_code_active"
      ON "godown" ("company_id", public.norm_dup_id("code"))
      WHERE "is_active" = true AND "code" IS NOT NULL AND public.norm_dup_id("code") <> '';
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_godown_company_norm_code_active', 'godown', 'active', 0, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'active', duplicate_group_count = 0, checked_at = now();
  ELSE
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_godown_company_norm_code_active', 'godown', 'pending_cleanup', v_dups, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'pending_cleanup', duplicate_group_count = v_dups, checked_at = now();
  END IF;

  -- 10. cost_centre active sibling name
  SELECT count(*) INTO v_dups FROM (
    SELECT 1 FROM "cost_centre"
    WHERE "status" = 'active' AND public.norm_dup_key("name") <> ''
    GROUP BY "company_id", COALESCE("parent_id", v_nil), public.norm_dup_key("name") HAVING count(*) > 1
  ) t;
  IF v_dups = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "ux_cost_centre_company_parent_norm_name_active"
      ON "cost_centre" ("company_id", COALESCE("parent_id", '00000000-0000-0000-0000-000000000000'::uuid), public.norm_dup_key("name"))
      WHERE "status" = 'active' AND public.norm_dup_key("name") <> '';
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_cost_centre_company_parent_norm_name_active', 'cost_centre', 'active', 0, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'active', duplicate_group_count = 0, checked_at = now();
  ELSE
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_cost_centre_company_parent_norm_name_active', 'cost_centre', 'pending_cleanup', v_dups, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'pending_cleanup', duplicate_group_count = v_dups, checked_at = now();
  END IF;

  -- 11. profit_centre active name
  SELECT count(*) INTO v_dups FROM (
    SELECT 1 FROM "profit_centre"
    WHERE "status" = 'active' AND public.norm_dup_key("name") <> ''
    GROUP BY "company_id", public.norm_dup_key("name") HAVING count(*) > 1
  ) t;
  IF v_dups = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "ux_profit_centre_company_norm_name_active"
      ON "profit_centre" ("company_id", public.norm_dup_key("name"))
      WHERE "status" = 'active' AND public.norm_dup_key("name") <> '';
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_profit_centre_company_norm_name_active', 'profit_centre', 'active', 0, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'active', duplicate_group_count = 0, checked_at = now();
  ELSE
    INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
    VALUES ('ux_profit_centre_company_norm_name_active', 'profit_centre', 'pending_cleanup', v_dups, now())
    ON CONFLICT ("index_name") DO UPDATE SET status = 'pending_cleanup', duplicate_group_count = v_dups, checked_at = now();
  END IF;
END $$;
