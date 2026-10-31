-- Lane F follow-up: a reminder template is approved once, by a named person,
-- before any reminder built from it can be sent. Approval is recorded, never
-- assumed.

BEGIN;

ALTER TABLE "reminder_rule" ADD COLUMN IF NOT EXISTS "template_approved_at" timestamp;
ALTER TABLE "reminder_rule" ADD COLUMN IF NOT EXISTS "template_approved_by" text;

COMMIT;
