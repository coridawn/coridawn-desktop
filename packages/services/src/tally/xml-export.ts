import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { IsoDate, ReportScope } from "@indisoftpro/contracts";

const pgClient = createSql();

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toTallyDate(iso: string): string {
  return iso.replace(/-/g, "").slice(0, 8);
}

const TALLY_VOUCHER_TYPE_LABEL: Record<string, string> = {
  sales: "Sales",
  purchase: "Purchase",
  payment: "Payment",
  receipt: "Receipt",
  journal: "Journal",
  contra: "Contra",
  credit_note: "Credit Note",
  debit_note: "Debit Note",
};

/**
 * Generates a full TallyPrime XML ENVELOPE containing Groups, Ledgers, and Posted Vouchers
 * verifiable by Indisoftpro's own Tally XML parser in @indisoftpro/kernel.
 */
export async function exportFullTallyXml(
  scope: ReportScope,
  input?: { fromDate?: IsoDate; toDate?: IsoDate },
): Promise<string> {
  const fromDate = input?.fromDate ?? scope.period.from;
  const toDate = input?.toDate ?? scope.period.to;

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [co] = await tx.execute<{ legal_name: string }>(sql`
      SELECT legal_name FROM company WHERE id = ${scope.companyId}::uuid LIMIT 1
    `);
    const companyName = escapeXml(co?.legal_name ?? "Indisoftpro Company");

    const groups = await tx.execute<{
      id: string;
      name: string;
      parent_name: string | null;
      nature: string;
    }>(sql`
      SELECT g.id, g.name, p.name AS parent_name, g.nature
      FROM account_group g
      LEFT JOIN account_group p ON p.id = g.parent_id AND p.company_id = g.company_id
      WHERE g.company_id = ${scope.companyId}::uuid
      ORDER BY g.is_primary DESC, g.name ASC
    `);

    const ledgers = await tx.execute<{
      name: string;
      group_name: string;
      opening_balance: string;
      opening_balance_type: "Dr" | "Cr";
      gstin: string | null;
      address: string | null;
    }>(sql`
      SELECT a.name, g.name AS group_name,
             a.opening_balance::text, a.opening_balance_type,
             a.gstin, a.address
      FROM account a
      JOIN account_group g ON g.id = a.account_group_id AND g.company_id = a.company_id
      WHERE a.company_id = ${scope.companyId}::uuid
        AND COALESCE(a.is_archived, false) = false
      ORDER BY a.name ASC
    `);

    const vouchers = await tx.execute<{
      id: string;
      voucher_type: string;
      voucher_number: string;
      date: string;
      narration: string | null;
      reference: string | null;
    }>(sql`
      SELECT id, voucher_type, voucher_number, date::text, narration, reference_no AS reference
      FROM voucher
      WHERE company_id = ${scope.companyId}::uuid
        AND status = 'posted'
        AND is_cancelled = false
        AND date >= ${fromDate}::date
        AND date <= ${toDate}::date
      ORDER BY date ASC, voucher_number ASC
    `);

    const lines = await tx.execute<{
      voucher_id: string;
      account_name: string;
      debit: string;
      credit: string;
    }>(sql`
      SELECT vl.voucher_id, a.name AS account_name,
             vl.debit::text, vl.credit::text
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
      JOIN account a ON a.id = vl.account_id AND a.company_id = vl.company_id
      WHERE vl.company_id = ${scope.companyId}::uuid
        AND v.status = 'posted'
        AND v.is_cancelled = false
        AND v.date >= ${fromDate}::date
        AND v.date <= ${toDate}::date
      ORDER BY vl.created_at ASC
    `);

    type LineRow = (typeof lines)[number];
    const linesByVoucher = new Map<string, LineRow[]>();
    for (const ln of lines) {
      const arr = linesByVoucher.get(ln.voucher_id) ?? [];
      arr.push(ln);
      linesByVoucher.set(ln.voucher_id, arr);
    }

    const parts: string[] = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      "<ENVELOPE>",
      "  <HEADER>",
      "    <TALLYREQUEST>Import Data</TALLYREQUEST>",
      "  </HEADER>",
      "  <BODY>",
      "    <IMPORTDATA>",
      "      <REQUESTDESC>",
      "        <REPORTNAME>All Masters &amp; Vouchers</REPORTNAME>",
      "        <STATICVARIABLES>",
      `          <SVCURRENTCOMPANY>${companyName}</SVCURRENTCOMPANY>`,
      "        </STATICVARIABLES>",
      "      </REQUESTDESC>",
      "      <REQUESTDATA>",
    ];

    for (const grp of groups) {
      parts.push(
        `        <TALLYMESSAGE xmlns:UDF="TallyUDF">`,
        `          <GROUP NAME="${escapeXml(grp.name)}" ACTION="Create">`,
        `            <NAME>${escapeXml(grp.name)}</NAME>`,
        `            <PARENT>${escapeXml(grp.parent_name ?? "Primary")}</PARENT>`,
        `          </GROUP>`,
        `        </TALLYMESSAGE>`,
      );
    }

    for (const l of ledgers) {
      const rawAmt = new Decimal(l.opening_balance || "0");
      const tallyOb =
        l.opening_balance_type === "Dr"
          ? rawAmt.neg().toFixed(2)
          : rawAmt.toFixed(2);
      parts.push(
        `        <TALLYMESSAGE xmlns:UDF="TallyUDF">`,
        `          <LEDGER NAME="${escapeXml(l.name)}" ACTION="Create">`,
        `            <NAME>${escapeXml(l.name)}</NAME>`,
        `            <PARENT>${escapeXml(l.group_name)}</PARENT>`,
        `            <OPENINGBALANCE>${tallyOb}</OPENINGBALANCE>`,
        ...(l.gstin
          ? [`            <PARTYGSTIN>${escapeXml(l.gstin)}</PARTYGSTIN>`]
          : []),
        `          </LEDGER>`,
        `        </TALLYMESSAGE>`,
      );
    }

    for (const v of vouchers) {
      const vLines = linesByVoucher.get(v.id) ?? [];
      const typeName = TALLY_VOUCHER_TYPE_LABEL[v.voucher_type] ?? "Journal";
      parts.push(
        `        <TALLYMESSAGE xmlns:UDF="TallyUDF">`,
        `          <VOUCHER VCHTYPE="${escapeXml(typeName)}" ACTION="Create">`,
        `            <DATE>${toTallyDate(v.date)}</DATE>`,
        `            <VOUCHERTYPENAME>${escapeXml(typeName)}</VOUCHERTYPENAME>`,
        `            <VOUCHERNUMBER>${escapeXml(v.voucher_number)}</VOUCHERNUMBER>`,
        ...(v.reference
          ? [`            <REFERENCE>${escapeXml(v.reference)}</REFERENCE>`]
          : []),
        ...(v.narration
          ? [`            <NARRATION>${escapeXml(v.narration)}</NARRATION>`]
          : []),
      );

      for (const ln of vLines) {
        const dr = new Decimal(ln.debit || "0");
        const cr = new Decimal(ln.credit || "0");
        const isDr = dr.gt(0);
        // Tally XML convention: Debit amounts are negative & ISDEEMEDPOSITIVE=Yes
        const amt = isDr ? dr.neg().toFixed(2) : cr.toFixed(2);
        parts.push(
          `            <ALLLEDGERENTRIES.LIST>`,
          `              <LEDGERNAME>${escapeXml(ln.account_name)}</LEDGERNAME>`,
          `              <ISDEEMEDPOSITIVE>${isDr ? "Yes" : "No"}</ISDEEMEDPOSITIVE>`,
          `              <AMOUNT>${amt}</AMOUNT>`,
          `            </ALLLEDGERENTRIES.LIST>`,
        );
      }

      parts.push(`          </VOUCHER>`, `        </TALLYMESSAGE>`);
    }

    parts.push(
      "      </REQUESTDATA>",
      "    </IMPORTDATA>",
      "  </BODY>",
      "</ENVELOPE>",
    );

    return parts.join("\n");
  });
}
