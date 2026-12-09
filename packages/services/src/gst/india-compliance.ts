import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  ensureMoneyDecimalConfig,
  formatMoney,
} from "@coridawn/contracts/money";
import { createSql, recordAuditLogInTx, withTenantTx } from "@coridawn/db";
import type { IsoDate, ReportScope } from "@coridawn/contracts";

ensureMoneyDecimalConfig();

function toInt(val: string | number | null | undefined): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined || val === "") return 0;
  return parseInt(String(val), 10) || 0;
}

const pgClient = createSql();

export interface MsmePayableRow {
  voucherId: string;
  voucherNumber: string;
  billDate: string;
  supplierId: string;
  supplierName: string;
  msmeNumber: string;
  msmeCategory: string;
  billAmount: string;
  settledAmount: string;
  outstandingAmount: string;
  statutoryLimitDays: number;
  dueDate: string;
  ageDays: number;
  daysRemaining: number;
  status: "overdue_disallowed" | "due_soon" | "within_limit";
}

export interface Msme43BhSummary {
  asOfDate: string;
  totalTrackedPayables: string;
  overdueDisallowedAmount: string;
  dueSoonAmount: string;
  withinLimitAmount: string;
  overdueCount: number;
  dueSoonCount: number;
  rows: MsmePayableRow[];
}

export async function getMsme43BhTracker(
  scope: ReportScope,
  asOf?: IsoDate,
): Promise<Msme43BhSummary> {
  const refDate = asOf ?? (new Date().toISOString().slice(0, 10) as IsoDate);

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const bills = await tx.execute<{
      voucher_id: string;
      voucher_number: string;
      bill_date: string;
      supplier_id: string;
      supplier_name: string;
      msme_number: string;
      msme_category: string | null;
      credit_period_days: number | null;
      bill_amount: string;
      settled_amount: string;
    }>(sql`
      WITH settled_by_bill AS (
        SELECT ba.company_id,
               ba.account_id,
               ba.bill_name,
               COALESCE(SUM(ba.amount), 0) AS settled_total
        FROM bill_allocation ba
        JOIN voucher pv ON pv.id = ba.voucher_id AND pv.company_id = ba.company_id
        WHERE ba.company_id = ${scope.companyId}::uuid
          AND ba.bill_type = 'against_ref'
          AND pv.status = 'posted'
          AND pv.is_cancelled = false
        GROUP BY ba.company_id, ba.account_id, ba.bill_name
      )
      SELECT
        v.id AS voucher_id,
        v.voucher_number,
        v.date::text AS bill_date,
        a.id AS supplier_id,
        a.name AS supplier_name,
        a.msme_number,
        a.msme_category,
        a.credit_period_days,
        COALESCE(SUM(vl.credit), 0)::text AS bill_amount,
        COALESCE(MAX(sbb.settled_total), 0)::text AS settled_amount
      FROM voucher v
      JOIN voucher_line vl ON vl.voucher_id = v.id AND vl.company_id = v.company_id
      JOIN account a ON a.id = vl.account_id AND a.company_id = vl.company_id
      LEFT JOIN settled_by_bill sbb
        ON sbb.company_id = v.company_id
       AND sbb.account_id = a.id
       AND sbb.bill_name = v.voucher_number
      WHERE v.company_id = ${scope.companyId}::uuid
        AND v.voucher_type = 'purchase'
        AND v.status = 'posted'
        AND v.is_cancelled = false
        AND a.is_party = true
        AND a.party_type = 'creditor'
        AND a.msme_number IS NOT NULL
        AND TRIM(a.msme_number) <> ''
        AND (a.msme_category IS NULL OR a.msme_category IN ('micro', 'small'))
        AND vl.credit > 0
      GROUP BY v.id, v.voucher_number, v.date, a.id, a.name, a.msme_number,
               a.msme_category, a.credit_period_days
      ORDER BY v.date ASC
    `);

    const refMs = Date.parse(`${refDate}T00:00:00Z`);
    const rows: MsmePayableRow[] = [];
    let totalTracked = new Decimal(0);
    let overdueAmt = new Decimal(0);
    let dueSoonAmt = new Decimal(0);
    let withinAmt = new Decimal(0);
    let overdueCount = 0;
    let dueSoonCount = 0;

    for (const b of bills) {
      const billAmt = new Decimal(b.bill_amount || "0");
      const settled = new Decimal(b.settled_amount || "0");
      const outstanding = billAmt.minus(settled);
      if (outstanding.lte(0)) continue;

      // MSMED Act Sec. 15: max 45 days with written agreement; 15 days default without written term.
      const limitDays =
        b.credit_period_days && b.credit_period_days > 0
          ? Math.min(45, b.credit_period_days)
          : 15;

      const billMs = Date.parse(`${b.bill_date}T00:00:00Z`);
      const ageDays = Math.max(0, Math.floor((refMs - billMs) / 86_400_000));
      const daysRemaining = limitDays - ageDays;
      const dueObj = new Date(billMs + limitDays * 86_400_000);
      const dueDate = dueObj.toISOString().slice(0, 10);

      let status: MsmePayableRow["status"] = "within_limit";
      if (daysRemaining < 0) {
        status = "overdue_disallowed";
        overdueAmt = overdueAmt.plus(outstanding);
        overdueCount += 1;
      } else if (daysRemaining <= 10) {
        status = "due_soon";
        dueSoonAmt = dueSoonAmt.plus(outstanding);
        dueSoonCount += 1;
      } else {
        withinAmt = withinAmt.plus(outstanding);
      }

      totalTracked = totalTracked.plus(outstanding);
      rows.push({
        voucherId: b.voucher_id,
        voucherNumber: b.voucher_number,
        billDate: b.bill_date,
        supplierId: b.supplier_id,
        supplierName: b.supplier_name,
        msmeNumber: b.msme_number,
        msmeCategory: b.msme_category ?? "micro/small",
        billAmount: formatMoney(billAmt),
        settledAmount: formatMoney(settled),
        outstandingAmount: formatMoney(outstanding),
        statutoryLimitDays: limitDays,
        dueDate,
        ageDays,
        daysRemaining,
        status,
      });
    }

    return {
      asOfDate: refDate,
      totalTrackedPayables: formatMoney(totalTracked),
      overdueDisallowedAmount: formatMoney(overdueAmt),
      dueSoonAmount: formatMoney(dueSoonAmt),
      withinLimitAmount: formatMoney(withinAmt),
      overdueCount,
      dueSoonCount,
      rows,
    };
  });
}

