import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
} from "@coridawn/contracts/money";
import type { ReportScope } from "@coridawn/contracts";
import type { GstSummary } from "./index";

ensureMoneyDecimalConfig();

type DbExecutor = {
  execute: <T extends Record<string, unknown> = Record<string, unknown>>(
    query: ReturnType<typeof sql>,
  ) => Promise<T[]>;
};

export interface Gstr1ItemDet {
  rt: string;
  txval: string;
  camt: string;
  samt: string;
  iamt: string;
  csamt: string;
}

export interface Gstr1PortalItem {
  num: number;
  itm_det: Gstr1ItemDet;
}

export interface Gstr1PortalJson {
  gstin: string;
  fp: string;
  gt: string;
  cur_gt: string;
  b2b: Array<{
    ctin: string;
    inv: Array<{
      inum: string;
      idt: string;
      val: string;
      pos: string;
      rchrg: "Y" | "N";
      inv_typ: "R" | "SEWP" | "SEWOP" | "DE";
      itms: Gstr1PortalItem[];
    }>;
  }>;
  b2cl: Array<{
    pos: string;
    inv: Array<{
      inum: string;
      idt: string;
      val: string;
      itms: Gstr1PortalItem[];
    }>;
  }>;
  b2cs: Array<{
    sply_ty: "INTRA" | "INTER";
    rt: string;
    typ: "OE";
    pos: string;
    txval: string;
    camt: string;
    samt: string;
    iamt: string;
    csamt: string;
  }>;
  exp: Array<{
    exp_typ: "WPAY" | "WOPAY";
    inv: Array<{
      inum: string;
      idt: string;
      val: string;
      itms: Array<{
        txval: string;
        rt: string;
        iamt: string;
        csamt: string;
      }>;
    }>;
  }>;
  cdnr: Array<{
    ctin: string;
    nt: Array<{
      ntty: "C" | "D";
      nt_num: string;
      nt_dt: string;
      val: string;
      pos: string;
      rchrg: "Y" | "N";
      inv_typ: "R" | "SEWP" | "SEWOP" | "DE";
      itms: Gstr1PortalItem[];
    }>;
  }>;
  cdnur: Array<{
    ntty: "C" | "D";
    nt_num: string;
    nt_dt: string;
    val: string;
    pos: string;
    typ: "B2CL" | "EXPWP" | "EXPWOP";
    itms: Gstr1PortalItem[];
  }>;
  hsn: {
    data: Array<{
      num: number;
      hsn_sc: string;
      uqc: string;
      qty: string;
      val: string;
      txval: string;
      camt: string;
      samt: string;
      iamt: string;
      csamt: string;
    }>;
  };
  doc_issue?: {
    doc_det: Array<{
      doc_num: number;
      doc_typ: string;
      docs: Array<{
        num: number;
        from: string;
        to: string;
        totnum: number;
        cancel: number;
        net_issue: number;
      }>;
    }>;
  };
  meta: {
    status: "AI-CA-INTERIM-APPROVED";
    prodEnabled: false;
    note: string;
    from: string;
    to: string;
  };
}

export interface Gstr3bPortalJson {
  gstin: string;
  ret_period: string;
  sup_details: {
    osup_det: {
      txval: string;
      iamt: string;
      camt: string;
      samt: string;
      csamt: string;
    };
    osup_zero: { txval: string; iamt: string; csamt: string };
    osup_nil_exmp: { txval: string };
    osup_rev: {
      txval: string;
      iamt: string;
      camt: string;
      samt: string;
      csamt: string;
    };
  };
  itc_elg: {
    itc_avl: Array<{
      ty: "OTH" | "ISRC";
      iamt: string;
      camt: string;
      samt: string;
      csamt: string;
    }>;
    itc_inelg?: Array<{
      ty: "RUL" | "OTH";
      iamt: string;
      camt: string;
      samt: string;
      csamt: string;
    }>;
  };
  intr_ltfee: {
    intr_details: { iamt: string; camt: string; samt: string; csamt: string };
  };
  meta: {
    status: "AI-CA-INTERIM-APPROVED";
    prodEnabled: false;
    note: string;
    from: string;
    to: string;
    rcmItcRecognition?: "on_payment" | "on_posting";
    rcmDeferredItc?: {
      iamt: string;
      camt: string;
      samt: string;
      csamt: string;
    };
  };
}

/**
 * Pure GSTR-1 Table 13 (`doc_issue`) builder per DEC-05:
 * Retains cancelled serial numbers in sequence ranges (`totnum`, `cancel`, `net_issue`).
 */
