-- Additive migration for persistent AI Copilot Staged Workspace Changes & auditability.
CREATE TABLE IF NOT EXISTS ai_staged_changes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  chat_id UUID REFERENCES ai_chat(id) ON DELETE SET NULL,
  ai_request_id TEXT,
  idempotency_key TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_review',
  label TEXT NOT NULL,
  summary TEXT NOT NULL,
  route_hint TEXT NOT NULL DEFAULT '/',
  staged_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  user_edited_payload JSONB,
  user_edited_diff JSONB,
  validation_warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
  published_entity_id TEXT,
  published_href TEXT,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS ai_staged_changes_company_idemp_uidx
  ON ai_staged_changes (company_id, idempotency_key);

CREATE INDEX IF NOT EXISTS ai_staged_changes_company_status_idx
  ON ai_staged_changes (company_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS ai_staged_changes_company_chat_idx
  ON ai_staged_changes (company_id, chat_id);

ALTER TABLE ai_staged_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_staged_changes FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_staged_changes_tenant_isolation ON ai_staged_changes;
CREATE POLICY ai_staged_changes_tenant_isolation ON ai_staged_changes
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
