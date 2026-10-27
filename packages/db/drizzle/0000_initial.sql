-- Company table
CREATE TABLE IF NOT EXISTS "company" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"legal_name" text NOT NULL,
	"trade_name" text,
	"created_at" timestamp NOT NULL DEFAULT NOW(),
	"updated_at" timestamp NOT NULL DEFAULT NOW()
);

-- Membership table
CREATE TABLE IF NOT EXISTS "membership" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"is_active" boolean NOT NULL DEFAULT true,
	"created_at" timestamp NOT NULL DEFAULT NOW(),
	"updated_at" timestamp NOT NULL DEFAULT NOW()
);

-- Fiscal year table
CREATE TABLE IF NOT EXISTS "fiscal_year" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
	"name" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"is_closed" boolean NOT NULL DEFAULT false,
	"created_at" timestamp NOT NULL DEFAULT NOW(),
	"updated_at" timestamp NOT NULL DEFAULT NOW()
);

-- Audit log table
CREATE TABLE IF NOT EXISTS "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
	"user_id" text NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"changes" jsonb NOT NULL,
	"created_at" timestamp NOT NULL DEFAULT NOW()
);

-- Idempotency key table
CREATE TABLE IF NOT EXISTS "idempotency_key" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"key" text NOT NULL UNIQUE,
	"response" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp NOT NULL DEFAULT NOW()
);

-- Enable RLS on all company tables
ALTER TABLE "company" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "membership" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fiscal_year" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;

-- RLS policy for company: users can only access their own companies
CREATE POLICY "company_isolation" ON "company"
	FOR ALL
	USING (
		current_setting('app.user_id', true) IS NOT NULL
		AND (
			id IN (
				SELECT company_id FROM membership
				WHERE user_id = current_setting('app.user_id', true)
					AND is_active = true
			)
			OR owner_user_id = current_setting('app.user_id', true)
		)
	);

-- RLS policy for membership: users can only access their own memberships
CREATE POLICY "membership_isolation" ON "membership"
	FOR ALL
	USING (
		current_setting('app.user_id', true) IS NOT NULL
		AND user_id = current_setting('app.user_id', true)
	);

-- RLS policy for fiscal_year: users can only access fiscal years of their companies
CREATE POLICY "fiscal_year_isolation" ON "fiscal_year"
	FOR ALL
	USING (
		current_setting('app.user_id', true) IS NOT NULL
		AND company_id IN (
			SELECT company_id FROM membership
			WHERE user_id = current_setting('app.user_id', true)
				AND is_active = true
		)
	);

-- RLS policy for audit_log: users can only access audit logs of their companies
CREATE POLICY "audit_log_isolation" ON "audit_log"
	FOR ALL
	USING (
		current_setting('app.user_id', true) IS NOT NULL
		AND company_id IN (
			SELECT company_id FROM membership
			WHERE user_id = current_setting('app.user_id', true)
				AND is_active = true
		)
	);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS "idx_membership_user_id" ON "membership"("user_id");
CREATE INDEX IF NOT EXISTS "idx_membership_company_id" ON "membership"("company_id");
CREATE INDEX IF NOT EXISTS "idx_fiscal_year_company_id" ON "fiscal_year"("company_id");
CREATE INDEX IF NOT EXISTS "idx_audit_log_company_id" ON "audit_log"("company_id");
CREATE INDEX IF NOT EXISTS "idx_audit_log_entity" ON "audit_log"("entity_type", "entity_id");
CREATE INDEX IF NOT EXISTS "idx_idempotency_key_key" ON "idempotency_key"("key");
CREATE INDEX IF NOT EXISTS "idx_idempotency_key_expires" ON "idempotency_key"("expires_at");