export function buildGstr1DocIssueTable(
  rows: ReadonlyArray<{
    voucherType: string;
    voucherNumber: string;
    status: string;
    isCancelled?: boolean | null;
  }>,
): NonNullable<Gstr1PortalJson["doc_issue"]> {
  const natureConfig: Record<
    string,
    { docNum: number; docTyp: string } | undefined
  > = {
    sales: { docNum: 1, docTyp: "Invoices for outward supply" },
    debit_note: { docNum: 4, docTyp: "Debit Note" },
    credit_note: { docNum: 5, docTyp: "Credit Note" },
  };

  const grouped = new Map<
    number,
    { docTyp: string; serials: string[]; cancelCount: number }
  >();

  for (const r of rows) {
    const numStr = r.voucherNumber?.trim();
    if (!numStr || numStr.toUpperCase() === "DRAFT") continue;
    const nature = natureConfig[r.voucherType];
    if (!nature) continue;
    const bucket = grouped.get(nature.docNum) ?? {
      docTyp: nature.docTyp,
      serials: [],
      cancelCount: 0,
    };
    bucket.serials.push(numStr);
    if (
      r.status === "cancelled" ||
      r.status === "reversed" ||
      Boolean(r.isCancelled)
    ) {
      bucket.cancelCount += 1;
    }
    grouped.set(nature.docNum, bucket);
  }

  return {
    doc_det: Array.from(grouped.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([doc_num, bucket]) => {
        const sorted = [...bucket.serials].sort((a, b) => a.localeCompare(b));
        const totnum = sorted.length;
        const cancel = bucket.cancelCount;
        return {
          doc_num,
          doc_typ: bucket.docTyp,
          docs: [
            {
              num: 1,
              from: sorted[0]!,
              to: sorted[sorted.length - 1]!,
              totnum,
              cancel,
              net_issue: Math.max(0, totnum - cancel),
            },
          ],
        };
      }),
  };
}

const B2CL_THRESHOLD = new Decimal("100000");

const UQC_MAP: Record<string, string> = {
  nos: "NOS",
  no: "NOS",
  unit: "UNT",
  units: "UNT",
  unt: "UNT",
  pcs: "PCS",
  pc: "PCS",
  piece: "PCS",
  pieces: "PCS",
  kg: "KGS",
  kgs: "KGS",
  kilogram: "KGS",
  g: "GMS",
  gm: "GMS",
  gms: "GMS",
  gram: "GMS",
  mt: "MTS",
  mts: "MTS",
  ton: "TON",
  tonne: "TON",
  l: "LTR",
  ltr: "LTR",
  litre: "LTR",
  ml: "MLT",
  mlt: "MLT",
  m: "MTR",
  mtr: "MTR",
  meter: "MTR",
  cm: "CMS",
  cms: "CMS",
  sqft: "SQF",
  sqf: "SQF",
  sqm: "SQM",
  box: "BOX",
  boxes: "BOX",
  bag: "BAG",
  bags: "BAG",
  set: "SET",
  sets: "SET",
  doz: "DOZ",
  dozen: "DOZ",
  rol: "ROL",
  roll: "ROL",
  rolls: "ROL",
  pac: "PAC",
  pack: "PAC",
  pkt: "PAC",
  btl: "BTL",
  bottle: "BTL",
  can: "CAN",
  ctn: "CTN",
  carton: "CTN",
  drm: "DRM",
  prs: "PRS",
  pair: "PRS",
  oth: "OTH",
};

export function toGstnUqc(rawUnit: string | null | undefined): string {
  if (!rawUnit) return "OTH";
  const cleaned = rawUnit
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  return (
    UQC_MAP[cleaned] ?? (cleaned.length === 3 ? cleaned.toUpperCase() : "OTH")
  );
}

function formatGstnDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return d && m && y ? `${d}-${m}-${y}` : iso;
}

function filingPeriodOf(from: string): string {
  const [y, m] = from.split("-");
  return m && y ? `${m}${y}` : "";
}

const dec = (v: string | null | undefined) => new Decimal(v ?? "0");

function invTypeOf(
  supplyType: string | null | undefined,
): "R" | "SEWP" | "SEWOP" | "DE" {
  switch (supplyType) {
    case "sez_wp":
      return "SEWP";
    case "sez_wop":
      return "SEWOP";
    case "deemed_export":
      return "DE";
    default:
      return "R";
  }
}

type RateBucket = {
  rt: string;
  txval: Decimal;
  camt: Decimal;
  samt: Decimal;
  iamt: Decimal;
  csamt: Decimal;
};

function mergeRateBucket(
  map: Map<string, RateBucket>,
  row: {
    rate: string;
    taxable_value: string;
    cgst: string;
    sgst: string;
    igst: string;
    cess: string;
  },
) {
  const rt = formatMoney(dec(row.rate));
  const b = map.get(rt) ?? {
    rt,
    txval: D(0),
    camt: D(0),
    samt: D(0),
    iamt: D(0),
    csamt: D(0),
  };
  b.txval = b.txval.plus(dec(row.taxable_value));
  b.camt = b.camt.plus(dec(row.cgst));
  b.samt = b.samt.plus(dec(row.sgst));
  b.iamt = b.iamt.plus(dec(row.igst));
  b.csamt = b.csamt.plus(dec(row.cess));
  map.set(rt, b);
}

function serializeRateItems(map: Map<string, RateBucket>): Gstr1PortalItem[] {
  return Array.from(map.values()).map((b, idx) => ({
    num: (idx + 1) * 100 + parseInt(formatFixed(D(b.rt), 0), 10),
    itm_det: {
      rt: b.rt,
      txval: formatMoney(b.txval),
      camt: formatMoney(b.camt),
      samt: formatMoney(b.samt),
      iamt: formatMoney(b.iamt),
      csamt: formatMoney(b.csamt),
    },
  }));
}

