import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import {
  D,
  ensureMoneyDecimalConfig,
  parseSafeDecimal,
  round2,
  roundTo,
} from "@coridawn/contracts/money";
import { createSql, getActiveClockNow, withTenantTx } from "@coridawn/db";

ensureMoneyDecimalConfig();
import type { ReportScope } from "@coridawn/contracts";
import { diffUtcDays, validateGstin } from "@coridawn/tax";
import {
  NIC_EINVOICE_SCHEMA_VERSION,
  NIC_ERROR_MAPPINGS,
  type NicEInvoicePayload,
  type SupplyType,
} from "./einvoice-schema";
import { toGstnUqc } from "./portal-json";
import {
  GstinApiClient,
  GstinApiError,
  shouldUseLiveGstinApi,
} from "./gstinapi-client";
import { decryptTenantSecret } from "./statutory-verification";

const client = createSql();

export type AatoBand = "below_5cr" | "5cr_to_10cr" | "10cr_and_above";
export const ALLOWLISTED_EINVOICE_DOC_TYPES = [
  "sales",
  "credit_note",
  "debit_note",
] as const;

export const EINVOICE_30_DAY_LIMIT_DAYS = 30;
export const EINVOICE_CANCEL_WINDOW_HOURS = 24;

/**
 * DEC-10: Blocks IRP reporting older than 30 days from document date when AATO >= Rs 10 crore.
 * Applies equally to Tax Invoices, Credit Notes, and Debit Notes.
 */
export function validateEInvoiceReportingWindow(input: {
  documentDate: string;
  reportDate: string;
  aatoBand: AatoBand | string | null | undefined;
}): { ok: boolean; ageDays: number; error: string | null } {
  const ageDays = Math.max(
    0,
    diffUtcDays(input.reportDate, input.documentDate),
  );
  if (
    input.aatoBand === "10cr_and_above" &&
    ageDays > EINVOICE_30_DAY_LIMIT_DAYS
  ) {
    return {
      ok: false,
      ageDays,
      error: `Documents older than ${EINVOICE_30_DAY_LIMIT_DAYS} days (${ageDays} days old) cannot be reported to IRP when AATO >= Rs 10 crore.`,
    };
  }
  return { ok: true, ageDays, error: null };
}

/**
 * DEC-10: IRN can only be cancelled within 24 hours of generation; after 24h a Credit Note must be issued.
 */
export function validateEInvoiceCancelWindow(input: {
  acknowledgedAtIso: string | null | undefined;
  cancelAtIso?: string | null;
}): { ok: boolean; elapsedHours: number; error: string | null } {
  if (!input.acknowledgedAtIso) {
    return { ok: true, elapsedHours: 0, error: null };
  }
  const ackMs = Date.parse(input.acknowledgedAtIso);
  const nowMs = input.cancelAtIso
    ? Date.parse(input.cancelAtIso)
    : getActiveClockNow().getTime();
  if (Number.isNaN(ackMs) || Number.isNaN(nowMs)) {
    return { ok: true, elapsedHours: 0, error: null };
  }
  const elapsedHours = new Decimal(nowMs - ackMs)
    .dividedBy(3600000)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    .toNumber();
  if (elapsedHours > EINVOICE_CANCEL_WINDOW_HOURS) {
    return {
      ok: false,
      elapsedHours,
      error: `IRN can only be cancelled within ${EINVOICE_CANCEL_WINDOW_HOURS} hours of acknowledgment (${elapsedHours}h elapsed). Issue a Credit Note instead.`,
    };
  }
  return { ok: true, elapsedHours, error: null };
}

export type EInvoiceStatus =
  "not_required" | "ready" | "generated" | "cancelled" | "failed";

export type EInvoiceRecord = {
  status: EInvoiceStatus;
  provider: "mock" | "nic";
  irn: string | null;
  ackNo: string | null;
  ackDate: string | null;
  qrPayload: string | null;
  error: string | null;
  cancelReason: string | null;
  payload: Record<string, unknown> | null;
};