export interface ComplianceCalendarItem {
  id: string;
  title: string;
  law: "GST" | "TDS/TCS" | "Income Tax" | "MSME";
  dueDate: string;
  sectionRef: string;
  sourceUrl: string;
  applicabilityNote: string;
  status: "upcoming" | "due_today" | "overdue" | "not_applicable";
}

export async function getComplianceCalendar(
  scope: ReportScope,
  year?: number,
  month?: number, // 1-12
): Promise<{ year: number; month: number; items: ComplianceCalendarItem[] }> {
  const now = new Date();
  const y = year ?? now.getFullYear();
  const m = month ?? now.getMonth() + 1;
  const pad = (n: number) => String(n).padStart(2, "0");
  const todayIso = now.toISOString().slice(0, 10);

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [salesActivity] = await tx.execute<{ cnt: string }>(sql`
      SELECT COUNT(*)::text AS cnt FROM voucher
      WHERE company_id = ${scope.companyId}::uuid
        AND status = 'posted' AND is_cancelled = false
        AND voucher_type = 'sales'
    `);
    const [tdsActivity] = await tx.execute<{ cnt: string }>(sql`
      SELECT COUNT(*)::text AS cnt FROM voucher_tds_tcs_line
      WHERE company_id = ${scope.companyId}::uuid
    `);
    const [msmeVendorCount] = await tx.execute<{ cnt: string }>(sql`
      SELECT COUNT(*)::text AS cnt FROM account
      WHERE company_id = ${scope.companyId}::uuid
        AND is_party = true AND party_type = 'creditor'
        AND msme_number IS NOT NULL AND TRIM(msme_number) <> ''
    `);

    const hasSales = toInt(salesActivity?.cnt) > 0;
    const hasTds = toInt(tdsActivity?.cnt) > 0;
    const hasMsme = toInt(msmeVendorCount?.cnt) > 0;

    const statusFor = (
      dueIso: string,
      applicable: boolean,
    ): ComplianceCalendarItem["status"] => {
      if (!applicable) return "not_applicable";
      if (dueIso < todayIso) return "overdue";
      if (dueIso === todayIso) return "due_today";
      return "upcoming";
    };

    const ym = `${y}-${pad(m)}`;
    const items: ComplianceCalendarItem[] = [
      {
        id: `tds-deposit-${ym}`,
        title: "TDS / TCS Monthly Deposit (Challan ITNS 281)",
        law: "TDS/TCS",
        dueDate: m === 5 ? `${y}-04-30` : `${ym}-07`,
        sectionRef: "ITA 2025 Sec. 393 / Rule 30",
        sourceUrl: "https://www.incometax.gov.in/",
        applicabilityNote: hasTds
          ? `${tdsActivity?.cnt} TDS/TCS entry line(s) recorded in books.`
          : "No TDS/TCS deductions recorded yet.",
        status: statusFor(m === 5 ? `${y}-04-30` : `${ym}-07`, hasTds),
      },
      {
        id: `gstr1-${ym}`,
        title: "GSTR-1 Outward Supplies Statement (Monthly)",
        law: "GST",
        dueDate: `${ym}-11`,
        sectionRef: "CGST Act Sec. 37 & Rule 59",
        sourceUrl: "https://www.gst.gov.in/",
        applicabilityNote: hasSales
          ? `${salesActivity?.cnt} posted sales invoice(s) in books.`
          : "No outward taxable sales recorded yet.",
        status: statusFor(`${ym}-11`, hasSales),
      },
      {
        id: `gstr2b-${ym}`,
        title: "GSTR-2B Auto-Drafted ITC Reconciliation Check",
        law: "GST",
        dueDate: `${ym}-14`,
        sectionRef: "CGST Rule 36(4) & 60(7)",
        sourceUrl: "https://www.gst.gov.in/",
        applicabilityNote:
          "Upload monthly GSTR-2B JSON before claiming GSTR-3B ITC.",
        status: statusFor(`${ym}-14`, true),
      },
      {
        id: `gstr3b-${ym}`,
        title: "GSTR-3B Summary Return & Tax Payment",
        law: "GST",
        dueDate: `${ym}-20`,
        sectionRef: "CGST Act Sec. 39 & Rule 61",
        sourceUrl: "https://www.gst.gov.in/",
        applicabilityNote:
          "Monthly filers due 20th (QRMP 22nd/24th per state group).",
        status: statusFor(`${ym}-20`, true),
      },
    ];

    if (m === 6 || m === 9 || m === 12 || m === 3) {
      const pct = m === 6 ? "15%" : m === 9 ? "45%" : m === 12 ? "75%" : "100%";
      items.push({
        id: `adv-tax-${ym}`,
        title: `Advance Tax Installment (Cumulative ${pct})`,
        law: "Income Tax",
        dueDate: `${ym}-15`,
        sectionRef: "Income-tax Act Sec. 211",
        sourceUrl: "https://www.incometax.gov.in/",
        applicabilityNote:
          "Mandatory when estimated net tax liability exceeds ₹10,000.",
        status: statusFor(`${ym}-15`, true),
      });
    }

    if (m === 4 || m === 10) {
      items.push({
        id: `msme1-${ym}`,
        title: "MCA Form MSME-1 Half-Yearly Return",
        law: "MSME",
        dueDate: `${ym}-${m === 4 ? "30" : "31"}`,
        sectionRef: "Companies Act Sec. 405 / MSMED Act",
        sourceUrl: "https://www.mca.gov.in/",
        applicabilityNote: hasMsme
          ? `${msmeVendorCount?.cnt} MSME supplier(s) tracked for >45-day dues.`
          : "Applicable if overdue dues > 45 days exist for Micro/Small vendors.",
        status: statusFor(`${ym}-${m === 4 ? "30" : "31"}`, hasMsme),
      });
    }

    if (m === 5 || m === 7 || m === 10 || m === 1) {
      const qLabel = m === 7 ? "Q1" : m === 10 ? "Q2" : m === 1 ? "Q3" : "Q4";
      items.push({
        id: `tds-qtr-${ym}`,
        title: `Quarterly TDS Return (24Q / 26Q / 27Q) — ${qLabel}`,
        law: "TDS/TCS",
        dueDate: `${ym}-${m === 5 || m === 7 || m === 10 || m === 1 ? "31" : "30"}`,
        sectionRef: "Income-tax Rules Rule 31A",
        sourceUrl: "https://www.tdscpc.gov.in/",
        applicabilityNote: hasTds
          ? "TDS/TCS lines exist; prepare FVU statement."
          : "Nil quarterly return / applicable if TDS deducted.",
        status: statusFor(`${ym}-31`, hasTds),
      });
    }

    return { year: y, month: m, items };
  });
}

