-- Wave 2: Add company-level TDS Deductor TAN and TCS Collector PAN to gst_settings

ALTER TABLE "gst_settings"
  ADD COLUMN IF NOT EXISTS "tds_deductor_tan" text,
  ADD COLUMN IF NOT EXISTS "tcs_collector_pan" text;
