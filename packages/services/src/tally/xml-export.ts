import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { IsoDate, ReportScope } from "@indisoftpro/contracts";
import { getCpcSettingsInTx } from "../cpc/masters";

type Sql = ReturnType<typeof createSql>;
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
  customClient?: Sql,
): Promise<string> {
  const fromDate = input?.fromDate ?? scope.period.from;
  const toDate = input?.toDate ?? scope.period.to;
  const client = customClient ?? pgClient;

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const cpcSettings = await getCpcSettingsInTx(tx, scope.companyId);
    const includeCpc = cpcSettings.effectiveEnabled;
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
      line_id: string;
      voucher_id: string;
      account_id: string;
      account_name: string;
      debit: string;
      credit: string;
    }>(sql`
      SELECT vl.id::text AS line_id, vl.voucher_id, vl.account_id::text AS account_id,
             a.name AS account_name, vl.debit::text, vl.credit::text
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

    const cpcCategories = includeCpc
      ? await tx.execute<{ id: string; name: string }>(sql`
          SELECT id::text, name
          FROM cost_category
          WHERE company_id = ${scope.companyId}::uuid
          ORDER BY sort_order ASC, name ASC
        `)
      : [];

    const cpcCentres = includeCpc
      ? await tx.execute<{
          id: string;
          name: string;
          category_name: string | null;
          parent_name: string | null;
          depth: number;
          sort_order: number;
        }>(sql`
          SELECT cc.id::text, cc.name, cat.name AS category_name,
            par.name AS parent_name, cc.depth::int, cc.sort_order::int
          FROM cost_centre cc
          LEFT JOIN cost_category cat
            ON cat.id = cc.category_id AND cat.company_id = cc.company_id
          LEFT JOIN cost_centre par
            ON par.id = cc.parent_id AND par.company_id = cc.company_id
          WHERE cc.company_id = ${scope.companyId}::uuid
          ORDER BY cc.depth ASC, cc.sort_order ASC, cc.name ASC
        `)
      : [];

    const lineAllocs = includeCpc
      ? await tx.execute<{
          voucher_line_id: string;
          category_name: string;
          cost_centre_name: string;
          amount_paise: string | number;
        }>(sql`
          SELECT
            cca.voucher_line_id::text,
            COALESCE(cat.name, 'Primary Cost Category') AS category_name,
            cc.name AS cost_centre_name,
            cca.amount_paise::bigint
          FROM cost_centre_allocation cca
          JOIN voucher_line vl ON vl.id = cca.voucher_line_id AND vl.company_id = cca.company_id
          JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
          JOIN cost_centre cc ON cc.id = cca.cost_centre_id AND cc.company_id = cca.company_id
          LEFT JOIN cost_category cat ON cat.id = cca.cost_category_id AND cat.company_id = cca.company_id
          WHERE cca.company_id = ${scope.companyId}::uuid
            AND v.status = 'posted'
            AND v.is_cancelled = false
            AND v.date >= ${fromDate}::date
            AND v.date <= ${toDate}::date
          ORDER BY cat.sort_order ASC, cc.sort_order ASC, cc.name ASC
        `)
      : [];

    const allocsByLine = new Map<
      string,
      Map<string, Array<{ costCentreName: string; amountPaise: number }>>
    >();
    for (const a of lineAllocs) {
      let byCat = allocsByLine.get(a.voucher_line_id);
      if (!byCat) {
        byCat = new Map();
        allocsByLine.set(a.voucher_line_id, byCat);
      }
      const list = byCat.get(a.category_name) ?? [];
      list.push({
        costCentreName: a.cost_centre_name,
        amountPaise: Number(a.amount_paise),
      });
      byCat.set(a.category_name, list);
    }

    const billAllocs = await tx.execute<{
      voucher_id: string;
      account_id: string;
      bill_name: string;
      bill_type: string | null;
      amount: string;
    }>(sql`
      SELECT ba.voucher_id::text AS voucher_id,
             ba.account_id::text AS account_id,
             ba.bill_name,
             ba.bill_type,
             ba.amount::text AS amount
      FROM bill_allocation ba
      JOIN voucher v ON v.id = ba.voucher_id AND v.company_id = ba.company_id
      WHERE ba.company_id = ${scope.companyId}::uuid
        AND v.status = 'posted'
        AND v.is_cancelled = false
        AND v.date >= ${fromDate}::date
        AND v.date <= ${toDate}::date
      ORDER BY ba.created_at ASC
    `);

    const billsByVoucherAccount = new Map<
      string,
      Array<{ bill_name: string; bill_type: string | null; amount: string }>
    >();
    for (const b of billAllocs) {
      const k = `${b.voucher_id}:${b.account_id}`;
      const list = billsByVoucherAccount.get(k) ?? [];
      list.push(b);
      billsByVoucherAccount.set(k, list);
    }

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

    if (includeCpc) {
      for (const cat of cpcCategories) {
        parts.push(
          `        <TALLYMESSAGE xmlns:UDF="TallyUDF">`,
          `          <COSTCATEGORY NAME="${escapeXml(cat.name)}" ACTION="Create">`,
          `            <NAME>${escapeXml(cat.name)}</NAME>`,
          `          </COSTCATEGORY>`,
          `        </TALLYMESSAGE>`,
        );
      }
      for (const cc of cpcCentres) {
        parts.push(
          `        <TALLYMESSAGE xmlns:UDF="TallyUDF">`,
          `          <COSTCENTRE NAME="${escapeXml(cc.name)}" ACTION="Create">`,
          `            <NAME>${escapeXml(cc.name)}</NAME>`,
          `            <CATEGORY>${escapeXml(cc.category_name ?? "Primary Cost Category")}</CATEGORY>`,
          ...(cc.parent_name
            ? [`            <PARENT>${escapeXml(cc.parent_name)}</PARENT>`]
            : []),
          `          </COSTCENTRE>`,
          `        </TALLYMESSAGE>`,
        );
      }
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
        );

        const byCat = includeCpc ? allocsByLine.get(ln.line_id) : undefined;
        if (byCat) {
          for (const [catName, ccItems] of byCat.entries()) {
            parts.push(
              `              <CATEGORYALLOCATIONS.LIST>`,
              `                <CATEGORY>${escapeXml(catName)}</CATEGORY>`,
            );
            for (const item of ccItems) {
              const ccDec = new Decimal(item.amountPaise).div(100);
              const ccAmt = isDr ? ccDec.neg().toFixed(2) : ccDec.toFixed(2);
              parts.push(
                `                <COSTCENTREALLOCATIONS.LIST>`,
                `                  <NAME>${escapeXml(item.costCentreName)}</NAME>`,
                `                  <AMOUNT>${ccAmt}</AMOUNT>`,
                `                </COSTCENTREALLOCATIONS.LIST>`,
              );
            }
            parts.push(`              </CATEGORYALLOCATIONS.LIST>`);
          }
        }

        const billList = billsByVoucherAccount.get(`${v.id}:${ln.account_id}`);
        if (billList && billList.length > 0) {
          const tallyBillType: Record<string, string> = {
            new_ref: "New Ref",
            against_ref: "Agst Ref",
            advance: "Advance",
            on_account: "On Account",
          };
          for (const b of billList) {
            const bDec = new Decimal(b.amount || "0");
            const bAmt = isDr ? bDec.neg().toFixed(2) : bDec.toFixed(2);
            parts.push(
              `              <BILLALLOCATIONS.LIST>`,
              `                <NAME>${escapeXml(b.bill_name)}</NAME>`,
              `                <BILLTYPE>${tallyBillType[b.bill_type ?? "new_ref"] ?? "New Ref"}</BILLTYPE>`,
              `                <AMOUNT>${bAmt}</AMOUNT>`,
              `              </BILLALLOCATIONS.LIST>`,
            );
          }
        }

        parts.push(`            </ALLLEDGERENTRIES.LIST>`);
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

export * from "./writeback-xml";
