-- Wave 2: Master Data Parity (Unit UQC, Godown Code/Address/State, Batch Expiry Index)

ALTER TABLE "unit"
  ADD COLUMN IF NOT EXISTS "uqc" text;

UPDATE "unit"
SET "uqc" = CASE
  WHEN upper(trim(coalesce("original_name", ''))) ~ '^[A-Z]{3}(?:-|$|\s)' THEN upper(substring(trim("original_name") from '^([A-Z]{3})'))
  WHEN lower(coalesce("symbol", "name")) IN ('nos', 'no', 'number', 'numbers') THEN 'NOS'
  WHEN lower(coalesce("symbol", "name")) IN ('kg', 'kgs', 'kilogram', 'kilograms') THEN 'KGS'
  WHEN lower(coalesce("symbol", "name")) IN ('pcs', 'pc', 'piece', 'pieces') THEN 'PCS'
  WHEN lower(coalesce("symbol", "name")) IN ('m', 'mtr', 'meter', 'metre', 'meters', 'metres') THEN 'MTR'
  WHEN lower(coalesce("symbol", "name")) IN ('l', 'ltr', 'litre', 'litres', 'liter', 'liters') THEN 'LTR'
  WHEN lower(coalesce("symbol", "name")) IN ('box', 'boxes') THEN 'BOX'
  WHEN lower(coalesce("symbol", "name")) IN ('bag', 'bags') THEN 'BAG'
  WHEN lower(coalesce("symbol", "name")) IN ('set', 'sets') THEN 'SET'
  WHEN lower(coalesce("symbol", "name")) IN ('doz', 'dozen') THEN 'DOZ'
  WHEN lower(coalesce("symbol", "name")) IN ('gm', 'gms', 'g', 'gram', 'grams') THEN 'GMS'
  WHEN lower(coalesce("symbol", "name")) IN ('mt', 'mts', 'ton', 'tonne') THEN 'MTS'
  WHEN lower(coalesce("symbol", "name")) IN ('sqft', 'sqf') THEN 'SQF'
  WHEN lower(coalesce("symbol", "name")) IN ('sqm') THEN 'SQM'
  WHEN lower(coalesce("symbol", "name")) IN ('rol', 'roll', 'rolls') THEN 'ROL'
  WHEN lower(coalesce("symbol", "name")) IN ('hrs', 'hr', 'hour', 'hours') THEN 'OTH'
  ELSE 'OTH'
END
WHERE "uqc" IS NULL;

ALTER TABLE "godown"
  ADD COLUMN IF NOT EXISTS "code" text,
  ADD COLUMN IF NOT EXISTS "address" text,
  ADD COLUMN IF NOT EXISTS "state_code" text;

CREATE INDEX IF NOT EXISTS "stock_movement_batch_expiry_idx"
  ON "stock_movement" ("company_id", "stock_item_id", "batch_name", "expiry_date");
