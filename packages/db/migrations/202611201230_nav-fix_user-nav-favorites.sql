-- Part B: Starred (Favorites) & User Navigation Preferences
-- Isolates both company_id AND user_id via RLS so User B in the same company cannot read or mutate User A's favorites.

CREATE TABLE IF NOT EXISTS user_nav_favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('nav', 'view', 'report', 'record')),
  target_key TEXT NOT NULL,
  custom_label TEXT CHECK (custom_label IS NULL OR char_length(custom_label) <= 32),
  position INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_user_nav_favorites_target UNIQUE (company_id, user_id, target_key)
);

CREATE INDEX IF NOT EXISTS idx_user_nav_favorites_position
  ON user_nav_favorites (company_id, user_id, position);

CREATE TABLE IF NOT EXISTS user_nav_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  goto_shortcuts_enabled BOOLEAN NOT NULL DEFAULT true,
  dismissed_first_star_nudge BOOLEAN NOT NULL DEFAULT false,
  dismissed_shortcut_nudge BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_user_nav_preferences_user UNIQUE (company_id, user_id)
);

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['user_nav_favorites', 'user_nav_preferences']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE tablename = tbl AND policyname = tbl || '_user_tenant_isolation'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON %I USING (company_id = current_setting(''app.company_id'', true)::uuid AND user_id = current_setting(''app.user_id'', true)) WITH CHECK (company_id = current_setting(''app.company_id'', true)::uuid AND user_id = current_setting(''app.user_id'', true))',
        tbl || '_user_tenant_isolation',
        tbl
      );
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO app', tbl);
    END IF;
  END LOOP;
END $$;
