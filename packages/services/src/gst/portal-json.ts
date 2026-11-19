import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type { ReportScope } from "@indisoftpro/contracts";
import type { GstSummary } from "./index";

type DbExecutor = {
  execute: <T extends Record<string, unknown> = Record<string, unknown>>(
    query: ReturnType<typeof sql>,
  ) => Promise<T[]>;
};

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
      rchrg: "N";
      inv_typ: "R";
      itms: Array<{
        num: number;
        itm_det: {
          rt: string;
          txval: string;
          camt: string;
          samt: string;
          iamt: string;
          csamt: string;
        };
      }>;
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
  };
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

export async function generateGstr1PortalJson(
  tx: DbExecutor,
  scope: ReportScope,
  from: string,
  to: string,
  summary: GstSummary,
): Promise<Gstr1PortalJson> {
  const [co] = await tx.execute<{
    gstin: string | null;
    state_code: string | null;
  }>(sql`
    SELECT gstin, state_code FROM company WHERE id = ${scope.companyId}::uuid LIMIT 1
  `);
  const companyGstin = co?.gstin ?? "UNREGISTERED";
  const sellerState = co?.state_code ?? (co?.gstin?.slice(0, 2) || "27");

  type DocLineRow = {
    voucher_number: string;
    document_date: string;
    party_gstin: string | null;
    party_state_code: string | null;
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
      d.document_date::text AS document_date,
      d.party_gstin,
      d.party_state_code,
      d.grand_total::text AS grand_total,
      l.rate::text AS rate,
      l.taxable_value::text AS taxable_value,
      l.cgst::text AS cgst,
      l.sgst::text AS sgst,
      l.igst::text AS igst,
      l.cess::text AS cess
    FROM gst_document d
    JOIN voucher v ON v.id = d.voucher_id
    JOIN gst_document_line l ON l.document_id = d.id
    WHERE d.company_id = ${scope.companyId}::uuid
      AND d.document_type = 'sales'
      AND d.document_date >= ${from}::date
      AND d.document_date <= ${to}::date
      AND v.status = 'posted'
      AND v.is_cancelled = false
    ORDER BY d.document_date ASC, v.voucher_number ASC
  `);

  const b2bByGstin = new Map<
    string,
    Map<
      string,
      {
        inum: string;
        idt: string;
        val: Decimal;
        pos: string;
        itms: Array<{
          num: number;
          itm_det: {
            rt: string;
            txval: string;
            camt: string;
            samt: string;
            iamt: string;
            csamt: string;
          };
        }>;
      }
    >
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
    totalTaxable = totalTaxable.plus(dec(r.taxable_value));
    const pos =
      r.party_state_code ||
      (r.party_gstin ? r.party_gstin.slice(0, 2) : sellerState);
    if (r.party_gstin) {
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
          itms: [],
        };
        partyMap.set(r.voucher_number, inv);
      }
      inv.itms.push({
        num:
          (inv.itms.length + 1) * 100 + Number(new Decimal(r.rate).toFixed(0)),
        itm_det: {
          rt: dec(r.rate).toFixed(2),
          txval: dec(r.taxable_value).toFixed(2),
          camt: dec(r.cgst).toFixed(2),
          samt: dec(r.sgst).toFixed(2),
          iamt: dec(r.igst).toFixed(2),
          csamt: dec(r.cess).toFixed(2),
        },
      });
    } else {
      const sply_ty: "INTRA" | "INTER" =
        pos === sellerState ? "INTRA" : "INTER";
      const key = `${sply_ty}|${pos}|${dec(r.rate).toFixed(2)}`;
      const bucket = b2csAgg.get(key) ?? {
        sply_ty,
        rt: dec(r.rate).toFixed(2),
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

  return {
    gstin: companyGstin,
    fp: filingPeriodOf(from),
    gt: totalTaxable.toFixed(2),
    cur_gt: totalTaxable.toFixed(2),
    b2b: Array.from(b2bByGstin.entries()).map(([ctin, invMap]) => ({
      ctin,
      inv: Array.from(invMap.values()).map((inv) => ({
        inum: inv.inum,
        idt: inv.idt,
        val: inv.val.toFixed(2),
        pos: inv.pos,
        rchrg: "N",
        inv_typ: "R",
        itms: inv.itms,
      })),
    })),
    b2cs: Array.from(b2csAgg.values()).map((b) => ({
      sply_ty: b.sply_ty,
      rt: b.rt,
      typ: "OE",
      pos: b.pos,
      txval: b.txval.toFixed(2),
      camt: b.camt.toFixed(2),
      samt: b.samt.toFixed(2),
      iamt: b.iamt.toFixed(2),
      csamt: b.csamt.toFixed(2),
    })),
    hsn: {
      data: summary.hsn.map((h, i) => {
        const val = dec(h.taxable)
          .plus(h.cgst)
          .plus(h.sgst)
          .plus(h.igst)
          .plus(h.cess);
        return {
          num: i + 1,
          hsn_sc: h.hsnSac === "—" ? "NA" : h.hsnSac,
          uqc: "OTH",
          qty: "0.00",
          val: val.toFixed(2),
          txval: dec(h.taxable).toFixed(2),
          camt: dec(h.cgst).toFixed(2),
          samt: dec(h.sgst).toFixed(2),
          iamt: dec(h.igst).toFixed(2),
          csamt: dec(h.cess).toFixed(2),
        };
      }),
    },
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

  const outTaxable = sumBucket(summary.outward, false);
  const outCredit = sumBucket(summary.creditNotes, false);
  const netOutTx = outTaxable.txval.minus(outCredit.txval);
  const netOutIgst = outTaxable.iamt.minus(outCredit.iamt);
  const netOutCgst = outTaxable.camt.minus(outCredit.camt);
  const netOutSgst = outTaxable.samt.minus(outCredit.samt);
  const netOutCess = outTaxable.csamt.minus(outCredit.csamt);

  const outNilExmp = sumBucket(summary.outward, true);

  const inTaxable = sumBucket(summary.inward, false);
  const inDebit = sumBucket(summary.debitNotes, false);
  const itcIgst = inTaxable.iamt.minus(inDebit.iamt);
  const itcCgst = inTaxable.camt.minus(inDebit.camt);
  const itcSgst = inTaxable.samt.minus(inDebit.samt);
  const itcCess = inTaxable.csamt.minus(inDebit.csamt);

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
    JOIN voucher v ON v.id = d.voucher_id
    WHERE d.company_id = ${scope.companyId}::uuid
      AND d.document_type = 'purchase'
      AND d.document_date >= ${from}::date
      AND d.document_date <= ${to}::date
      AND v.status = 'posted'
      AND v.is_cancelled = false
      AND v.is_reverse_charge = true
  `);
  const rcm = rcmRows[0];
  const rcmTx = dec(rcm?.txval).toFixed(2);
  const rcmIgst = dec(rcm?.iamt).toFixed(2);
  const rcmCgst = dec(rcm?.camt).toFixed(2);
  const rcmSgst = dec(rcm?.samt).toFixed(2);
  const rcmCess = dec(rcm?.csamt).toFixed(2);

  return {
    gstin: co?.gstin ?? "UNREGISTERED",
    ret_period: filingPeriodOf(from),
    sup_details: {
      osup_det: {
        txval: netOutTx.toFixed(2),
        iamt: netOutIgst.toFixed(2),
        camt: netOutCgst.toFixed(2),
        samt: netOutSgst.toFixed(2),
        csamt: netOutCess.toFixed(2),
      },
      osup_zero: { txval: "0.00", iamt: "0.00", csamt: "0.00" },
      osup_nil_exmp: { txval: outNilExmp.txval.toFixed(2) },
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
          iamt: rcmIgst,
          camt: rcmCgst,
          samt: rcmSgst,
          csamt: rcmCess,
        },
        {
          ty: "OTH",
          iamt: Decimal.max(new Decimal(0), itcIgst.minus(rcmIgst)).toFixed(2),
          camt: Decimal.max(new Decimal(0), itcCgst.minus(rcmCgst)).toFixed(2),
          samt: Decimal.max(new Decimal(0), itcSgst.minus(rcmSgst)).toFixed(2),
          csamt: Decimal.max(new Decimal(0), itcCess.minus(rcmCess)).toFixed(2),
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
    },
  };
}