export type EInvoiceRequest = {
  companyId: string;
  voucherId: string;
  invoiceNumber?: string;
  documentType: string;
  date: string;
  supplyType?: string | null;
  isReverseCharge?: boolean;
  aatoBand?: AatoBand | null;
  seller: {
    legalName: string;
    gstin: string | null;
    stateCode: string | null;
    address?: string | null;
    city?: string | null;
    pincode?: string | null;
  };
  buyer: {
    name: string | null;
    gstin: string | null;
    stateCode: string | null;
    address?: string | null;
    city?: string | null;
    pincode?: string | null;
  };
  totals: {
    taxable: string;
    cgst: string;
    sgst: string;
    igst: string;
    cess: string;
    total: string;
  };
  lines: Array<{
    description?: string | null;
    hsnSac: string | null;
    rate: string;
    taxable: string;
    quantity: string | null;
    unitSymbol?: string | null;
    cgst?: string;
    sgst?: string;
    igst?: string;
    cess?: string;
  }>;
};

export type EInvoiceResult = {
  irn: string;
  ackNo: string;
  ackDate: string;
  qrPayload: string;
};

export interface EInvoiceProvider {
  readonly id: "mock" | "nic";
  generate(request: EInvoiceRequest): Promise<EInvoiceResult>;
  cancel(irn: string, reason: string): Promise<void>;
}

/**
 * Deterministic sandbox provider: the same voucher always yields the same IRN,
 * so a retry cannot create a second invoice. It is not connected to the NIC;
 * the UI labels every result MOCK.
 */
export const mockEInvoiceProvider: EInvoiceProvider = {
  id: "mock",
  async generate(request) {
    const seed = `${request.companyId}:${request.voucherId}:${request.date}`;
    const digest = createHash("sha256")
      .update(seed)
      .digest("hex")
      .toUpperCase();
    const irn = digest + digest.split("").reverse().join("").slice(0, 32);
    const ackNo = String(
      BigInt(`0x${digest.slice(0, 12)}`) % BigInt(10 ** 12),
    ).padStart(12, "0");
    return {
      irn,
      ackNo,
      ackDate: request.date,
      qrPayload: JSON.stringify({
        Irn: irn,
        Aack: ackNo,
        SellerGstin: request.seller.gstin,
        BuyerGstin: request.buyer.gstin,
        TotInvVal: request.totals.total,
        sandbox: true,
      }),
    };
  },
  async cancel() {
    // Mock cancellation has no remote state; the local row is what changes.
  },
};

