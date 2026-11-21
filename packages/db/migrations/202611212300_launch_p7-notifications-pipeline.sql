-- Phase 7: Real-Time Notifications Pipeline, Preferences & Actionable Inbox

CREATE TABLE IF NOT EXISTS notification_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  actor_user_id text,
  entity_type text,
  entity_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_notification_event_dedupe
  ON notification_event (company_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notification_event_company_created
  ON notification_event (company_id, created_at DESC);

ALTER TABLE notification
  ADD COLUMN IF NOT EXISTS recipient_user_id text,
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'system',
  ADD COLUMN IF NOT EXISTS severity text NOT NULL DEFAULT 'info',
  ADD COLUMN IF NOT EXISTS entity_type text,
  ADD COLUMN IF NOT EXISTS entity_id text,
  ADD COLUMN IF NOT EXISTS action_type text,
  ADD COLUMN IF NOT EXISTS action_payload jsonb,
  ADD COLUMN IF NOT EXISTS action_resolved_at timestamptz,
  ADD COLUMN IF NOT EXISTS action_resolution text,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS event_id uuid REFERENCES notification_event(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_notification_company_recipient_created
  ON notification (company_id, recipient_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notification_company_category_archived
  ON notification (company_id, category, archived_at);

CREATE TABLE IF NOT EXISTS notification_preference (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  category text NOT NULL,
  in_app_enabled boolean NOT NULL DEFAULT true,
  email_mode text NOT NULL DEFAULT 'instant'
    CHECK (email_mode IN ('instant', 'daily_digest', 'off')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_notification_preference UNIQUE (company_id, user_id, category)
);

CREATE TABLE IF NOT EXISTS notification_delivery (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  notification_id uuid NOT NULL REFERENCES notification(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('in_app', 'email')),
  status text NOT NULL DEFAULT 'delivered'
    CHECK (status IN ('pending', 'delivered', 'skipped', 'failed')),
  error text,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notification_delivery_notification
  ON notification_delivery (company_id, notification_id);

DO $$
DECLARE
  tbl text;
  app_role text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['notification_event', 'notification_delivery']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE tablename = tbl AND policyname = tbl || '_tenant_isolation'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON %I USING (company_id = NULLIF(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK (company_id = NULLIF(current_setting(''app.company_id'', true), '''')::uuid)',
        tbl || '_tenant_isolation',
        tbl
      );
    END IF;
  END LOOP;

  ALTER TABLE notification_preference ENABLE ROW LEVEL SECURITY;
  ALTER TABLE notification_preference FORCE ROW LEVEL SECURITY;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'notification_preference' AND policyname = 'notification_preference_select_company'
  ) THEN
    CREATE POLICY notification_preference_select_company ON notification_preference
      FOR SELECT
      USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'notification_preference' AND policyname = 'notification_preference_write_user'
  ) THEN
    CREATE POLICY notification_preference_write_user ON notification_preference
      FOR ALL
      USING (
        company_id = NULLIF(current_setting('app.company_id', true), '')::uuid
        AND (
          NULLIF(current_setting('app.user_id', true), '') IS NULL
          OR user_id = current_setting('app.user_id', true)
        )
      )
      WITH CHECK (
        company_id = NULLIF(current_setting('app.company_id', true), '')::uuid
        AND (
          NULLIF(current_setting('app.user_id', true), '') IS NULL
          OR user_id = current_setting('app.user_id', true)
        )
      );
  END IF;

  FOREACH app_role IN ARRAY ARRAY['app', 'indisoftpro_app']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = app_role) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE notification_event, notification_preference, notification_delivery TO %I', app_role);
    END IF;
  END LOOP;
END $$;
