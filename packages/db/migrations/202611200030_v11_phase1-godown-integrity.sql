-- v11 Phase 1: Multi-godown integrity, multi-PO GRN join table, and optimistic concurrency versions
-- Forward-only, idempotent on existing rows.

ALTER TABLE company
  ADD COLUMN IF NOT EXISTS multi_godown_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS constitution_other text;

-- Backfill multi_godown_enabled for companies that already have more than 1 godown
UPDATE company
SET multi_godown_enabled = true
WHERE id IN (
  SELECT company_id
  FROM godown
  GROUP BY company_id
  HAVING COUNT(*) > 1
);

-- Optimistic concurrency version columns
ALTER TABLE purchase_order
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

ALTER TABLE goods_receipt_note
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS idempotency_key text;

ALTER TABLE stock_item
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

ALTER TABLE voucher
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

CREATE UNIQUE INDEX IF NOT EXISTS ux_grn_company_idempotency_key
  ON goods_receipt_note (company_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Line-level PO reference on grn_line
ALTER TABLE grn_line
  ADD COLUMN IF NOT EXISTS purchase_order_id uuid REFERENCES purchase_order(id) ON DELETE SET NULL;

-- Backfill grn_line.purchase_order_id from purchase_order_line or parent GRN
UPDATE grn_line gl
SET purchase_order_id = pol.purchase_order_id
FROM purchase_order_line pol
WHERE gl.purchase_order_line_id = pol.id
  AND gl.purchase_order_id IS NULL;

UPDATE grn_line gl
SET purchase_order_id = g.purchase_order_id
FROM goods_receipt_note g
WHERE gl.grn_id = g.id
  AND gl.purchase_order_id IS NULL
  AND g.purchase_order_id IS NOT NULL;

-- Join table for multi-PO GRNs with strict tenant RLS
CREATE TABLE IF NOT EXISTS grn_purchase_order (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  grn_id uuid NOT NULL REFERENCES goods_receipt_note(id) ON DELETE CASCADE,
  purchase_order_id uuid NOT NULL REFERENCES purchase_order(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_grn_purchase_order_pair
  ON grn_purchase_order (company_id, grn_id, purchase_order_id);

CREATE INDEX IF NOT EXISTS ix_grn_purchase_order_po
  ON grn_purchase_order (company_id, purchase_order_id);

CREATE INDEX IF NOT EXISTS ix_grn_line_godown
  ON grn_line (company_id, godown_id);

CREATE INDEX IF NOT EXISTS ix_stock_movement_godown
  ON stock_movement (company_id, stock_item_id, godown_id);

ALTER TABLE grn_purchase_order ENABLE ROW LEVEL SECURITY;
ALTER TABLE grn_purchase_order FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS grn_purchase_order_tenant_isolation ON grn_purchase_order;
CREATE POLICY grn_purchase_order_tenant_isolation
  ON grn_purchase_order
  USING (company_id = current_setting('app.current_company_id', true)::uuid)
  WITH CHECK (company_id = current_setting('app.current_company_id', true)::uuid);

-- Backfill existing GRN -> PO links into grn_purchase_order
INSERT INTO grn_purchase_order (company_id, grn_id, purchase_order_id)
SELECT g.company_id, g.id, g.purchase_order_id
FROM goods_receipt_note g
WHERE g.purchase_order_id IS NOT NULL
ON CONFLICT (company_id, grn_id, purchase_order_id) DO NOTHING;

-- Backfill NULL godown_id on stock_opening & stock_movement for existing single-godown rows
WITH first_godown AS (
  SELECT DISTINCT ON (company_id) company_id, id AS godown_id, name AS godown_name
  FROM godown
  ORDER BY company_id, CASE WHEN lower(name) = 'main location' THEN 0 ELSE 1 END, created_at ASC
)
UPDATE stock_opening so
SET godown_id = fg.godown_id,
    godown_name = COALESCE(so.godown_name, fg.godown_name)
FROM first_godown fg
WHERE so.company_id = fg.company_id
  AND so.godown_id IS NULL;

WITH first_godown AS (
  SELECT DISTINCT ON (company_id) company_id, id AS godown_id
  FROM godown
  ORDER BY company_id, CASE WHEN lower(name) = 'main location' THEN 0 ELSE 1 END, created_at ASC
)
UPDATE stock_movement sm
SET godown_id = fg.godown_id
FROM first_godown fg
WHERE sm.company_id = fg.company_id
  AND sm.godown_id IS NULL;