export interface ParsedGstr2bDoc {
  supplierGstin: string;
  supplierName: string | null;
  invoiceNo: string;
  invoiceDate: string | null;
  taxableValue: string;
  igst: string;
  cgst: string;
  sgst: string;
  cess: string;
  docType?: "B2B" | "B2BA" | "CDNR" | "IMPG";
  noteType?: "C" | "D";
}

function sumGstr2bItems(node: Record<string, unknown>): {
  txval: Decimal;
  igst: Decimal;
  cgst: Decimal;
  sgst: Decimal;
  cess: Decimal;
} {
  let txval = new Decimal(String(node.txval ?? 0));
  let igst = new Decimal(String(node.igst ?? 0));
  let cgst = new Decimal(String(node.cgst ?? 0));
  let sgst = new Decimal(String(node.sgst ?? 0));
  let cess = new Decimal(String(node.cess ?? 0));
  if (Array.isArray(node.items) && node.items.length > 0 && txval.isZero()) {
    for (const it of node.items) {
      if (!it || typeof it !== "object") continue;
      const item = it as Record<string, unknown>;
      txval = txval.plus(String(item.txval ?? 0));
      igst = igst.plus(String(item.igst ?? 0));
      cgst = cgst.plus(String(item.cgst ?? 0));
      sgst = sgst.plus(String(item.sgst ?? 0));
      cess = cess.plus(String(item.cess ?? 0));
    }
  }
  return { txval, igst, cgst, sgst, cess };
}

