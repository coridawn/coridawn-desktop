-- WorkHub M5: Team Board (work_task, work_task_comment, work_task_event, task_routing_rule, task_view_pref)
-- RLS enforced via app.company_id on every company-scoped table; zero financial amounts stored in tasks.

CREATE TABLE IF NOT EXISTS "work_task" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "status" text NOT NULL DEFAULT 'todo' CHECK ("status" IN ('todo', 'doing', 'review', 'done')),
  "priority" text NOT NULL DEFAULT 'medium' CHECK ("priority" IN ('low', 'medium', 'high', 'urgent')),
  "assignee_id" text,
  "assignee_role" text,
  "due_date" date,
  "labels" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "source" text NOT NULL DEFAULT 'manual' CHECK ("source" IN ('manual', 'auto')),
  "source_key" text,
  "source_ref" jsonb,
  "position" numeric(18, 6) NOT NULL DEFAULT 1000.000000,
  "version" integer NOT NULL DEFAULT 1 CHECK ("version" >= 1),
  "created_by" text NOT NULL,
  "completed_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "deleted_at" timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_work_task_auto_source_key"
  ON "work_task" ("company_id", "source_key")
  WHERE "source" = 'auto' AND "source_key" IS NOT NULL AND "deleted_at" IS NULL;

CREATE INDEX IF NOT EXISTS "idx_work_task_company_status_pos"
  ON "work_task" ("company_id", "status", "position")
  WHERE "deleted_at" IS NULL;

CREATE INDEX IF NOT EXISTS "idx_work_task_company_assignee_due"
  ON "work_task" ("company_id", "assignee_id", "due_date")
  WHERE "deleted_at" IS NULL;

CREATE TABLE IF NOT EXISTS "work_task_comment" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "task_id" uuid NOT NULL REFERENCES "work_task"("id") ON DELETE CASCADE,
  "author_id" text NOT NULL,
  "body" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "deleted_at" timestamptz
);

CREATE INDEX IF NOT EXISTS "idx_work_task_comment_task"
  ON "work_task_comment" ("company_id", "task_id", "created_at")
  WHERE "deleted_at" IS NULL;

CREATE TABLE IF NOT EXISTS "work_task_event" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "seq" bigserial NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "task_id" uuid REFERENCES "work_task"("id") ON DELETE CASCADE,
  "actor_id" text NOT NULL,
  "event_type" text NOT NULL,
  "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_work_task_event_company_seq"
  ON "work_task_event" ("company_id", "seq");

CREATE INDEX IF NOT EXISTS "idx_work_task_event_task_created"
  ON "work_task_event" ("company_id", "task_id", "created_at");

CREATE TABLE IF NOT EXISTS "task_routing_rule" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "signal_type" text NOT NULL,
  "target_role" text NOT NULL CHECK ("target_role" IN ('owner', 'admin', 'accountant', 'staff')),
  "target_user_id" text,
  "default_priority" text NOT NULL DEFAULT 'medium' CHECK ("default_priority" IN ('low', 'medium', 'high', 'urgent')),
  "enabled" boolean NOT NULL DEFAULT true,
  "updated_by" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "uq_task_routing_rule_company_signal" UNIQUE ("company_id", "signal_type")
);

CREATE TABLE IF NOT EXISTS "task_view_pref" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "active_view" text NOT NULL DEFAULT 'board' CHECK ("active_view" IN ('board', 'list', 'my_day', 'team')),
  "filters" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "uq_task_view_pref_company_user" UNIQUE ("company_id", "user_id")
);

-- RLS FORCE + Policies + App Role Grants
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['work_task', 'work_task_comment', 'work_task_event', 'task_routing_rule', 'task_view_pref']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', t || '_tenant_isolation', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING ("company_id"::text = current_setting(''app.company_id'', true)) WITH CHECK ("company_id"::text = current_setting(''app.company_id'', true))',
      t || '_tenant_isolation',
      t
    );
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
      IF t = 'work_task_event' THEN
        EXECUTE format('GRANT SELECT, INSERT ON TABLE %I TO "app"', t);
      ELSE
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I TO "app"', t);
      END IF;
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT USAGE, SELECT ON SEQUENCE "work_task_event_seq_seq" TO "app";
  END IF;
END $$;

-- Strictly tenant-verified teammate lookup so non-BYPASSRLS `app` role can resolve assignees
-- within its own active company without exposing membership rows across tenants.
CREATE OR REPLACE FUNCTION work_hub_company_members(p_company_id uuid)
RETURNS TABLE(user_id text, name text, email text, role text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company text := current_setting('app.company_id', true);
  v_user text := current_setting('app.user_id', true);
BEGIN
  IF v_company IS NULL OR v_user IS NULL OR v_company <> p_company_id::text THEN
    RETURN;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM membership m0
    WHERE m0.company_id = p_company_id
      AND m0.user_id = v_user
      AND m0.is_active = true
  ) THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT m.user_id, u.name, u.email, m.role
  FROM membership m
  LEFT JOIN "user" u ON u.id = m.user_id
  WHERE m.company_id = p_company_id
    AND m.is_active = true
  ORDER BY m.created_at ASC;
END;
$$;

REVOKE ALL ON FUNCTION work_hub_company_members(uuid) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT EXECUTE ON FUNCTION work_hub_company_members(uuid) TO "app";
  END IF;
END $$;
