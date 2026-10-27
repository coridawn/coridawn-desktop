-- Add active_company_id column to session table
ALTER TABLE "session" ADD COLUMN IF NOT EXISTS "active_company_id" text;

-- Index for performance
CREATE INDEX IF NOT EXISTS "idx_session_active_company_id" ON "session"("active_company_id");
