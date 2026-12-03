ALTER TABLE company_security_policy
  ADD COLUMN IF NOT EXISTS recommend_secure_authentication boolean NOT NULL DEFAULT true;
