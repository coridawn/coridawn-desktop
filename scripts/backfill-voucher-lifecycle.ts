import { randomBytes } from "node:crypto";
import { createSql } from "../packages/db/src/index";

const ALLOWED_LIFECYCLE_REPAIRS = process.argv.includes("--apply");

interface RepairCandidate {
  id: string;
  company_id: string;
  status: string;
  is_cancelled: boolean;
  voucher_number: string;
  draft_ref: string | null;
}

export async function planAndRepairVoucherLifecycle(options: {
  apply: boolean;
}): Promise<{
  scanned: number;
  fixedCancelledStatus: number;
  fixedDraftNumbers: number;
  backfilledDraftRefs: number;
}> {
  const sql = createSql();
  const rows = (await sql`
    SELECT
      id::text AS id,
      company_id::text AS company_id,
      status,
      COALESCE(is_cancelled, false) AS is_cancelled,
      voucher_number,
      draft_ref
    FROM voucher
    WHERE (status = 'posted' AND is_cancelled = true)
       OR (status = 'draft' AND (upper(btrim(voucher_number)) <> 'DRAFT' OR draft_ref IS NULL))
    ORDER BY created_at ASC
  `) as RepairCandidate[];

  let fixedCancelledStatus = 0;
  let fixedDraftNumbers = 0;
  let backfilledDraftRefs = 0;

  for (const row of rows) {
    if (row.status === "posted" && row.is_cancelled) {
      fixedCancelledStatus += 1;
      if (options.apply) {
        await sql`
          UPDATE voucher
          SET status = 'cancelled',
              updated_at = NOW()
          WHERE id = ${row.id}::uuid
            AND company_id = ${row.company_id}::uuid
        `;
      }
      continue;
    }

    if (row.status === "draft") {
      const needsNumberReset =
        row.voucher_number.trim().toUpperCase() !== "DRAFT";
      const nextDraftRef =
        row.draft_ref ?? `DRF-${randomBytes(3).toString("hex").toUpperCase()}`;
      if (needsNumberReset) fixedDraftNumbers += 1;
      if (!row.draft_ref) backfilledDraftRefs += 1;

      if (options.apply) {
        await sql`
          UPDATE voucher
          SET voucher_number = 'DRAFT',
              custom_voucher_number = false,
              draft_ref = ${nextDraftRef},
              updated_at = NOW()
          WHERE id = ${row.id}::uuid
            AND company_id = ${row.company_id}::uuid
        `;
      }
    }
  }

  return {
    scanned: rows.length,
    fixedCancelledStatus,
    fixedDraftNumbers,
    backfilledDraftRefs,
  };
}

if (
  import.meta.url === `file://${process.argv[1]}` ||
  process.argv[1]?.endsWith("backfill-voucher-lifecycle.ts")
) {
  const summary = await planAndRepairVoucherLifecycle({
    apply: ALLOWED_LIFECYCLE_REPAIRS,
  });
  console.log(
    JSON.stringify(
      {
        mode: ALLOWED_LIFECYCLE_REPAIRS ? "apply" : "dry-run",
        ...summary,
      },
      null,
      2,
    ),
  );
  process.exit(0);
}
