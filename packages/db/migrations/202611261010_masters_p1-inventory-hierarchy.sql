-- Masters & Inventory Phase 1A: Hierarchical Godowns, Stock Groups, Stock Categories & Units
-- Strictly additive, idempotent, safe on existing rows.

-- 1. Godowns (Warehouses / Locations) hierarchy, classification & report visibility
ALTER TABLE "godown"
  ADD COLUMN IF NOT EXISTS "parent_id" uuid REFERENCES "godown"("id") ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS "hierarchy_path" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "depth" integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "is_default" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_primary" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "godown_type" text NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS "allow_direct_stock" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "include_in_stock_reports" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "include_in_available_stock" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "rollup_to_parent_reports" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "branch_gstin_id" uuid,
  ADD COLUMN IF NOT EXISTS "branch_gstin" text,
  ADD COLUMN IF NOT EXISTS "city" text,
  ADD COLUMN IF NOT EXISTS "pincode" text,
  ADD COLUMN IF NOT EXISTS "manager_name" text,
  ADD COLUMN IF NOT EXISTS "contact_phone" text,
  ADD COLUMN IF NOT EXISTS "is_active" boolean NOT NULL DEFAULT true;

-- Backfill parent_id from legacy parent_name where matching within same company
UPDATE "godown" child
SET "parent_id" = parent."id"
FROM "godown" parent
WHERE child."company_id" = parent."company_id"
  AND child."parent_id" IS NULL
  AND child."parent_name" IS NOT NULL
  AND btrim(child."parent_name") <> ''
  AND lower(btrim(child."parent_name")) = lower(btrim(parent."name"))
  AND child."id" <> parent."id";

-- Backfill single default godown per company (Main Location first, else earliest created)
WITH ranked_godown AS (
  SELECT id, company_id,
         ROW_NUMBER() OVER (
           PARTITION BY company_id
           ORDER BY CASE WHEN lower(btrim(name)) = 'main location' THEN 0 ELSE 1 END, created_at ASC, id ASC
         ) AS rn
  FROM "godown"
  WHERE is_active = true
),
already_default AS (
  SELECT DISTINCT company_id FROM "godown" WHERE is_default = true
)
UPDATE "godown" g
SET "is_default" = true,
    "is_primary" = CASE WHEN g."parent_id" IS NULL THEN true ELSE g."is_primary" END
FROM ranked_godown rg
WHERE g."id" = rg."id"
  AND rg."rn" = 1
  AND NOT EXISTS (SELECT 1 FROM already_default ad WHERE ad.company_id = g.company_id);

-- Backfill hierarchy_path & depth for existing godowns
WITH RECURSIVE gd_tree AS (
  SELECT id, company_id, parent_id, id::text AS path, 1 AS depth
  FROM "godown"
  WHERE parent_id IS NULL
  UNION ALL
  SELECT c.id, c.company_id, c.parent_id, (t.path || '/' || c.id::text) AS path, t.depth + 1 AS depth
  FROM "godown" c
  JOIN gd_tree t ON t.id = c.parent_id AND t.company_id = c.company_id
  WHERE t.depth < 6 AND position(c.id::text in t.path) = 0
)
UPDATE "godown" g
SET "hierarchy_path" = t.path,
    "depth" = t.depth
FROM gd_tree t
WHERE g."id" = t.id
  AND (g."hierarchy_path" = '' OR g."hierarchy_path" IS NULL);

UPDATE "godown"
SET "hierarchy_path" = "id"::text,
    "depth" = 1
WHERE "hierarchy_path" = '' OR "hierarchy_path" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "uq_godown_company_default"
  ON "godown" ("company_id")
  WHERE "is_default" = true;

CREATE INDEX IF NOT EXISTS "idx_godown_company_parent"
  ON "godown" ("company_id", "parent_id");

CREATE INDEX IF NOT EXISTS "idx_godown_company_path"
  ON "godown" ("company_id", "hierarchy_path");

-- 2. Units of Measurement normalized FKs & active status
ALTER TABLE "unit"
  ADD COLUMN IF NOT EXISTS "base_unit_id" uuid REFERENCES "unit"("id") ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS "secondary_unit_id" uuid REFERENCES "unit"("id") ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS "is_active" boolean NOT NULL DEFAULT true;

UPDATE "unit" child
SET "base_unit_id" = base."id"
FROM "unit" base
WHERE child."company_id" = base."company_id"
  AND child."is_simple" = false
  AND child."base_unit_id" IS NULL
  AND child."base_unit" IS NOT NULL
  AND (lower(btrim(base."symbol")) = lower(btrim(child."base_unit"))
       OR lower(btrim(base."name")) = lower(btrim(child."base_unit")))
  AND child."id" <> base."id";