function toNicDate(isoDate: string): string {
  const parts = isoDate.slice(0, 10).split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function parsePinCode(
  pin: string | null | undefined,
  address?: string | null,
): number {
  const direct = (pin ?? "").replace(/\D/g, "");
  if (/^\d{6}$/.test(direct)) return parseInt(direct, 10);
  const fromAddr = (address ?? "").match(/\b(\d{6})\b/);
  if (fromAddr?.[1]) return parseInt(fromAddr[1], 10);
  return 400001;
}

export function buildNicEInvoicePayload(
  request: EInvoiceRequest,
): NicEInvoicePayload {
  const sellerGstin = (request.seller.gstin ?? "").trim().toUpperCase();
  const buyerGstin =
    (request.buyer.gstin ?? "URP").trim().toUpperCase() || "URP";
  const sellerStcd = request.seller.stateCode ?? sellerGstin.slice(0, 2);
  const buyerStcd =
    request.buyer.stateCode ??
    (buyerGstin.length >= 2 && /^\d{2}/.test(buyerGstin)
      ? buyerGstin.slice(0, 2)
      : sellerStcd);
  const isInterState = sellerStcd !== buyerStcd;

  const docTyp =
    request.documentType === "credit_note"
      ? "CRN"
      : request.documentType === "debit_note"
        ? "DBN"
        : "INV";

  const supTyp: SupplyType =
    request.supplyType === "export_wp"
      ? "EXPWP"
      : request.supplyType === "export_wop"
        ? "EXPWOP"
        : request.supplyType === "sez_wp"
          ? "SEZWP"
          : request.supplyType === "sez_wop"
            ? "SEZWOP"
            : request.supplyType === "deemed_export"
              ? "DEXP"
              : "B2B";

  if (request.lines.length === 0) {
    throw new Error(
      "Cannot build NIC e-Invoice payload without invoice line items and valid 4–8 digit HSN/SAC codes.",
    );
  }

  const itemList = request.lines.map((line, idx) => {
    const parsedQty = parseSafeDecimal(line.quantity ?? "1", "1");
    const qty = parsedQty.gt(0) ? Decimal.max(parsedQty, D("0.001")) : D("1");
    const taxable = parseSafeDecimal(line.taxable, "0");
    const rate = parseSafeDecimal(line.rate, "0");
    const taxTotal = taxable.times(rate).dividedBy(100);
    const igstAmt =
      line.igst !== undefined
        ? parseSafeDecimal(line.igst, "0")
        : isInterState
          ? taxTotal
          : D(0);
    const halfIntraTax = taxable.times(rate.dividedBy(2)).dividedBy(100);
    const cgstAmt =
      line.cgst !== undefined
        ? parseSafeDecimal(line.cgst, "0")
        : isInterState
          ? D(0)
          : halfIntraTax;
    const sgstAmt =
      line.sgst !== undefined
        ? parseSafeDecimal(line.sgst, "0")
        : isInterState
          ? D(0)
          : halfIntraTax;
    const cesAmt = parseSafeDecimal(line.cess ?? 0, "0");
    const totItemVal = taxable
      .plus(igstAmt)
      .plus(cgstAmt)
      .plus(sgstAmt)
      .plus(cesAmt);
    const unitPrice = taxable.dividedBy(qty);
    const hsn = (line.hsnSac ?? "").replace(/\D/g, "");
    if (!/^\d{4,8}$/.test(hsn)) {
      throw new Error(
        `Line ${idx + 1} (${line.description ?? "Item"}) is missing a valid 4–8 digit HSN/SAC code required for e-Invoicing.`,
      );
    }

    return {
      SlNo: String(idx + 1),
      PrdDesc: (line.description ?? "Taxable Supply").slice(0, 300),
      IsServc: hsn.startsWith("99") ? ("Y" as const) : ("N" as const),
      HsnCd: hsn,
      Qty: roundTo(qty, 3).toNumber(),
      Unit: toGstnUqc(line.unitSymbol),
      UnitPrice: round2(unitPrice).toNumber(),
      TotAmt: round2(taxable).toNumber(),
      Discount: 0,
      AssAmt: round2(taxable).toNumber(),
      GstRt: round2(rate).toNumber(),
      IgstAmt: round2(igstAmt).toNumber(),
      CgstAmt: round2(cgstAmt).toNumber(),
      SgstAmt: round2(sgstAmt).toNumber(),
      CesAmt: round2(cesAmt).toNumber(),
      TotItemVal: round2(totItemVal).toNumber(),
    };
  });

  const assVal = parseSafeDecimal(request.totals.taxable, "0");
  const cgstVal = parseSafeDecimal(request.totals.cgst, "0");
  const sgstVal = parseSafeDecimal(request.totals.sgst, "0");
  const igstVal = parseSafeDecimal(request.totals.igst, "0");
  const cesVal = parseSafeDecimal(request.totals.cess, "0");
  const totInvVal = parseSafeDecimal(request.totals.total, "0");
  const rndOff = totInvVal.minus(
    assVal.plus(cgstVal).plus(sgstVal).plus(igstVal).plus(cesVal),
  );

  return {
    Version: NIC_EINVOICE_SCHEMA_VERSION,
    TranDtls: {
      TaxSch: "GST",
      SupTyp: supTyp,
      RegRev: request.isReverseCharge ? "Y" : "N",
      EcmGstin: null,
      IgstOnIntra: "N",
    },
    DocDtls: {
      Typ: docTyp,
      No: (request.invoiceNumber ?? request.voucherId.slice(0, 12)).slice(
        0,
        16,
      ),
      Dt: toNicDate(request.date),
    },
    SellerDtls: {
      Gstin: sellerGstin,
      LglNm: request.seller.legalName.slice(0, 100),
      Addr1: (
        request.seller.address || "Registered Principal Place of Business"
      ).slice(0, 100),
      Loc: (request.seller.city || "India").slice(0, 50),
      Pin: parsePinCode(request.seller.pincode, request.seller.address),
      Stcd: sellerStcd,
    },
    BuyerDtls: {
      Gstin: buyerGstin,
      LglNm: (request.buyer.name || "Registered Buyer").slice(0, 100),
      Pos: buyerStcd,
      Addr1: (request.buyer.address || "Buyer Registered Address").slice(
        0,
        100,
      ),
      Loc: (request.buyer.city || "India").slice(0, 50),
      Pin: parsePinCode(request.buyer.pincode, request.buyer.address),
      Stcd: buyerStcd,
    },
    ItemList: itemList,
    ValDtls: {
      AssVal: round2(assVal).toNumber(),
      CgstVal: round2(cgstVal).toNumber(),
      SgstVal: round2(sgstVal).toNumber(),
      IgstVal: round2(igstVal).toNumber(),
      CesVal: round2(cesVal).toNumber(),
      StCesVal: 0,
      Discount: 0,
      OthChrg: 0,
      RndOffAmt: round2(rndOff).toNumber(),
      TotInvVal: round2(totInvVal).toNumber(),
    },
  };
}

export interface GstinApiTaxpayerCredentials {
  username?: string;
  password?: string;
  gstin: string;
}

/**
 * Live NIC IRP bridge via gstinapi.in REST APIs (`POST /v1/einvoice`, `POST /v1/einvoice/cancel`).
 */
export function gstinApiEInvoiceProvider(
  creds: GstinApiTaxpayerCredentials,
  options?: { fetchFn?: typeof fetch },
): EInvoiceProvider {
  const gstinApi = new GstinApiClient({ fetchFn: options?.fetchFn });
  return {
    id: "nic",
    async generate(request) {
      const payload = buildNicEInvoicePayload(request);
      try {
        const res = await gstinApi.generateIrn({
          ...(payload as unknown as Record<string, unknown>),
          gstin: creds.gstin,
        });
        return {
          irn: res.irn,
          ackNo: res.ackNo,
          ackDate: (res.ackDate || request.date).slice(0, 10),
          qrPayload:
            res.signedQrCode ||
            JSON.stringify({ Irn: res.irn, AckNo: res.ackNo }),
        };
      } catch (err) {
        if (err instanceof GstinApiError && NIC_ERROR_MAPPINGS[err.code]) {
          throw new Error(`${NIC_ERROR_MAPPINGS[err.code]} (${err.message})`, {
            cause: err,
          });
        }
        throw err;
      }
    },
    async cancel(irn, reason) {
      await gstinApi.cancelIrn({
        irn,
        cancelReason: "1",
        cancelRemark: reason.trim() || "Cancelled by taxpayer",
      });
    },
  };
}

/** Backwards-compatible alias while callers migrate to gstinApiEInvoiceProvider. */
export const sandboxEInvoiceProvider = gstinApiEInvoiceProvider;

export async function resolveEInvoiceProviderForCompany(
  scope: ReportScope,
  options?: { fetchFn?: typeof fetch },
): Promise<EInvoiceProvider> {
  const rows = await withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx) => {
      return (await tx.execute<{
        sandbox_mode: string | null;
        irp_username: string | null;
        irp_password_enc: string | null;
        irp_gstin: string | null;
        company_gstin: string | null;
      }>(sql`
      SELECT gs.sandbox_mode, gs.irp_username, gs.irp_password_enc, gs.irp_gstin,
             c.gstin AS company_gstin
      FROM company c
      LEFT JOIN gst_settings gs ON gs.company_id = c.id
      WHERE c.id = ${scope.companyId}::uuid
      LIMIT 1
    `)) as Array<{
        sandbox_mode: string | null;
        irp_username: string | null;
        irp_password_enc: string | null;
        irp_gstin: string | null;
        company_gstin: string | null;
      }>;
    },
  );

  const cfg = rows[0];
  const mode = (cfg?.sandbox_mode ?? "auto").toLowerCase();
  if (mode === "mock") {
    return mockEInvoiceProvider;
  }

  const useGstinApi = shouldUseLiveGstinApi({
    hasCustomFetch: Boolean(options?.fetchFn),
  });
  if (!useGstinApi) {
    return mockEInvoiceProvider;
  }

  const username = cfg?.irp_username?.trim() ?? "";
  const password = decryptTenantSecret(cfg?.irp_password_enc);
  const gstin = (cfg?.irp_gstin || cfg?.company_gstin || "")
    .trim()
    .toUpperCase();

  if (!gstin) {
    return {
      id: "nic",
      async generate() {
        throw new Error(
          "Configure your Company GSTIN in GST Settings (/gst/settings) before generating live IRNs via gstinapi.in (or switch GSP Mode to Offline Mock).",
        );
      },
      async cancel() {
        throw new Error(
          "Configure your Company GSTIN in GST Settings (/gst/settings) to cancel a live IRN.",
        );
      },
    };
  }

  return gstinApiEInvoiceProvider({ username, password, gstin }, options);
}