export async function generateGstr1PortalJson(
  tx: DbExecutor,
  scope: ReportScope,
  from: string,
  to: string,
  _summary: GstSummary,
): Promise<Gstr1PortalJson> {
  const [co] = await tx.execute<{
    gstin: string | null;
    state_code: string | null;
  }>(sql`
    SELECT gstin, state_code FROM company WHERE id = ${scope.companyId}::uuid LIMIT 1
  `);
  const companyGstin = co?.gstin ?? "UNREGISTERED";
  const sellerState =
    co?.state_code ??
    (co?.gstin && co.gstin.length >= 2 ? co.gstin.slice(0, 2) : null);
  if (!sellerState) {
    throw new Error(
      "Company state code or GSTIN is required before generating GSTR-1 portal JSON.",
    );
  }

  type DocLineRow = {
    voucher_number: string;
    document_type: "sales" | "credit_note" | "debit_note";
    document_date: string;
    party_gstin: string | null;
    party_state_code: string | null;
    place_of_supply: string | null;
    place_of_supply_state_code: string | null;
    supply_type: string | null;
    is_reverse_charge: boolean;
    grand_total: string;
    rate: string;
    taxable_value: string;
    cgst: string;
    sgst: string;
    igst: string;
    cess: string;
  };

  const rows = await tx.execute<DocLineRow>(sql`
    SELECT
      v.voucher_number,
      d.document_type,
      d.document_date::text AS document_date,
      d.party_gstin,
      d.party_state_code,
      d.place_of_supply,
      d.place_of_supply_state_code,
      COALESCE(d.supply_type, 'regular') AS supply_type,
      COALESCE(d.is_reverse_charge, v.is_reverse_charge, false) AS is_reverse_charge,
      d.grand_total::text AS grand_total,
      l.rate::text AS rate,
      l.taxable_value::text AS taxable_value,
      l.cgst::text AS cgst,
      l.sgst::text AS sgst,
      l.igst::text AS igst,
      l.cess::text AS cess
    FROM gst_document d
    JOIN voucher v ON v.id = d.voucher_id AND v.company_id = d.company_id
    JOIN gst_document_line l ON l.document_id = d.id AND l.company_id = d.company_id
    WHERE d.company_id = ${scope.companyId}::uuid
      AND d.status = 'active'
      AND (
        d.document_type IN ('sales', 'credit_note')
        OR (
          d.document_type = 'debit_note'
          AND EXISTS (
            SELECT 1
            FROM voucher_line vl
            JOIN account a ON a.id = vl.account_id
            WHERE vl.voucher_id = v.id AND vl.is_party = true AND a.party_type = 'debtor'
          )
        )
      )
      AND COALESCE(d.gst_treatment, 'gst_adjusted') <> 'commercial_only'
      AND d.document_date >= ${from}::date
      AND d.document_date <= ${to}::date
      AND v.status = 'posted'
      AND v.is_cancelled = false
      AND COALESCE(v.is_optional, false) = false
      AND COALESCE(v.is_post_dated, false) = false
    ORDER BY d.document_date ASC, v.voucher_number ASC, l.position ASC
  `);

  type InvAccum = {
    inum: string;
    idt: string;
    val: Decimal;
    pos: string;
    rchrg: "Y" | "N";
    inv_typ: "R" | "SEWP" | "SEWOP" | "DE";
    ntty?: "C" | "D";
    byRate: Map<string, RateBucket>;
  };

  const b2bByGstin = new Map<string, Map<string, InvAccum>>();
  const cdnrByGstin = new Map<string, Map<string, InvAccum>>();
  const b2clByPos = new Map<string, Map<string, InvAccum>>();
  const expByType = new Map<"WPAY" | "WOPAY", Map<string, InvAccum>>();
  const cdnurMap = new Map<
    string,
    InvAccum & { typ: "B2CL" | "EXPWP" | "EXPWOP" }
  >();
  const b2csAgg = new Map<
    string,
    {
      sply_ty: "INTRA" | "INTER";
      rt: string;
      pos: string;
      txval: Decimal;
      camt: Decimal;
      samt: Decimal;
      iamt: Decimal;
      csamt: Decimal;
    }
  >();

  let totalTaxable = new Decimal(0);

  for (const r of rows) {
    const sign = r.document_type === "credit_note" ? -1 : 1;
    totalTaxable = totalTaxable.plus(dec(r.taxable_value).times(sign));
    const pos: string =
      r.place_of_supply_state_code ||
      r.party_state_code ||
      (r.party_gstin && r.party_gstin.length >= 2
        ? r.party_gstin.slice(0, 2)
        : sellerState);
    const supplyType = r.supply_type ?? "regular";
    const isExport = supplyType === "export_wp" || supplyType === "export_wop";
    const isSez = supplyType === "sez_wp" || supplyType === "sez_wop";
    const isInter =
      r.place_of_supply === "inter_state" ||
      isExport ||
      isSez ||
      pos !== sellerState ||
      !dec(r.igst).isZero();
    const rchrg: "Y" | "N" = r.is_reverse_charge ? "Y" : "N";
    const inv_typ = invTypeOf(supplyType);

    if (r.document_type === "credit_note" || r.document_type === "debit_note") {
      const ntty: "C" | "D" = r.document_type === "debit_note" ? "D" : "C";
      if (r.party_gstin) {
        let partyMap = cdnrByGstin.get(r.party_gstin);
        if (!partyMap) {
          partyMap = new Map();
          cdnrByGstin.set(r.party_gstin, partyMap);
        }
        let note = partyMap.get(r.voucher_number);
        if (!note) {
          note = {
            inum: r.voucher_number,
            idt: formatGstnDate(r.document_date),
            val: dec(r.grand_total),
            pos,
            rchrg,
            inv_typ,
            ntty,
            byRate: new Map(),
          };
          partyMap.set(r.voucher_number, note);
        }
        mergeRateBucket(note.byRate, r);
      } else if (
        isExport ||
        isSez ||
        (isInter && dec(r.grand_total).gt(B2CL_THRESHOLD))
      ) {
        const typ: "B2CL" | "EXPWP" | "EXPWOP" =
          supplyType === "export_wp" || supplyType === "sez_wp"
            ? "EXPWP"
            : supplyType === "export_wop" || supplyType === "sez_wop"
              ? "EXPWOP"
              : "B2CL";
        let note = cdnurMap.get(r.voucher_number);
        if (!note) {
          note = {
            inum: r.voucher_number,
            idt: formatGstnDate(r.document_date),
            val: dec(r.grand_total),
            pos: isExport ? "96" : pos,
            rchrg: "N",
            inv_typ: "R",
            ntty,
            typ,
            byRate: new Map(),
          };
          cdnurMap.set(r.voucher_number, note);
        }
        mergeRateBucket(note.byRate, r);
      } else {
        const sply_ty: "INTRA" | "INTER" = isInter ? "INTER" : "INTRA";
        const key = `${sply_ty}|${pos}|${formatMoney(dec(r.rate))}`;
        const bucket = b2csAgg.get(key) ?? {
          sply_ty,
          rt: formatMoney(dec(r.rate)),
          pos,
          txval: new Decimal(0),
          camt: new Decimal(0),
          samt: new Decimal(0),
          iamt: new Decimal(0),
          csamt: new Decimal(0),
        };
        bucket.txval = bucket.txval.plus(dec(r.taxable_value).times(sign));
        bucket.camt = bucket.camt.plus(dec(r.cgst).times(sign));
        bucket.samt = bucket.samt.plus(dec(r.sgst).times(sign));
        bucket.iamt = bucket.iamt.plus(dec(r.igst).times(sign));
        bucket.csamt = bucket.csamt.plus(dec(r.cess).times(sign));
        b2csAgg.set(key, bucket);
      }
      continue;
    }

    // Sales invoices
    if (isExport) {
      const expTyp = supplyType === "export_wp" ? "WPAY" : "WOPAY";
      let invMap = expByType.get(expTyp);
      if (!invMap) {
        invMap = new Map();
        expByType.set(expTyp, invMap);
      }
      let inv = invMap.get(r.voucher_number);
      if (!inv) {
        inv = {
          inum: r.voucher_number,
          idt: formatGstnDate(r.document_date),
          val: dec(r.grand_total),
          pos: "96",
          rchrg: "N",
          inv_typ: "R",
          byRate: new Map(),
        };
        invMap.set(r.voucher_number, inv);
      }
      mergeRateBucket(inv.byRate, r);
    } else if (r.party_gstin) {
      let partyMap = b2bByGstin.get(r.party_gstin);
      if (!partyMap) {
        partyMap = new Map();
        b2bByGstin.set(r.party_gstin, partyMap);
      }
      let inv = partyMap.get(r.voucher_number);
      if (!inv) {
        inv = {
          inum: r.voucher_number,
          idt: formatGstnDate(r.document_date),
          val: dec(r.grand_total),
          pos,
          rchrg,
          inv_typ,
          byRate: new Map(),
        };
        partyMap.set(r.voucher_number, inv);
      }
      mergeRateBucket(inv.byRate, r);
    } else if (isInter && dec(r.grand_total).gt(B2CL_THRESHOLD)) {
      let posMap = b2clByPos.get(pos);
      if (!posMap) {
        posMap = new Map();
        b2clByPos.set(pos, posMap);
      }
      let inv = posMap.get(r.voucher_number);
      if (!inv) {
        inv = {
          inum: r.voucher_number,
          idt: formatGstnDate(r.document_date),
          val: dec(r.grand_total),
          pos,
          rchrg: "N",
          inv_typ: "R",
          byRate: new Map(),
        };
        posMap.set(r.voucher_number, inv);
      }
      mergeRateBucket(inv.byRate, r);
    } else {
      const sply_ty: "INTRA" | "INTER" = isInter ? "INTER" : "INTRA";
      const key = `${sply_ty}|${pos}|${formatMoney(dec(r.rate))}`;
      const bucket = b2csAgg.get(key) ?? {
        sply_ty,
        rt: formatMoney(dec(r.rate)),
        pos,
        txval: new Decimal(0),
        camt: new Decimal(0),
        samt: new Decimal(0),
        iamt: new Decimal(0),
        csamt: new Decimal(0),
      };
      bucket.txval = bucket.txval.plus(dec(r.taxable_value));
      bucket.camt = bucket.camt.plus(dec(r.cgst));
      bucket.samt = bucket.samt.plus(dec(r.sgst));
      bucket.iamt = bucket.iamt.plus(dec(r.igst));
      bucket.csamt = bucket.csamt.plus(dec(r.cess));
      b2csAgg.set(key, bucket);
    }
  }

  const hsnRawRows = await tx.execute<{
    hsn_sac: string | null;
    unit_symbol: string | null;
    qty: string;
    taxable: string;
    cgst: string;
    sgst: string;
    igst: string;
    cess: string;
  }>(sql`
    SELECT
      COALESCE(l.hsn_sac, '—') AS hsn_sac,
      COALESCE(l.unit_symbol, 'OTH') AS unit_symbol,
      COALESCE(SUM(
        CASE WHEN d.document_type = 'credit_note'
             THEN -COALESCE(l.quantity, 0) ELSE COALESCE(l.quantity, 0) END
      ), 0)::text AS qty,
      COALESCE(SUM(
        CASE WHEN d.document_type = 'credit_note'
             THEN -l.taxable_value ELSE l.taxable_value END
      ), 0)::text AS taxable,
      COALESCE(SUM(
        CASE WHEN d.document_type = 'credit_note'
             THEN -l.cgst ELSE l.cgst END
      ), 0)::text AS cgst,
      COALESCE(SUM(
        CASE WHEN d.document_type = 'credit_note'
             THEN -l.sgst ELSE l.sgst END
      ), 0)::text AS sgst,
      COALESCE(SUM(
        CASE WHEN d.document_type = 'credit_note'
             THEN -l.igst ELSE l.igst END
      ), 0)::text AS igst,
      COALESCE(SUM(
        CASE WHEN d.document_type = 'credit_note'
             THEN -l.cess ELSE l.cess END
      ), 0)::text AS cess
    FROM gst_document_line l
    JOIN gst_document d ON d.id = l.document_id AND d.company_id = l.company_id
    JOIN voucher v ON v.id = d.voucher_id AND v.company_id = d.company_id
    WHERE d.company_id = ${scope.companyId}::uuid
      AND d.status = 'active'
      AND d.document_date >= ${from}::date
      AND d.document_date <= ${to}::date
      AND (
        d.document_type IN ('sales', 'credit_note')
        OR (
          d.document_type = 'debit_note'
          AND EXISTS (
            SELECT 1
            FROM voucher_line vl
            JOIN account a ON a.id = vl.account_id
            WHERE vl.voucher_id = v.id AND vl.is_party = true AND a.party_type = 'debtor'
          )
        )
      )
      AND COALESCE(d.gst_treatment, 'gst_adjusted') <> 'commercial_only'
      AND v.status = 'posted'
      AND v.is_cancelled = false
      AND COALESCE(v.is_optional, false) = false
      AND COALESCE(v.is_post_dated, false) = false
    GROUP BY l.hsn_sac, l.unit_symbol
    ORDER BY l.hsn_sac, l.unit_symbol
  `);

  const issuedVouchers = await tx.execute<{
    voucher_type: string;
    voucher_number: string;
    status: string;
    is_cancelled: boolean;
  }>(sql`
    SELECT v.voucher_type, v.voucher_number, v.status, COALESCE(v.is_cancelled, false) AS is_cancelled
    FROM voucher v
    WHERE v.company_id = ${scope.companyId}::uuid
      AND v.date >= ${from}::date
      AND v.date <= ${to}::date
      AND v.status IN ('posted', 'reversed', 'cancelled', 'amended')
      AND COALESCE(v.is_optional, false) = false
      AND COALESCE(v.is_post_dated, false) = false
      AND (
        v.voucher_type IN ('sales', 'credit_note')
        OR (
          v.voucher_type = 'debit_note'
          AND EXISTS (
            SELECT 1 FROM voucher_line vl JOIN account a ON a.id = vl.account_id
            WHERE vl.voucher_id = v.id AND vl.is_party = true AND a.party_type = 'debtor'
          )
        )
      )
    ORDER BY v.voucher_type ASC, v.voucher_number ASC
  `);
  const doc_issue = buildGstr1DocIssueTable(
    issuedVouchers.map((r) => ({
      voucherType: r.voucher_type,
      voucherNumber: r.voucher_number,
      status: r.status,
      isCancelled: r.is_cancelled,
    })),
  );

  return {
    gstin: companyGstin,
    fp: filingPeriodOf(from),
    gt: formatMoney(totalTaxable),
    cur_gt: formatMoney(totalTaxable),
    b2b: Array.from(b2bByGstin.entries()).map(([ctin, invMap]) => ({
      ctin,
      inv: Array.from(invMap.values()).map((inv) => ({
        inum: inv.inum,
        idt: inv.idt,
        val: formatMoney(inv.val),
        pos: inv.pos,
        rchrg: inv.rchrg,
        inv_typ: inv.inv_typ,
        itms: serializeRateItems(inv.byRate),
      })),
    })),
    b2cl: Array.from(b2clByPos.entries()).map(([pos, invMap]) => ({
      pos,
      inv: Array.from(invMap.values()).map((inv) => ({
        inum: inv.inum,
        idt: inv.idt,
        val: formatMoney(inv.val),
        itms: serializeRateItems(inv.byRate),
      })),
    })),
    b2cs: Array.from(b2csAgg.values()).map((b) => ({
      sply_ty: b.sply_ty,
      rt: b.rt,
      typ: "OE",
      pos: b.pos,
      txval: formatMoney(b.txval),
      camt: formatMoney(b.camt),
      samt: formatMoney(b.samt),
      iamt: formatMoney(b.iamt),
      csamt: formatMoney(b.csamt),
    })),
    exp: Array.from(expByType.entries()).map(([exp_typ, invMap]) => ({
      exp_typ,
      inv: Array.from(invMap.values()).map((inv) => ({
        inum: inv.inum,
        idt: inv.idt,
        val: formatMoney(inv.val),
        itms: Array.from(inv.byRate.values()).map((b) => ({
          txval: formatMoney(b.txval),
          rt: b.rt,
          iamt: formatMoney(b.iamt),
          csamt: formatMoney(b.csamt),
        })),
      })),
    })),
    cdnr: Array.from(cdnrByGstin.entries()).map(([ctin, noteMap]) => ({
      ctin,
      nt: Array.from(noteMap.values()).map((n) => ({
        ntty: n.ntty ?? ("C" as const),
        nt_num: n.inum,
        nt_dt: n.idt,
        val: formatMoney(n.val),
        pos: n.pos,
        rchrg: n.rchrg,
        inv_typ: n.inv_typ,
        itms: serializeRateItems(n.byRate),
      })),
    })),
    cdnur: Array.from(cdnurMap.values()).map((n) => ({
      ntty: n.ntty ?? ("C" as const),
      nt_num: n.inum,
      nt_dt: n.idt,
      val: formatMoney(n.val),
      pos: n.pos,
      typ: n.typ,
      itms: serializeRateItems(n.byRate),
    })),
    hsn: {
      data: hsnRawRows.map((h, i) => {
        const val = dec(h.taxable)
          .plus(h.cgst)
          .plus(h.sgst)
          .plus(h.igst)
          .plus(h.cess);
        return {
          num: i + 1,
          hsn_sc: !h.hsn_sac || h.hsn_sac === "—" ? "NA" : h.hsn_sac,
          uqc: toGstnUqc(h.unit_symbol),
          qty: formatMoney(dec(h.qty)),
          val: formatMoney(val),
          txval: formatMoney(dec(h.taxable)),
          camt: formatMoney(dec(h.cgst)),
          samt: formatMoney(dec(h.sgst)),
          iamt: formatMoney(dec(h.igst)),
          csamt: formatMoney(dec(h.cess)),
        };
      }),
    },
    doc_issue,
    meta: {
      status: "AI-CA-INTERIM-APPROVED",
      prodEnabled: false,
      note: "Generated from posted ledger documents with decimal.js; review with your CA before portal upload.",
      from,
      to,
    },
  };
}