UPDATE "unit" child
SET "secondary_unit_id" = sec."id"
FROM "unit" sec
WHERE child."company_id" = sec."company_id"
  AND child."is_simple" = false
  AND child."secondary_unit_id" IS NULL
  AND child."additional_unit" IS NOT NULL
  AND (lower(btrim(sec."symbol")) = lower(btrim(child."additional_unit"))
       OR lower(btrim(sec."name")) = lower(btrim(child."additional_unit")))
  AND child."id" <> sec."id";

CREATE INDEX IF NOT EXISTS "idx_unit_company_active"
  ON "unit" ("company_id", "is_active");

-- 3. Stock Groups hierarchy, quantity rollup & GST/valuation defaults
ALTER TABLE "stock_group"
  ADD COLUMN IF NOT EXISTS "hierarchy_path" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "depth" integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "should_quantities_be_added" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "default_hsn_sac" text,
  ADD COLUMN IF NOT EXISTS "default_gst_taxability" text,
  ADD COLUMN IF NOT EXISTS "default_gst_rate" numeric(5, 2),
  ADD COLUMN IF NOT EXISTS "default_valuation_method" text,
  ADD COLUMN IF NOT EXISTS "is_active" boolean NOT NULL DEFAULT true;

WITH RECURSIVE sg_tree AS (
  SELECT id, company_id, parent_id, id::text AS path, 1 AS depth
  FROM "stock_group"
  WHERE parent_id IS NULL
  UNION ALL
  SELECT c.id, c.company_id, c.parent_id, (t.path || '/' || c.id::text) AS path, t.depth + 1 AS depth
  FROM "stock_group" c
  JOIN sg_tree t ON t.id = c.parent_id AND t.company_id = c.company_id
  WHERE t.depth < 6 AND position(c.id::text in t.path) = 0
)
UPDATE "stock_group" sg
SET "hierarchy_path" = t.path,
    "depth" = t.depth
FROM sg_tree t
WHERE sg."id" = t.id
  AND (sg."hierarchy_path" = '' OR sg."hierarchy_path" IS NULL);

UPDATE "stock_group"
SET "hierarchy_path" = "id"::text,
    "depth" = 1
WHERE "hierarchy_path" = '' OR "hierarchy_path" IS NULL;

CREATE INDEX IF NOT EXISTS "idx_stock_group_company_parent"
  ON "stock_group" ("company_id", "parent_id");

-- 4. Stock Categories hierarchy, description & active status
ALTER TABLE "stock_category"
  ADD COLUMN IF NOT EXISTS "parent_id" uuid REFERENCES "stock_category"("id") ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS "hierarchy_path" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "depth" integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "description" text,
  ADD COLUMN IF NOT EXISTS "is_active" boolean NOT NULL DEFAULT true;

UPDATE "stock_category" child
SET "parent_id" = parent."id"
FROM "stock_category" parent
WHERE child."company_id" = parent."company_id"
  AND child."parent_id" IS NULL
  AND child."parent_name" IS NOT NULL
  AND btrim(child."parent_name") <> ''
  AND lower(btrim(child."parent_name")) = lower(btrim(parent."name"))
  AND child."id" <> parent."id";

WITH RECURSIVE sc_tree AS (
  SELECT id, company_id, parent_id, id::text AS path, 1 AS depth
  FROM "stock_category"
  WHERE parent_id IS NULL
  UNION ALL
  SELECT c.id, c.company_id, c.parent_id, (t.path || '/' || c.id::text) AS path, t.depth + 1 AS depth
  FROM "stock_category" c
  JOIN sc_tree t ON t.id = c.parent_id AND t.company_id = c.company_id
  WHERE t.depth < 6 AND position(c.id::text in t.path) = 0
)
UPDATE "stock_category" sc
SET "hierarchy_path" = t.path,
    "depth" = t.depth
FROM sc_tree t
WHERE sc."id" = t.id
  AND (sc."hierarchy_path" = '' OR sc."hierarchy_path" IS NULL);

UPDATE "stock_category"
SET "hierarchy_path" = "id"::text,
    "depth" = 1
WHERE "hierarchy_path" = '' OR "hierarchy_path" IS NULL;

CREATE INDEX IF NOT EXISTS "idx_stock_category_company_parent"
  ON "stock_category" ("company_id", "parent_id");
