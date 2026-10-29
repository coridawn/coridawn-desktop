-- 0013: Harden audit_log so the application role can only append to it.
-- Forward-only. Applied migrations are never edited.
--
-- CAS-008 (AI-VERIFIED): the audit trail must record every create/alter/delete/merge
-- on masters and vouchers and must not be disableable by any role or setting.
-- The app role keeps SELECT (Edit Log report) and INSERT (kernel/app writes); UPDATE
-- and DELETE are revoked so no code path can alter or erase history.
--
-- Note: migration 0005 granted SELECT, INSERT, UPDATE, DELETE on ALL tables to `app`;
-- this revision narrows audit_log to append-only.

REVOKE UPDATE, DELETE ON TABLE "audit_log" FROM "app";

-- Confirm intent: app retains SELECT and INSERT on audit_log.
GRANT SELECT, INSERT ON TABLE "audit_log" TO "app";
