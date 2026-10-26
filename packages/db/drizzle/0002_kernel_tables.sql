-- Account Group table
CREATE TABLE IF NOT EXISTS "account_group" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
	"name" text NOT NULL,
	"code" text,
	"parent_id" uuid,
	"nature" text NOT NULL,
	"created_at" timestamp NOT NULL DEFAULT NOW(),
	"updated_at" timestamp NOT NULL DEFAULT NOW()
);

-- Account table
CREATE TABLE IF NOT EXISTS "account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
	"account_group_id" uuid NOT NULL REFERENCES "account_group"("id"),
	"name" text NOT NULL,
	"code" text,
	"is_system" boolean NOT NULL DEFAULT false,
	"opening_balance" numeric(18,2) NOT NULL DEFAULT '0.00',
	"opening_balance_type" text NOT NULL DEFAULT 'Dr',
	"created_at" timestamp NOT NULL DEFAULT NOW(),
	"updated_at" timestamp NOT NULL DEFAULT NOW()
);

-- Numbering Sequence table
CREATE TABLE IF NOT EXISTS "numbering_sequence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
	"voucher_type" text NOT NULL,
	"prefix" text NOT NULL,
	"current_value" integer NOT NULL DEFAULT 0,
	"suffix" text,
	"padding" integer NOT NULL DEFAULT 5,
	"created_at" timestamp NOT NULL DEFAULT NOW(),
	"updated_at" timestamp NOT NULL DEFAULT NOW()
);

-- Period Lock table
CREATE TABLE IF NOT EXISTS "period_lock" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
	"locked_upto_date" date NOT NULL,
	"created_at" timestamp NOT NULL DEFAULT NOW(),
	"updated_at" timestamp NOT NULL DEFAULT NOW()
);

-- Voucher table
CREATE TABLE IF NOT EXISTS "voucher" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
	"voucher_type" text NOT NULL,
	"voucher_number" text NOT NULL,
	"date" date NOT NULL,
	"narration" text,
	"status" text NOT NULL DEFAULT 'draft',
	"reference_id" uuid,
	"created_by" text NOT NULL,
	"created_at" timestamp NOT NULL DEFAULT NOW(),
	"updated_at" timestamp NOT NULL DEFAULT NOW()
);

-- Voucher Line table
CREATE TABLE IF NOT EXISTS "voucher_line" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
	"voucher_id" uuid NOT NULL REFERENCES "voucher"("id") ON DELETE CASCADE,
	"account_id" uuid NOT NULL REFERENCES "account"("id"),
	"debit" numeric(18,2) NOT NULL DEFAULT '0.00',
	"credit" numeric(18,2) NOT NULL DEFAULT '0.00',
	"narration" text,
	"created_at" timestamp NOT NULL DEFAULT NOW()
);

-- Account Balance projection table
CREATE TABLE IF NOT EXISTS "account_balance" (
	"company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
	"account_id" uuid NOT NULL REFERENCES "account"("id"),
	"debit_total" numeric(18,2) NOT NULL DEFAULT '0.00',
	"credit_total" numeric(18,2) NOT NULL DEFAULT '0.00',
	"net_balance" numeric(18,2) NOT NULL DEFAULT '0.00',
	"net_balance_type" text NOT NULL DEFAULT 'Dr',
	"updated_at" timestamp NOT NULL DEFAULT NOW(),
	CONSTRAINT "account_balance_pkey" PRIMARY KEY ("company_id", "account_id")
);
