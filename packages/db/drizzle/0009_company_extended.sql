-- 0009: Extend company table with onboarding fields
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "business_type" text;
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "gstin" text;
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "pan" text;
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "state_code" text;
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "address" text;
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "email" text;
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "phone" text;
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "currency" text NOT NULL DEFAULT 'INR';
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "number_format" text NOT NULL DEFAULT 'indian';
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "books_begin_date" text;
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "logo_url" text;
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "logo_seed" text;
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "import_source" text;
