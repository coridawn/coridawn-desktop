-- Phase 1 Launch Blocker Fix: Authentication, Passkeys, Email OTP, Device Sessions & Account Security

ALTER TABLE "user"
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS preferred_language TEXT NOT NULL DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS number_format TEXT NOT NULL DEFAULT 'indian',
  ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  ADD COLUMN IF NOT EXISTS default_company_id UUID,
  ADD COLUMN IF NOT EXISTS recovery_email TEXT,
  ADD COLUMN IF NOT EXISTS recovery_email_verified_at TIMESTAMP,
  ADD COLUMN IF NOT EXISTS passkey_nudge_snoozed_until TIMESTAMP,
  ADD COLUMN IF NOT EXISTS password_hash TEXT,
  ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMP,
  ADD COLUMN IF NOT EXISTS totp_secret TEXT,
  ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deletion_requested_at TIMESTAMP,
  ADD COLUMN IF NOT EXISTS deletion_cooling_off_ends_at TIMESTAMP,
  ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMP;

ALTER TABLE session
  ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMP NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS remember_me BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS step_up_verified_at TIMESTAMP,
  ADD COLUMN IF NOT EXISTS device_name TEXT,
  ADD COLUMN IF NOT EXISTS location_hint TEXT,
  ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMP;

CREATE INDEX IF NOT EXISTS idx_session_user_active
  ON session (user_id, revoked_at, expires_at);

CREATE TABLE IF NOT EXISTS user_passkey (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL DEFAULT 0,
  device_type TEXT NOT NULL DEFAULT 'singleDevice',
  backed_up BOOLEAN NOT NULL DEFAULT false,
  transports JSONB NOT NULL DEFAULT '[]'::jsonb,
  name TEXT NOT NULL DEFAULT 'Passkey',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_user_passkey_user_id
  ON user_passkey (user_id);

CREATE TABLE IF NOT EXISTS auth_email_otp (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'login',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  expires_at TIMESTAMP NOT NULL,
  resend_available_at TIMESTAMP NOT NULL,
  consumed_at TIMESTAMP,
  ip_address TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_email_otp_lookup
  ON auth_email_otp (email, purpose, created_at DESC);

CREATE TABLE IF NOT EXISTS user_security_event (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT,
  email TEXT,
  event_type TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_security_event_user
  ON user_security_event (user_id, created_at DESC);
