import { sql } from "drizzle-orm";
import { createDb, createSql } from "@coridawn/db";

function maskEmail(email: string | null): string | null {
  if (!email) return null;
  const trimmed = email.trim();
  const at = trimmed.indexOf("@");
  if (at <= 0) return "***";
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  return `${local[0]}***@${domain}`;
}

function maskGstin(gstin: string | null): string | null {
  if (!gstin) return null;
  const trimmed = gstin.trim().toUpperCase();
  if (trimmed.length < 6) return "***";
  return `${trimmed.slice(0, 2)}${"*".repeat(trimmed.length - 5)}${trimmed.slice(-3)}`;
}

function readArgValue(flag: string): string | null {
  const prefix = `${flag}=`;
  const hit = process.argv.find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() || null : null;
}

export async function inspectCompanyProfiles(companyIdFilter: string | null) {
  const client = createSql();
  const db = createDb(client);

  return db.transaction(async (tx) => {
    if (companyIdFilter) {
      await tx.execute(
        sql`SELECT set_config('app.company_id', ${companyIdFilter}, true)`,
      );
    }

    const rows = await tx.execute<{
      company_id: string;
      legal_name: string;
      trade_name: string | null;
      business_type: string | null;
      gstin: string | null;
      state_code: string | null;
      city: string | null;
      pincode: string | null;
      email: string | null;
      phone: string | null;
    }>(sql`
      SELECT
        company_id::text AS company_id,
        legal_name,
        trade_name,
        business_type,
        gstin,
        state_code,
        city,
        pincode,
        email,
        phone
      FROM public.company_profile
      ${companyIdFilter ? sql`WHERE company_id = ${companyIdFilter}::uuid` : sql``}
      ORDER BY legal_name ASC
      LIMIT 50
    `);

    return rows.map((row) => ({
      companyId: row.company_id,
      legalName: row.legal_name,
      tradeName: row.trade_name,
      businessType: row.business_type,
      gstinMasked: maskGstin(row.gstin),
      stateCode: row.state_code,
      city: row.city,
      pincode: row.pincode,
      emailMasked: maskEmail(row.email),
      phonePresent: Boolean(row.phone),
    }));
  });
}

if (
  import.meta.url === `file://${process.argv[1]}` ||
  process.argv[1]?.endsWith("company-profile.ts")
) {
  const companyId = readArgValue("--company-id");
  const profiles = await inspectCompanyProfiles(companyId);
  console.log(JSON.stringify({ count: profiles.length, profiles }, null, 2));
  process.exit(0);
}