export async function generateGstr3bPortalJson(
  tx: DbExecutor,
  scope: ReportScope,
  from: string,
  to: string,
  summary: GstSummary,
): Promise<Gstr3bPortalJson> {
  const [co] = await tx.execute<{ gstin: string | null }>(sql`
    SELECT gstin FROM company WHERE id = ${scope.companyId}::uuid LIMIT 1
  `);
  const sumBucket = (rows: GstSummary["outward"], filterZeroRated: boolean) => {
    let txval = new Decimal(0);
    let iamt = new Decimal(0);
    let camt = new Decimal(0);
    let samt = new Decimal(0);
    let csamt = new Decimal(0);
    for (const r of rows) {
      const isZero = new Decimal(r.rate || "0").isZero();
      if (filterZeroRated !== isZero) continue;
      txval = txval.plus(r.taxable);
      iamt = iamt.plus(r.igst);
      camt = camt.plus(r.cgst);
      samt = samt.plus(r.sgst);
      csamt = csamt.plus(r.cess);
    }
    return { txval, iamt, camt, samt, csamt };
  };

  // Query zero-rated Export / SEZ outward supplies (3.1(b)) separately so we do not double-count in 3.1(a)/(c)
  const zeroRatedRows = await tx.execute<{
    txval: string;
    iamt: string;
    csamt: string;
    txval_zero_rate_col: string;
  }>(sql`
    SELECT
      COALESCE(SUM(CASE WHEN d.document_type = 'sales' THEN d.taxable_value ELSE -d.taxable_value END), 0)::text AS txval,
      COALESCE(SUM(CASE WHEN d.document_type = 'sales' THEN d.igst ELSE -d.igst END), 0)::text AS iamt,
      COALESCE(SUM(CASE WHEN d.document_type = 'sales' THEN d.cess ELSE -d.cess END), 0)::text AS csamt,
      COALESCE(SUM(CASE WHEN d.igst = 0 AND d.cess = 0 THEN (CASE WHEN d.document_type = 'sales' THEN d.taxable_value ELSE -d.taxable_value END) ELSE 0 END), 0)::text AS txval_zero_rate_col
    FROM gst_document d
    JOIN voucher v ON v.id = d.voucher_id AND v.company_id = d.company_id
    WHERE d.company_id = ${scope.companyId}::uuid
      AND d.status = 'active'
      AND d.document_type IN ('sales', 'credit_note')
      AND COALESCE(d.supply_type, 'regular') IN ('export_wp', 'export_wop', 'sez_wp', 'sez_wop')
      AND d.document_date >= ${from}::date
      AND d.document_date <= ${to}::date
      AND v.status = 'posted'
      AND v.is_cancelled = false
  `);
  const zr = zeroRatedRows[0];
  const zeroRatedTx = dec(zr?.txval);
  const zeroRatedIgst = dec(zr?.iamt);
  const zeroRatedCess = dec(zr?.csamt);
  const zeroRatedRate0Tx = dec(zr?.txval_zero_rate_col);

  const outTaxable = sumBucket(summary.outward, false);
  const outCredit = sumBucket(summary.creditNotes, false);
  const netOutTx = Decimal.max(
    new Decimal(0),
    outTaxable.txval
      .minus(outCredit.txval)
      .minus(zeroRatedTx.minus(zeroRatedRate0Tx)),
  );
  const netOutIgst = Decimal.max(
    new Decimal(0),
    outTaxable.iamt.minus(outCredit.iamt).minus(zeroRatedIgst),
  );
  const netOutCgst = outTaxable.camt.minus(outCredit.camt);
  const netOutSgst = outTaxable.samt.minus(outCredit.samt);
  const netOutCess = Decimal.max(
    new Decimal(0),
    outTaxable.csamt.minus(outCredit.csamt).minus(zeroRatedCess),
  );

  const outNilExmp = sumBucket(summary.outward, true);
  const outCreditNil = sumBucket(summary.creditNotes, true);
  const netNilExmp = Decimal.max(
    new Decimal(0),
    outNilExmp.txval.minus(outCreditNil.txval).minus(zeroRatedRate0Tx),
  );

  const inTaxable = sumBucket(summary.inward, false);
  const inDebit = sumBucket(summary.debitNotes, false);
  const itcIgst = inTaxable.iamt.minus(inDebit.iamt);
  const itcCgst = inTaxable.camt.minus(inDebit.camt);
  const itcSgst = inTaxable.samt.minus(inDebit.samt);
  const itcCess = inTaxable.csamt.minus(inDebit.csamt);

  const blockedRows = await tx.execute<{
    iamt: string;
    camt: string;
    samt: string;
    csamt: string;
  }>(sql`
    SELECT
      COALESCE(SUM(CASE WHEN d.document_type = 'purchase' THEN COALESCE(d.blocked_itc_igst, 0) ELSE -COALESCE(d.blocked_itc_igst, 0) END), 0)::text AS iamt,
      COALESCE(SUM(CASE WHEN d.document_type = 'purchase' THEN COALESCE(d.blocked_itc_cgst, 0) ELSE -COALESCE(d.blocked_itc_cgst, 0) END), 0)::text AS camt,
      COALESCE(SUM(CASE WHEN d.document_type = 'purchase' THEN COALESCE(d.blocked_itc_sgst, 0) ELSE -COALESCE(d.blocked_itc_sgst, 0) END), 0)::text AS samt,
      COALESCE(SUM(CASE WHEN d.document_type = 'purchase' THEN COALESCE(d.blocked_itc_cess, 0) ELSE -COALESCE(d.blocked_itc_cess, 0) END), 0)::text AS csamt
    FROM gst_document d
    JOIN voucher v ON v.id = d.voucher_id AND v.company_id = d.company_id
    WHERE d.company_id = ${scope.companyId}::uuid
      AND d.status = 'active'
      AND d.document_type IN ('purchase', 'debit_note')
      AND d.document_date >= ${from}::date
      AND d.document_date <= ${to}::date
      AND v.status = 'posted'
      AND v.is_cancelled = false
  `);
  const blk = blockedRows[0];
  const blkIgst = Decimal.max(new Decimal(0), dec(blk?.iamt));
  const blkCgst = Decimal.max(new Decimal(0), dec(blk?.camt));
  const blkSgst = Decimal.max(new Decimal(0), dec(blk?.samt));
  const blkCess = Decimal.max(new Decimal(0), dec(blk?.csamt));

  const settingsRows = await tx.execute<{
    rcm_itc_recognition: string | null;
  }>(sql`
    SELECT COALESCE(rcm_itc_recognition, 'on_payment') AS rcm_itc_recognition
    FROM gst_settings
    WHERE company_id = ${scope.companyId}::uuid
    LIMIT 1
  `);
  const rcmItcRecognition: "on_payment" | "on_posting" =
    settingsRows[0]?.rcm_itc_recognition === "on_posting"
      ? "on_posting"
      : "on_payment";

  const rcmRows = await tx.execute<{
    txval: string;
    iamt: string;
    camt: string;
    samt: string;
    csamt: string;
  }>(sql`
    SELECT
      COALESCE(SUM(d.taxable_value), 0)::text AS txval,
      COALESCE(SUM(d.igst), 0)::text AS iamt,
      COALESCE(SUM(d.cgst), 0)::text AS camt,
      COALESCE(SUM(d.sgst), 0)::text AS samt,
      COALESCE(SUM(d.cess), 0)::text AS csamt
    FROM gst_document d
    JOIN voucher v ON v.id = d.voucher_id AND v.company_id = d.company_id
    WHERE d.company_id = ${scope.companyId}::uuid
      AND d.status = 'active'
      AND d.document_type = 'purchase'
      AND d.document_date >= ${from}::date
      AND d.document_date <= ${to}::date
      AND v.status = 'posted'
      AND v.is_cancelled = false
      AND COALESCE(v.is_optional, false) = false
      AND COALESCE(v.is_post_dated, false) = false
      AND v.is_reverse_charge = true
  `);
  const rcm = rcmRows[0];
  const rcmTx = formatMoney(dec(rcm?.txval));
  const rcmIgst = formatMoney(dec(rcm?.iamt));
  const rcmCgst = formatMoney(dec(rcm?.camt));
  const rcmSgst = formatMoney(dec(rcm?.samt));
  const rcmCess = formatMoney(dec(rcm?.csamt));

  let rcmClaimIgst = rcmIgst;
  let rcmClaimCgst = rcmCgst;
  let rcmClaimSgst = rcmSgst;
  let rcmClaimCess = rcmCess;

  if (rcmItcRecognition === "on_payment") {
    const paidRcmRows = await tx.execute<{
      iamt: string;
      camt: string;
      samt: string;
      csamt: string;
    }>(sql`
      SELECT
        COALESCE(SUM(CASE WHEN a.code = 'IGST_IN' OR LOWER(a.name) = 'input igst' THEN vl.debit - vl.credit ELSE 0 END), 0)::text AS iamt,
        COALESCE(SUM(CASE WHEN a.code = 'CGST_IN' OR LOWER(a.name) = 'input cgst' THEN vl.debit - vl.credit ELSE 0 END), 0)::text AS camt,
        COALESCE(SUM(CASE WHEN a.code = 'SGST_IN' OR LOWER(a.name) = 'input sgst' THEN vl.debit - vl.credit ELSE 0 END), 0)::text AS samt,
        COALESCE(SUM(CASE WHEN a.code = 'CESS_IN' OR LOWER(a.name) ~ 'input.*cess' THEN vl.debit - vl.credit ELSE 0 END), 0)::text AS csamt
      FROM voucher v
      JOIN voucher_line vl ON vl.voucher_id = v.id AND vl.company_id = v.company_id
      JOIN account a ON a.id = vl.account_id AND a.company_id = vl.company_id
      WHERE v.company_id = ${scope.companyId}::uuid
        AND v.voucher_subtype = 'gst_payment'
        AND v.status = 'posted'
        AND v.is_cancelled = false
        AND COALESCE(v.is_optional, false) = false
        AND COALESCE(v.is_post_dated, false) = false
        AND v.date >= ${from}::date
        AND v.date <= ${to}::date
    `);
    const paid = paidRcmRows[0];
    rcmClaimIgst = formatMoney(Decimal.max(new Decimal(0), dec(paid?.iamt)));
    rcmClaimCgst = formatMoney(Decimal.max(new Decimal(0), dec(paid?.camt)));
    rcmClaimSgst = formatMoney(Decimal.max(new Decimal(0), dec(paid?.samt)));
    rcmClaimCess = formatMoney(Decimal.max(new Decimal(0), dec(paid?.csamt)));
  }

  const deferredIgst = formatMoney(
    Decimal.max(new Decimal(0), dec(rcmIgst).minus(rcmClaimIgst)),
  );
  const deferredCgst = formatMoney(
    Decimal.max(new Decimal(0), dec(rcmCgst).minus(rcmClaimCgst)),
  );
  const deferredSgst = formatMoney(
    Decimal.max(new Decimal(0), dec(rcmSgst).minus(rcmClaimSgst)),
  );
  const deferredCess = formatMoney(
    Decimal.max(new Decimal(0), dec(rcmCess).minus(rcmClaimCess)),
  );

  return {
    gstin: co?.gstin ?? "UNREGISTERED",
    ret_period: filingPeriodOf(from),
    sup_details: {
      osup_det: {
        txval: formatMoney(netOutTx),
        iamt: formatMoney(netOutIgst),
        camt: formatMoney(netOutCgst),
        samt: formatMoney(netOutSgst),
        csamt: formatMoney(netOutCess),
      },
      osup_zero: {
        txval: formatMoney(Decimal.max(D(0), zeroRatedTx)),
        iamt: formatMoney(Decimal.max(D(0), zeroRatedIgst)),
        csamt: formatMoney(Decimal.max(D(0), zeroRatedCess)),
      },
      osup_nil_exmp: { txval: formatMoney(netNilExmp) },
      osup_rev: {
        txval: rcmTx,
        iamt: rcmIgst,
        camt: rcmCgst,
        samt: rcmSgst,
        csamt: rcmCess,
      },
    },
    itc_elg: {
      itc_avl: [
        {
          ty: "ISRC",
          iamt: rcmClaimIgst,
          camt: rcmClaimCgst,
          samt: rcmClaimSgst,
          csamt: rcmClaimCess,
        },
        {
          ty: "OTH",
          iamt: formatMoney(
            Decimal.max(D(0), itcIgst.minus(rcmIgst).minus(blkIgst)),
          ),
          camt: formatMoney(
            Decimal.max(D(0), itcCgst.minus(rcmCgst).minus(blkCgst)),
          ),
          samt: formatMoney(
            Decimal.max(D(0), itcSgst.minus(rcmSgst).minus(blkSgst)),
          ),
          csamt: formatMoney(
            Decimal.max(D(0), itcCess.minus(rcmCess).minus(blkCess)),
          ),
        },
      ],
      itc_inelg: [
        {
          ty: "RUL",
          iamt: formatMoney(blkIgst),
          camt: formatMoney(blkCgst),
          samt: formatMoney(blkSgst),
          csamt: formatMoney(blkCess),
        },
      ],
    },
    intr_ltfee: {
      intr_details: { iamt: "0.00", camt: "0.00", samt: "0.00", csamt: "0.00" },
    },
    meta: {
      status: "AI-CA-INTERIM-APPROVED",
      prodEnabled: false,
      note: "Generated from posted ledger documents with decimal.js; review with your CA before portal upload.",
      from,
      to,
      rcmItcRecognition,
      rcmDeferredItc: {
        iamt: deferredIgst,
        camt: deferredCgst,
        samt: deferredSgst,
        csamt: deferredCess,
      },
    },
  };
}