/**
 * NIC sandbox skeleton. It is disabled until real credentials exist.
 */
export function nicSandboxProvider(env: {
  NIC_EINVOICE_CLIENT_ID?: string;
  NIC_EINVOICE_CLIENT_SECRET?: string;
}): EInvoiceProvider {
  const ready = Boolean(
    env.NIC_EINVOICE_CLIENT_ID && env.NIC_EINVOICE_CLIENT_SECRET,
  );
  return {
    id: "nic",
    async generate() {
      if (!ready) {
        throw new Error(
          "The e-invoice provider is not configured. Add GSTINAPI_API_KEY or NIC credentials.",
        );
      }
      throw new Error(
        "Use gstinApiEInvoiceProvider with GSTINAPI_API_KEY via GST Settings.",
      );
    },
    async cancel() {
      throw new Error("The e-invoice sandbox is not configured.");
    },
  };
}

export function internalValidation(
  request: EInvoiceRequest,
  sellerState: string | null,
  options?: { reportDate?: string },
): string[] {
  const problems: string[] = [];
  if (!request.seller.gstin) problems.push("The company GSTIN is missing.");
  else if (!validateGstin(request.seller.gstin).valid) {
    problems.push("The company GSTIN does not pass the checksum.");
  }
  if (
    !ALLOWLISTED_EINVOICE_DOC_TYPES.includes(
      request.documentType as (typeof ALLOWLISTED_EINVOICE_DOC_TYPES)[number],
    )
  ) {
    problems.push(
      "Only Tax Invoices, Credit Notes, and Debit Notes can carry an e-invoice IRN.",
    );
  }
  const ageCheck = validateEInvoiceReportingWindow({
    documentDate: request.date,
    reportDate:
      options?.reportDate ?? getActiveClockNow().toISOString().slice(0, 10),
    aatoBand: request.aatoBand,
  });
  if (!ageCheck.ok && ageCheck.error) {
    problems.push(ageCheck.error);
  }
  if (request.buyer.gstin && !validateGstin(request.buyer.gstin).valid) {
    problems.push("The buyer GSTIN does not pass the checksum.");
  }
  if (new Decimal(request.totals.total).lessThanOrEqualTo(0)) {
    problems.push("The invoice total must be more than zero.");
  }
  for (const line of request.lines) {
    if (line.hsnSac && !/^\d{4,8}$/.test(line.hsnSac)) {
      problems.push(`HSN/SAC "${line.hsnSac}" is not 4 to 8 digits.`);
    }
  }
  if (!sellerState) problems.push("The company state is missing.");
  return problems;
}

