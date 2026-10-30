-- W0: the demo company must be identifiable so the UI can show a "Demo company"
-- banner and a Delete demo action, and so no "Sample data" badge is needed
-- anywhere else. Only `pnpm seed:demo` sets this.

ALTER TABLE company
  ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN company.is_demo IS
  'True only for the synthetic company created by pnpm seed:demo. Never true for a real or imported company.';

-- A partial index keeps the "find my demo company" lookup cheap and leaves real
-- companies untouched.
CREATE UNIQUE INDEX IF NOT EXISTS uq_company_demo_per_owner
  ON company (owner_user_id)
  WHERE is_demo;
