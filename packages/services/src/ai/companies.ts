import { createSql } from "@indisoftpro/db";

/**
 * The companies a signed-in user may answer for. Reads membership and the
 * company row the user is already entitled to see; every book read afterwards
 * still runs in that company's own tenant transaction.
 */
export type AiCompany = {
  companyId: string;
  name: string;
  role: string;
  isDemo: boolean;
  gstin: string | null;
  pan: string | null;
};

type Row = {
  company_id: string;
  role: string;
  legal_name: string;
  trade_name: string | null;
  is_demo: boolean;
  gstin: string | null;
  pan: string | null;
};

export async function listUserCompanies(
  userId: string,
  client: ReturnType<typeof createSql> = createSql(),
): Promise<AiCompany[]> {
  const rows = (await client`
    SELECT m.company_id, m.role, c.legal_name, c.trade_name, c.is_demo, c.gstin, c.pan
    FROM membership m
    JOIN company c ON c.id = m.company_id
    WHERE m.user_id = ${userId} AND m.is_active = true
    ORDER BY COALESCE(c.trade_name, c.legal_name)`) as Row[];
  return rows.map((row) => ({
    companyId: row.company_id,
    name: row.trade_name ?? row.legal_name,
    role: row.role,
    isDemo: row.is_demo,
    gstin: row.gstin,
    pan: row.pan,
  }));
}
