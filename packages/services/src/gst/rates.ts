import { sql, type SQL } from "drizzle-orm";
import type { TaxRateRow } from "@indisoftpro/tax";

type RateDbRow = {
  id: string;
  label: string;
  rate: string;
  cess: string;
  hsn_sac: string | null;
  verified: boolean;
  dev_placeholder: boolean;
  is_reverse_charge: boolean;
  is_active: boolean;
};

/**
 * Reads the rate rows a document refers to. It runs on the tenant transaction
 * that is computing the document, so RLS still decides what is visible; the
 * tax package itself never touches the database.
 */
export async function loadTaxRates(
  execute: (query: SQL) => Promise<unknown>,
  companyId: string,
  ids: string[],
): Promise<Map<string, TaxRateRow>> {
  const map = new Map<string, TaxRateRow>();
  if (ids.length === 0) return map;
  const rows = (await execute(sql`
    SELECT id, label, rate::text, cess::text, hsn_sac, verified, dev_placeholder,
           is_reverse_charge, is_active
    FROM tax_rate
    WHERE company_id = ${companyId}::uuid
      AND id IN (${sql.join(
        ids.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})`)) as RateDbRow[];
  for (const row of rows) {
    map.set(row.id, {
      id: row.id,
      label: row.label,
      rate: row.rate,
      cess: row.cess,
      hsnSac: row.hsn_sac,
      verified: row.verified,
      devPlaceholder: row.dev_placeholder,
      isReverseCharge: row.is_reverse_charge,
      isActive: row.is_active,
    });
  }
  return map;
}
