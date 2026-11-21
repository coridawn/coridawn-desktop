-- Phase 2 Launch Blocker Fix: Company URL Handles, Multi-Company Chooser, Resumable Onboarding & Team Invitations

ALTER TABLE "user"
  ADD COLUMN IF NOT EXISTS auto_open_single_company BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE company
  ADD COLUMN IF NOT EXISTS handle TEXT,
  ADD COLUMN IF NOT EXISTS previous_handles JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMP;

DO $$
DECLARE
  rec RECORD;
  base_slug TEXT;
  candidate TEXT;
  suffix_num INT;
  reserved TEXT[] := ARRAY[
    'new', 'choose', 'onboarding', 'settings', 'account', 'api', 'admin',
    'dev', 'auth', 'invite', 'pay', 'share', 'billing', 'sign-in', 'logout', 'c'
  ];
BEGIN
  FOR rec IN
    SELECT id, legal_name, trade_name, handle
    FROM company
    ORDER BY is_demo DESC, created_at ASC, id ASC
  LOOP
    IF rec.handle IS NOT NULL AND rec.handle ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$' THEN
      CONTINUE;
    END IF;

    IF rec.legal_name ILIKE 'Aranya Crafts%' THEN
      base_slug := 'aranya-crafts';
    ELSIF rec.legal_name ILIKE 'Sharma Tiffin%' THEN
      base_slug := 'sharma-tiffin';
    ELSE
      base_slug := TRIM(
        BOTH '-' FROM REGEXP_REPLACE(
          LOWER(COALESCE(NULLIF(rec.trade_name, ''), rec.legal_name, 'company')),
          '[^a-z0-9]+',
          '-',
          'g'
        )
      );
      base_slug := TRIM(TRAILING '-' FROM LEFT(base_slug, 50));
      IF base_slug = '' OR LENGTH(base_slug) < 3 THEN
        base_slug := 'co-' || LEFT(REPLACE(rec.id::text, '-', ''), 6);
      ELSIF base_slug = ANY(reserved) THEN
        base_slug := base_slug || '-co';
      END IF;
    END IF;

    candidate := base_slug;
    suffix_num := 2;
    WHILE EXISTS (
      SELECT 1 FROM company c2 WHERE c2.handle = candidate AND c2.id <> rec.id
    ) LOOP
      candidate := TRIM(TRAILING '-' FROM LEFT(base_slug, 48)) || '-' || suffix_num::text;
      suffix_num := suffix_num + 1;
    END LOOP;

    UPDATE company
    SET handle = candidate,
        onboarding_completed_at = COALESCE(onboarding_completed_at, created_at)
    WHERE id = rec.id;
  END LOOP;
END $$;

ALTER TABLE company
  ALTER COLUMN handle SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_company_handle
  ON company (handle);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_company_handle_format'
  ) THEN
    ALTER TABLE company
      ADD CONSTRAINT chk_company_handle_format
      CHECK (handle ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION set_company_handle_default()
RETURNS TRIGGER AS $$
DECLARE
  base_slug TEXT;
  candidate TEXT;
  suffix_num INT := 2;
  reserved TEXT[] := ARRAY[
    'new', 'choose', 'onboarding', 'settings', 'account', 'api', 'admin',
    'dev', 'auth', 'invite', 'pay', 'share', 'billing', 'sign-in', 'logout', 'c'
  ];
BEGIN
  IF NEW.handle IS NULL OR BTRIM(NEW.handle) = '' THEN
    base_slug := TRIM(
      BOTH '-' FROM REGEXP_REPLACE(
        LOWER(COALESCE(NULLIF(NEW.trade_name, ''), NEW.legal_name, 'company')),
        '[^a-z0-9]+',
        '-',
        'g'
      )
    );
    base_slug := TRIM(TRAILING '-' FROM LEFT(base_slug, 50));
    IF base_slug = '' OR LENGTH(base_slug) < 3 THEN
      base_slug := 'co-' || LEFT(REPLACE(COALESCE(NEW.id, gen_random_uuid())::text, '-', ''), 6);
    ELSIF base_slug = ANY(reserved) THEN
      base_slug := base_slug || '-co';
    END IF;
    candidate := base_slug;
    WHILE EXISTS (SELECT 1 FROM company c2 WHERE c2.handle = candidate) LOOP
      candidate := TRIM(TRAILING '-' FROM LEFT(base_slug, 48)) || '-' || suffix_num::text;
      suffix_num := suffix_num + 1;
    END LOOP;
    NEW.handle := candidate;
  ELSE
    NEW.handle := LOWER(BTRIM(NEW.handle));
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_company_default_handle ON company;
CREATE TRIGGER trg_company_default_handle
  BEFORE INSERT ON company
  FOR EACH ROW
  EXECUTE FUNCTION set_company_handle_default();

CREATE TABLE IF NOT EXISTS company_invitation (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL,
  is_external_accountant BOOLEAN NOT NULL DEFAULT false,
  invited_by_user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMP NOT NULL,
  accepted_at TIMESTAMP,
  accepted_by_user_id TEXT,
  revoked_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_company_invitation_company_email
  ON company_invitation (company_id, LOWER(email));

CREATE INDEX IF NOT EXISTS idx_company_invitation_token_hash
  ON company_invitation (token_hash);

ALTER TABLE company_invitation ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_invitation FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS company_invitation_isolation ON company_invitation;
CREATE POLICY company_invitation_isolation ON company_invitation
  USING (
    company_id::text = current_setting('app.company_id', true)
    OR (
      NULLIF(current_setting('app.invitation_token_hash', true), '') IS NOT NULL
      AND token_hash = current_setting('app.invitation_token_hash', true)
    )
  )
  WITH CHECK (
    company_id::text = current_setting('app.company_id', true)
    OR (
      NULLIF(current_setting('app.invitation_token_hash', true), '') IS NOT NULL
      AND token_hash = current_setting('app.invitation_token_hash', true)
    )
  );

CREATE TABLE IF NOT EXISTS user_onboarding_state (
  user_id TEXT PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  current_step INTEGER NOT NULL DEFAULT 1,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