export function extractGstr2bInvoices(raw: unknown): ParsedGstr2bDoc[] {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid JSON file: expected GSTR-2B object or array.");
  }
  const out: ParsedGstr2bDoc[] = [];

  if (Array.isArray(raw)) {
    for (const row of raw) {
      if (!row || typeof row !== "object") continue;
      const r = row as Record<string, unknown>;
      const gstin = String(r.gstin ?? r.ctin ?? r.supplierGstin ?? "")
        .trim()
        .toUpperCase();
      const inum = String(r.inum ?? r.invoiceNo ?? r.invNo ?? "").trim();
      if (!gstin || !inum) continue;
      out.push({
        supplierGstin: gstin,
        supplierName: r.trdnm
          ? String(r.trdnm)
          : r.supplierName
            ? String(r.supplierName)
            : null,
        invoiceNo: inum,
        invoiceDate: r.dt
          ? String(r.dt)
          : r.invoiceDate
            ? String(r.invoiceDate)
            : null,
        taxableValue: formatMoney(String(r.txval ?? r.taxableValue ?? 0)),
        igst: formatMoney(String(r.igst ?? 0)),
        cgst: formatMoney(String(r.cgst ?? 0)),
        sgst: formatMoney(String(r.sgst ?? 0)),
        cess: formatMoney(String(r.cess ?? 0)),
        docType: "B2B",
      });
    }
    return out;
  }

  const root = raw as Record<string, unknown>;
  const data = (
    root.data && typeof root.data === "object" ? root.data : root
  ) as Record<string, unknown>;
  const docdata = (
    data.docdata && typeof data.docdata === "object" ? data.docdata : data
  ) as Record<string, unknown>;

  const parseSupplierList = (
    list: unknown[],
    docType: "B2B" | "B2BA",
  ) => {
    for (const supplier of list) {
      if (!supplier || typeof supplier !== "object") continue;
      const s = supplier as Record<string, unknown>;
      const ctin = String(s.ctin ?? s.gstin ?? "")
        .trim()
        .toUpperCase();
      const trdnm = typeof s.trdnm === "string" ? s.trdnm : null;
      const invs = Array.isArray(s.inv) ? s.inv : [];
      for (const inv of invs) {
        if (!inv || typeof inv !== "object") continue;
        const v = inv as Record<string, unknown>;
        const inum = String(v.inum ?? "").trim();
        if (!ctin || !inum) continue;
        const sums = sumGstr2bItems(v);
        out.push({
          supplierGstin: ctin,
          supplierName: trdnm,
          invoiceNo: inum,
          invoiceDate: typeof v.dt === "string" ? v.dt : null,
          taxableValue: formatMoney(sums.txval),
          igst: formatMoney(sums.igst),
          cgst: formatMoney(sums.cgst),
          sgst: formatMoney(sums.sgst),
          cess: formatMoney(sums.cess),
          docType,
        });
      }
    }
  };

  if (Array.isArray(docdata.b2b)) parseSupplierList(docdata.b2b, "B2B");
  if (Array.isArray(docdata.b2ba)) parseSupplierList(docdata.b2ba, "B2BA");

  if (Array.isArray(docdata.cdnr)) {
    for (const supplier of docdata.cdnr) {
      if (!supplier || typeof supplier !== "object") continue;
      const s = supplier as Record<string, unknown>;
      const ctin = String(s.ctin ?? s.gstin ?? "")
        .trim()
        .toUpperCase();
      const trdnm = typeof s.trdnm === "string" ? s.trdnm : null;
      const notes = Array.isArray(s.nt) ? s.nt : [];
      for (const nt of notes) {
        if (!nt || typeof nt !== "object") continue;
        const n = nt as Record<string, unknown>;
        const ntnum = String(n.ntnum ?? n.nt_num ?? "").trim();
        if (!ctin || !ntnum) continue;
        const nttyRaw = String(n.ntty ?? "C").trim().toUpperCase();
        const noteType: "C" | "D" = nttyRaw === "D" ? "D" : "C";
        const sums = sumGstr2bItems(n);
        out.push({
          supplierGstin: ctin,
          supplierName: trdnm,
          invoiceNo: ntnum,
          invoiceDate: typeof n.dt === "string" ? n.dt : null,
          taxableValue: formatMoney(sums.txval),
          igst: formatMoney(sums.igst),
          cgst: formatMoney(sums.cgst),
          sgst: formatMoney(sums.sgst),
          cess: formatMoney(sums.cess),
          docType: "CDNR",
          noteType,
        });
      }
    }
  }

  if (Array.isArray(docdata.impg)) {
    for (const row of docdata.impg) {
      if (!row || typeof row !== "object") continue;
      const r = row as Record<string, unknown>;
      const boenum = String(r.boenum ?? r.boe_num ?? r.inum ?? "").trim();
      if (!boenum) continue;
      const portCode = String(r.portcd ?? r.port_code ?? "IMPORT").trim();
      const sums = sumGstr2bItems(r);
      out.push({
        supplierGstin: `IMPG-${portCode}`,
        supplierName: `Customs BOE (${portCode})`,
        invoiceNo: boenum,
        invoiceDate:
          typeof r.boedt === "string"
            ? r.boedt
            : typeof r.dt === "string"
              ? r.dt
              : null,
        taxableValue: formatMoney(sums.txval),
        igst: formatMoney(sums.igst),
        cgst: formatMoney(sums.cgst),
        sgst: formatMoney(sums.sgst),
        cess: formatMoney(sums.cess),
        docType: "IMPG",
      });
    }
  }

  return out;
}