type Row = {
  status: EInvoiceStatus;
  provider: "mock" | "nic";
  irn: string | null;
  ack_no: string | null;
  ack_date: string | null;
  qr_payload: string | null;
  error: string | null;
  cancel_reason: string | null;
  payload: Record<string, unknown> | null;
};

type DocumentRow = {
  voucher_id: string;
  voucher_number: string | null;
  document_type: string;
  document_date: string;
  supply_type: string | null;
  is_reverse_charge: boolean | null;
  aato_band: AatoBand | null;
  party_name: string | null;
  party_gstin: string | null;
  party_state_code: string | null;
  buyer_address: string | null;
  taxable_value: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
  grand_total: string;
  legal_name: string;
  seller_gstin: string | null;
  seller_state: string | null;
  seller_address: string | null;
  seller_city: string | null;
  seller_pincode: string | null;
};

function toRecord(row: Row | undefined): EInvoiceRecord | null {
  if (!row) return null;
  return {
    status: row.status,
    provider: row.provider,
    irn: row.irn,
    ackNo: row.ack_no,
    ackDate: row.ack_date,
    qrPayload: row.qr_payload,
    error: row.error,
    cancelReason: row.cancel_reason,
    payload: row.payload,
  };
}

export function createEInvoiceService(
  provider: EInvoiceProvider = mockEInvoiceProvider,
) {
  async function loadRequest(
    scope: ReportScope,
    voucherId: string,
  ): Promise<{ request: EInvoiceRequest; sellerState: string | null } | null> {
    return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
      const rows = (await tx.execute<DocumentRow>(sql`
        SELECT d.voucher_id, v.voucher_number::text, d.document_type, d.document_date::text,
               d.supply_type, d.is_reverse_charge, COALESCE(gs.aato_band, 'below_5cr') AS aato_band,
               d.party_name, d.party_gstin, d.party_state_code, ba.address AS buyer_address,
               d.taxable_value::text, d.cgst::text, d.sgst::text, d.igst::text, d.cess::text,
               d.grand_total::text, c.legal_name, c.gstin AS seller_gstin,
               c.state_code AS seller_state, c.address AS seller_address,
               c.city AS seller_city, c.pincode AS seller_pincode
        FROM gst_document d
        JOIN company c ON c.id = d.company_id
        LEFT JOIN gst_settings gs ON gs.company_id = d.company_id
        LEFT JOIN voucher v ON v.id = d.voucher_id AND v.company_id = d.company_id
        LEFT JOIN LATERAL (
          SELECT a.address
          FROM voucher_line vl
          JOIN account a ON a.id = vl.account_id AND a.company_id = vl.company_id
          WHERE vl.company_id = d.company_id
            AND vl.voucher_id = d.voucher_id
            AND vl.is_party = true
          LIMIT 1
        ) ba ON true
        WHERE d.company_id = ${scope.companyId}::uuid
          AND d.voucher_id = ${voucherId}::uuid
          AND d.status = 'active'
        LIMIT 1`)) as DocumentRow[];
      const doc = rows[0];
      if (!doc) return null;
      const lines = (await tx.execute<{
        hsn_sac: string | null;
        rate: string;
        taxable_value: string;
        cgst: string | null;
        sgst: string | null;
        igst: string | null;
        cess: string | null;
        quantity: string | null;
        unit_symbol: string | null;
      }>(sql`
        SELECT hsn_sac, rate::text, taxable_value::text,
               cgst::text, sgst::text, igst::text, cess::text, quantity::text,
               unit_symbol
        FROM gst_document_line
        WHERE company_id = ${scope.companyId}::uuid AND document_id = (
          SELECT id FROM gst_document
          WHERE company_id = ${scope.companyId}::uuid
            AND voucher_id = ${voucherId}::uuid
            AND status = 'active'
        )
        ORDER BY position`)) as Array<{
        hsn_sac: string | null;
        rate: string;
        taxable_value: string;
        cgst: string | null;
        sgst: string | null;
        igst: string | null;
        cess: string | null;
        quantity: string | null;
        unit_symbol: string | null;
      }>;
      return {
        sellerState: doc.seller_state,
        request: {
          companyId: scope.companyId,
          voucherId,
          invoiceNumber: doc.voucher_number ?? undefined,
          documentType: doc.document_type,
          date: doc.document_date,
          supplyType: doc.supply_type,
          isReverseCharge: Boolean(doc.is_reverse_charge),
          aatoBand: doc.aato_band ?? "below_5cr",
          seller: {
            legalName: doc.legal_name,
            gstin: doc.seller_gstin,
            stateCode: doc.seller_state,
            address: doc.seller_address,
            city: doc.seller_city,
            pincode: doc.seller_pincode,
          },
          buyer: {
            name: doc.party_name,
            gstin: doc.party_gstin,
            stateCode: doc.party_state_code,
            address: doc.buyer_address,
          },
          totals: {
            taxable: doc.taxable_value,
            cgst: doc.cgst,
            sgst: doc.sgst,
            igst: doc.igst,
            cess: doc.cess,
            total: doc.grand_total,
          },
          lines: lines.map((line) => ({
            hsnSac: line.hsn_sac,
            rate: line.rate,
            taxable: line.taxable_value,
            quantity: line.quantity,
            unitSymbol: line.unit_symbol,
            cgst: line.cgst ?? undefined,
            sgst: line.sgst ?? undefined,
            igst: line.igst ?? undefined,
            cess: line.cess ?? undefined,
          })),
        },
      };
    });
  }

  return {
    async get(
      scope: ReportScope,
      voucherId: string,
    ): Promise<EInvoiceRecord | null> {
      return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        const rows = (await tx.execute<Row>(sql`
          SELECT status, provider, irn, ack_no, ack_date::text, qr_payload,
                 error, cancel_reason, payload
          FROM e_invoice
          WHERE company_id = ${scope.companyId}::uuid
            AND voucher_id = ${voucherId}::uuid
          LIMIT 1`)) as Row[];
        return toRecord(rows[0]);
      });
    },

    async generate(
      scope: ReportScope,
      voucherId: string,
    ): Promise<EInvoiceRecord> {
      const loaded = await loadRequest(scope, voucherId);
      if (!loaded) {
        throw new Error("That invoice has no GST document yet.");
      }
      const problems = internalValidation(loaded.request, loaded.sellerState);
      if (problems.length > 0) throw new Error(problems.join(" "));

      let result: EInvoiceResult;
      try {
        result = await provider.generate(loaded.request);
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "The provider did not respond.";
        await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
          tx.execute(sql`
            INSERT INTO e_invoice (company_id, voucher_id, status, provider, error, payload)
            VALUES (${scope.companyId}::uuid, ${voucherId}::uuid, 'failed', ${provider.id},
                    ${message}, ${JSON.stringify(loaded.request)}::jsonb)
            ON CONFLICT ("company_id", "voucher_id") DO UPDATE SET
              status = 'failed', error = EXCLUDED.error, updated_at = NOW()`),
        );
        throw new Error(message, { cause: error });
      }

      const record: EInvoiceRecord = {
        status: "generated",
        provider: provider.id,
        irn: result.irn,
        ackNo: result.ackNo,
        ackDate: result.ackDate,
        qrPayload: result.qrPayload,
        error: null,
        cancelReason: null,
        payload: loaded.request as unknown as Record<string, unknown>,
      };
      await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          INSERT INTO e_invoice (company_id, voucher_id, status, provider, irn, ack_no,
                                 ack_date, acknowledged_at, qr_payload, payload)
          VALUES (${scope.companyId}::uuid, ${voucherId}::uuid, 'generated', ${provider.id},
                  ${result.irn}, ${result.ackNo}, ${result.ackDate}::date, NOW(),
                  ${result.qrPayload}, ${JSON.stringify(record.payload)}::jsonb)
          ON CONFLICT ("company_id", "voucher_id") DO UPDATE SET
            status = 'generated', provider = EXCLUDED.provider, irn = EXCLUDED.irn,
            ack_no = EXCLUDED.ack_no, ack_date = EXCLUDED.ack_date,
            acknowledged_at = COALESCE(e_invoice.acknowledged_at, NOW()),
            qr_payload = EXCLUDED.qr_payload, payload = EXCLUDED.payload,
            error = NULL, cancel_reason = NULL, updated_at = NOW()`),
      );
      return record;
    },

    async cancel(
      scope: ReportScope,
      voucherId: string,
      reason: string,
    ): Promise<void> {
      if (!reason.trim()) throw new Error("Give a reason for cancelling.");
      const rows = await withTenantTx(
        client,
        scope.companyId,
        scope.userId,
        async (tx) =>
          (await tx.execute<{
            irn: string | null;
            status: string;
            acknowledged_at: string | null;
          }>(sql`
          SELECT irn, status,
                 COALESCE(acknowledged_at, updated_at)::text AS acknowledged_at
          FROM e_invoice
          WHERE company_id = ${scope.companyId}::uuid
            AND voucher_id = ${voucherId}::uuid
          LIMIT 1`)) as {
            irn: string | null;
            status: string;
            acknowledged_at: string | null;
          }[],
      );
      const current = rows[0];
      if (!current || current.status !== "generated" || !current.irn) {
        throw new Error("Only a generated e-invoice can be cancelled.");
      }
      const winCheck = validateEInvoiceCancelWindow({
        acknowledgedAtIso: current.acknowledged_at,
      });
      if (!winCheck.ok && winCheck.error) {
        throw new Error(winCheck.error);
      }
      await provider.cancel(current.irn, reason);
      await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          UPDATE e_invoice SET status = 'cancelled', cancel_reason = ${reason.slice(0, 200)},
                               updated_at = NOW()
          WHERE company_id = ${scope.companyId}::uuid
            AND voucher_id = ${voucherId}::uuid`),
      );
    },

    async list(scope: ReportScope): Promise<
      Array<{
        voucherId: string;
        status: EInvoiceStatus;
        irn: string | null;
        updatedAt: string;
      }>
    > {
      return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        const rows = (await tx.execute<{
          voucher_id: string;
          status: EInvoiceStatus;
          irn: string | null;
          updated_at: string;
        }>(sql`
          SELECT voucher_id, status, irn, updated_at::text
          FROM e_invoice
          WHERE company_id = ${scope.companyId}::uuid
          ORDER BY updated_at DESC
          LIMIT 100`)) as Array<{
          voucher_id: string;
          status: EInvoiceStatus;
          irn: string | null;
          updated_at: string;
        }>;
        return rows.map((row) => ({
          voucherId: row.voucher_id,
          status: row.status,
          irn: row.irn,
          updatedAt: row.updated_at,
        }));
      });
    },
  };
}