function parseReturnPeriodBounds(
  period: string,
): { from: string; to: string } | null {
  const clean = period.trim();
  let year: number | null = null;
  let month: number | null = null;
  const isoMatch = /^(\d{4})-(\d{2})$/.exec(clean);
  const mmYyyyMatch = /^(\d{2})(\d{4})$/.exec(clean);
  if (isoMatch) {
    year = parseInt(isoMatch[1]!, 10);
    month = parseInt(isoMatch[2]!, 10);
  } else if (mmYyyyMatch) {
    month = parseInt(mmYyyyMatch[1]!, 10);
    year = parseInt(mmYyyyMatch[2]!, 10);
  }
  if (!year || !month || month < 1 || month > 12) return null;
  const mm = String(month).padStart(2, "0");
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    from: `${year}-${mm}-01`,
    to: `${year}-${mm}-${String(lastDay).padStart(2, "0")}`,
  };
}

export interface Gstr2bReconciliationResult {
  runId: string;
  returnPeriod: string;
  totalRecords: number;
  matchedCount: number;
  mismatchCount: number;
  missingInBooksCount: number;
  missingIn2bCount: number;
  eligibleItc: string;
  atRiskItc: string;
  lines: Array<{
    supplierGstin: string;
    supplierName: string | null;
    invoiceNo: string;
    invoiceDate: string | null;
    taxableValue: string;
    igst: string;
    cgst: string;
    sgst: string;
    cess: string;
    docType: "B2B" | "B2BA" | "CDNR" | "IMPG";
    taxTotal2b: string;
    booksTaxableValue: string | null;
    booksTaxTotal: string | null;
    differenceAmount: string;
    matchStatus:
      "matched" | "value_mismatch" | "missing_in_books" | "missing_in_2b";
    matchedVoucherId: string | null;
  }>;
}

const normInv = (v: string | null | undefined) =>
  (v ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

export async function reconcileGstr2bJson(
  scope: ReportScope,
  input: { returnPeriod: string; fileName?: string; rawJson: string },
): Promise<Gstr2bReconciliationResult> {
  const periodBounds = parseReturnPeriodBounds(input.returnPeriod);
  let parsed: unknown;
  try {
    parsed = JSON.parse(input.rawJson);
  } catch {
    throw new Error("Could not parse GSTR-2B file as valid JSON.");
  }
  const docs2b = extractGstr2bInvoices(parsed);
  if (docs2b.length === 0) {
    throw new Error(
      "No B2B/B2BA/CDNR/IMPG records found in GSTR-2B JSON (expected docdata or flat array).",
    );
  }

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const booksRows = await tx.execute<{
      voucher_id: string;
      voucher_number: string;
      reference: string | null;
      date: string;
      supplier_gstin: string | null;
      supplier_name: string | null;
      taxable_value: string;
      total_tax: string;
    }>(sql`
      SELECT
        v.id AS voucher_id,
        v.voucher_number,
        v.reference_no AS reference,
        v.date::text AS date,
        UPPER(COALESCE(
          MAX(d.party_gstin),
          MAX(CASE WHEN a.is_party AND a.party_type = 'creditor' THEN a.gstin END),
          ''
        )) AS supplier_gstin,
        COALESCE(
          MAX(d.party_name),
          MAX(CASE WHEN a.is_party AND a.party_type = 'creditor' THEN a.name END)
        ) AS supplier_name,
        COALESCE(
          MAX(d.taxable_value),
          SUM(
            CASE
              WHEN NOT a.is_party
                AND NOT (
                  LOWER(a.name) ~ '(cgst|sgst|igst|utgst|cess|tds|tcs|rcm payable)'
                )
              THEN vl.debit - vl.credit
              ELSE 0
            END
          ),
          0
        )::text AS taxable_value,
        COALESCE(
          MAX(d.cgst + d.sgst + d.igst + d.cess),
          SUM(
            CASE
              WHEN LOWER(a.name) ~ '(input|output).*?(cgst|sgst|igst|utgst|cess)'
                AND LOWER(a.name) NOT LIKE '%rcm%'
              THEN vl.debit - vl.credit
              ELSE 0
            END
          ),
          0
        )::text AS total_tax
      FROM voucher v
      LEFT JOIN gst_document d ON d.voucher_id = v.id AND d.company_id = v.company_id AND d.status = 'active'
      JOIN voucher_line vl ON vl.voucher_id = v.id AND vl.company_id = v.company_id
      JOIN account a ON a.id = vl.account_id AND a.company_id = vl.company_id
      WHERE v.company_id = ${scope.companyId}::uuid
        AND v.voucher_type IN ('purchase', 'debit_note')
        AND v.status = 'posted'
        AND v.is_cancelled = false
        ${periodBounds ? sql`AND v.date >= ${periodBounds.from}::date AND v.date <= ${periodBounds.to}::date` : sql``}
      GROUP BY v.id, v.voucher_number, v.reference_no, v.date
      HAVING COALESCE(
        MAX(d.party_gstin),
        MAX(CASE WHEN a.is_party AND a.party_type = 'creditor' THEN a.gstin END),
        ''
      ) <> ''
    `);

    const bookMap = new Map<string, (typeof booksRows)[number]>();
    for (const b of booksRows) {
      if (!b.supplier_gstin) continue;
      if (b.reference)
        bookMap.set(`${b.supplier_gstin}:${normInv(b.reference)}`, b);
      bookMap.set(`${b.supplier_gstin}:${normInv(b.voucher_number)}`, b);
    }

    // Fallback lookup across prior open months of the FY when an invoice in GSTR-2B
    // was recorded in books in an earlier return period (ITR/GSTR-2B cross-period matching).
    const priorRows = periodBounds
      ? await tx.execute<(typeof booksRows)[number]>(sql`
          SELECT
            v.id AS voucher_id,
            v.voucher_number,
            v.reference_no AS reference,
            v.date::text AS date,
            UPPER(COALESCE(
              MAX(d.party_gstin),
              MAX(CASE WHEN a.is_party AND a.party_type = 'creditor' THEN a.gstin END),
              ''
            )) AS supplier_gstin,
            COALESCE(
              MAX(d.party_name),
              MAX(CASE WHEN a.is_party AND a.party_type = 'creditor' THEN a.name END)
            ) AS supplier_name,
            COALESCE(
              MAX(d.taxable_value),
              SUM(
                CASE
                  WHEN NOT a.is_party
                    AND NOT (
                      LOWER(a.name) ~ '(cgst|sgst|igst|utgst|cess|tds|tcs|rcm payable)'
                    )
                  THEN vl.debit - vl.credit
                  ELSE 0
                END
              ),
              0
            )::text AS taxable_value,
            COALESCE(
              MAX(d.cgst + d.sgst + d.igst + d.cess),
              SUM(
                CASE
                  WHEN LOWER(a.name) ~ '(input|output).*?(cgst|sgst|igst|utgst|cess)'
                    AND LOWER(a.name) NOT LIKE '%rcm%'
                  THEN vl.debit - vl.credit
                  ELSE 0
                END
              ),
              0
            )::text AS total_tax
          FROM voucher v
          LEFT JOIN gst_document d ON d.voucher_id = v.id AND d.company_id = v.company_id AND d.status = 'active'
          JOIN voucher_line vl ON vl.voucher_id = v.id AND vl.company_id = v.company_id
          JOIN account a ON a.id = vl.account_id AND a.company_id = vl.company_id
          WHERE v.company_id = ${scope.companyId}::uuid
            AND v.voucher_type IN ('purchase', 'debit_note')
            AND v.status = 'posted'
            AND v.is_cancelled = false
            AND v.date < ${periodBounds.from}::date
          GROUP BY v.id, v.voucher_number, v.reference_no, v.date
          HAVING COALESCE(
            MAX(d.party_gstin),
            MAX(CASE WHEN a.is_party AND a.party_type = 'creditor' THEN a.gstin END),
            ''
          ) <> ''
        `)
      : [];
    const priorBookMap = new Map<string, (typeof booksRows)[number]>();
    for (const b of priorRows) {
      if (!b.supplier_gstin) continue;
      if (b.reference)
        priorBookMap.set(`${b.supplier_gstin}:${normInv(b.reference)}`, b);
      priorBookMap.set(`${b.supplier_gstin}:${normInv(b.voucher_number)}`, b);
    }

    const matchedBookIds = new Set<string>();
    const lines: Gstr2bReconciliationResult["lines"] = [];
    let matchedCount = 0;
    let mismatchCount = 0;
    let missingInBooksCount = 0;
    let missingIn2bCount = 0;
    let eligibleItc = new Decimal(0);
    let atRiskItc = new Decimal(0);

    for (const d of docs2b) {
      const sign = d.docType === "CDNR" && d.noteType === "C" ? -1 : 1;
      const tax2b = new Decimal(d.igst)
        .plus(d.cgst)
        .plus(d.sgst)
        .plus(d.cess)
        .times(sign);
      const total2b = new Decimal(d.taxableValue).times(sign).plus(tax2b);
      const key = `${d.supplierGstin}:${normInv(d.invoiceNo)}`;
      const book = bookMap.get(key) ?? priorBookMap.get(key);
      const docType = d.docType ?? "B2B";

      if (!book) {
        missingInBooksCount += 1;
        atRiskItc = atRiskItc.plus(tax2b.abs());
        lines.push({
          supplierGstin: d.supplierGstin,
          supplierName: d.supplierName,
          invoiceNo: d.invoiceNo,
          invoiceDate: d.invoiceDate,
          taxableValue: d.taxableValue,
          igst: d.igst,
          cgst: d.cgst,
          sgst: d.sgst,
          cess: d.cess,
          docType,
          taxTotal2b: formatMoney(tax2b),
          booksTaxableValue: null,
          booksTaxTotal: null,
          differenceAmount: formatMoney(total2b),
          matchStatus: "missing_in_books",
          matchedVoucherId: null,
        });
        continue;
      }

      matchedBookIds.add(book.voucher_id);
      const bTaxable = new Decimal(book.taxable_value || "0").times(sign);
      const bTax = new Decimal(book.total_tax || "0").times(sign);
      const diff = new Decimal(d.taxableValue)
        .times(sign)
        .minus(bTaxable)
        .abs()
        .plus(tax2b.minus(bTax).abs());

      if (diff.lte(1)) {
        matchedCount += 1;
        eligibleItc = eligibleItc.plus(tax2b);
        lines.push({
          supplierGstin: d.supplierGstin,
          supplierName: d.supplierName ?? book.supplier_name,
          invoiceNo: d.invoiceNo,
          invoiceDate: d.invoiceDate,
          taxableValue: d.taxableValue,
          igst: d.igst,
          cgst: d.cgst,
          sgst: d.sgst,
          cess: d.cess,
          docType,
          taxTotal2b: formatMoney(tax2b),
          booksTaxableValue: formatMoney(bTaxable.abs()),
          booksTaxTotal: formatMoney(bTax.abs()),
          differenceAmount: formatMoney(diff),
          matchStatus: "matched",
          matchedVoucherId: book.voucher_id,
        });
      } else {
        mismatchCount += 1;
        atRiskItc = atRiskItc.plus(tax2b.minus(bTax).abs());
        eligibleItc = eligibleItc.plus(Decimal.min(tax2b, bTax));
        lines.push({
          supplierGstin: d.supplierGstin,
          supplierName: d.supplierName ?? book.supplier_name,
          invoiceNo: d.invoiceNo,
          invoiceDate: d.invoiceDate,
          taxableValue: d.taxableValue,
          igst: d.igst,
          cgst: d.cgst,
          sgst: d.sgst,
          cess: d.cess,
          docType,
          taxTotal2b: formatMoney(tax2b),
          booksTaxableValue: formatMoney(bTaxable.abs()),
          booksTaxTotal: formatMoney(bTax.abs()),
          differenceAmount: formatMoney(diff),
          matchStatus: "value_mismatch",
          matchedVoucherId: book.voucher_id,
        });
      }
    }

    for (const b of booksRows) {
      if (!b.supplier_gstin || matchedBookIds.has(b.voucher_id)) continue;
      missingIn2bCount += 1;
      const bTax = new Decimal(b.total_tax || "0");
      atRiskItc = atRiskItc.plus(bTax);
      lines.push({
        supplierGstin: b.supplier_gstin,
        supplierName: b.supplier_name,
        invoiceNo: b.reference ?? b.voucher_number,
        invoiceDate: b.date,
        taxableValue: "0.00",
        igst: "0.00",
        cgst: "0.00",
        sgst: "0.00",
        cess: "0.00",
        docType: "B2B",
        taxTotal2b: "0.00",
        booksTaxableValue: formatMoney(b.taxable_value || "0"),
        booksTaxTotal: formatMoney(bTax),
        differenceAmount: formatMoney(bTax),
        matchStatus: "missing_in_2b",
        matchedVoucherId: b.voucher_id,
      });
    }

    const [run] = await tx.execute<{ id: string }>(sql`
      INSERT INTO gstr2b_reconciliation_run (
        company_id, return_period, file_name, total_records,
        matched_count, mismatch_count, missing_in_books_count, missing_in_2b_count,
        eligible_itc, at_risk_itc, created_by
      )
      VALUES (
        ${scope.companyId}::uuid, ${input.returnPeriod}, ${input.fileName ?? "gstr2b.json"},
        ${lines.length}, ${matchedCount}, ${mismatchCount},
        ${missingInBooksCount}, ${missingIn2bCount},
        ${formatMoney(eligibleItc)}, ${formatMoney(atRiskItc)}, ${scope.userId}
      )
      RETURNING id
    `);

    if (lines.length > 0) {
      await tx.execute(sql`
        INSERT INTO gstr2b_reconciliation_line (
          company_id, run_id, supplier_gstin, supplier_name, invoice_no, invoice_date,
          taxable_value, igst, cgst, sgst, cess,
          books_taxable_value, books_tax_total, difference_amount,
          match_status, matched_voucher_id, doc_type
        )
        VALUES ${sql.join(
          lines.map(
            (ln) => sql`(
              ${scope.companyId}::uuid, ${run!.id}::uuid, ${ln.supplierGstin}, ${ln.supplierName},
              ${ln.invoiceNo}, ${ln.invoiceDate}, ${ln.taxableValue}, ${ln.igst},
              ${ln.cgst}, ${ln.sgst}, ${ln.cess},
              ${ln.booksTaxableValue}, ${ln.booksTaxTotal}, ${ln.differenceAmount},
              ${ln.matchStatus}, ${ln.matchedVoucherId ? sql`${ln.matchedVoucherId}::uuid` : sql`NULL`},
              ${ln.docType}
            )`,
          ),
          sql`, `,
        )}
      `);
    }

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "gstr2b_reconcile",
      entityType: "gstr2b_reconciliation_run",
      entityId: run!.id,
      changes: {
        returnPeriod: input.returnPeriod,
        matchedCount,
        mismatchCount,
        missingInBooksCount,
        missingIn2bCount,
      },
    });

    return {
      runId: run!.id,
      returnPeriod: input.returnPeriod,
      totalRecords: lines.length,
      matchedCount,
      mismatchCount,
      missingInBooksCount,
      missingIn2bCount,
      eligibleItc: formatMoney(eligibleItc),
      atRiskItc: formatMoney(atRiskItc),
      lines,
    };
  });
}

export async function listGstr2bRuns(scope: ReportScope) {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    return tx.execute<{
      id: string;
      return_period: string;
      file_name: string | null;
      total_records: number;
      matched_count: number;
      mismatch_count: number;
      missing_in_books_count: number;
      missing_in_2b_count: number;
      eligible_itc: string;
      at_risk_itc: string;
      created_at: string;
    }>(sql`
      SELECT id, return_period, file_name, total_records,
             matched_count, mismatch_count, missing_in_books_count,
             missing_in_2b_count, eligible_itc::text, at_risk_itc::text,
             created_at::text
      FROM gstr2b_reconciliation_run
      WHERE company_id = ${scope.companyId}::uuid
      ORDER BY created_at DESC
      LIMIT 10
    `);
  });
}
