import crypto from "node:crypto";
import type { NicEInvoicePayload } from "./einvoice-schema";
import {
  validateNicEInvoicePayload,
  NIC_ERROR_MAPPINGS,
} from "./einvoice-schema";

export interface IrnGenerationResult {
  irn: string;
  ackNo: string;
  ackDate: string;
  signedQrCode: string;
  signedInvoice: string;
  status: "ACT" | "CNL";
}

export interface EwayBillGenerationResult {
  ewayBillNo: string;
  ewayBillDate: string;
  validUntil: string;
}

export interface GspProvider {
  generateIrn(payload: NicEInvoicePayload): Promise<IrnGenerationResult>;
  cancelIrn(
    irn: string,
    generatedAt: Date,
    reason: string,
  ): Promise<{ ok: boolean; message: string }>;
  generateEwayBill(
    irn: string,
    transport: {
      transporterId?: string;
      transporterName?: string;
      vehicleNumber?: string;
      distanceKm: number;
    },
  ): Promise<EwayBillGenerationResult>;
}

export class SandboxGspAdapter implements GspProvider {
  private clientId: string;
  private clientSecret: string;

  constructor(credentials?: { clientId?: string; clientSecret?: string }) {
    this.clientId = credentials?.clientId || "sandbox_gsp_client_default";
    this.clientSecret =
      credentials?.clientSecret || "sandbox_gsp_secret_default";
  }

  async generateIrn(payload: NicEInvoicePayload): Promise<IrnGenerationResult> {
    // 1. Local statutory validation check before calling IRP
    const validation = validateNicEInvoicePayload(payload);
    if (!validation.valid) {
      throw new Error(
        `NIC Schema Validation Failed: ${validation.errors.join("; ")}`,
      );
    }

    // 2. Deterministic IRN computation (SHA-256 of SellerGSTIN + FY + DocType + DocNo)
    const seed = `${payload.SellerDtls.Gstin}:${payload.DocDtls.Typ}:${payload.DocDtls.No}:${payload.DocDtls.Dt}`;
    const irn = crypto.createHash("sha256").update(seed).digest("hex");

    const ackNo = String(
      BigInt(`0x${irn.slice(0, 12)}`) % BigInt(10 ** 15),
    ).padStart(15, "0");
    const ackDate = new Date().toISOString();

    // Mock signed JWT QR payload compliant with NIC QR spec
    const signedQrCode = JSON.stringify({
      data: {
        Irn: irn,
        AckNo: parseInt(ackNo, 10),
        AckDt: ackDate,
        SellerGstin: payload.SellerDtls.Gstin,
        BuyerGstin: payload.BuyerDtls.Gstin,
        DocNo: payload.DocDtls.No,
        DocTyp: payload.DocDtls.Typ,
        DocDt: payload.DocDtls.Dt,
        TotInvVal: payload.ValDtls.TotInvVal,
        ItemCnt: payload.ItemList.length,
        MainHsnCd: payload.ItemList[0]?.HsnCd,
      },
      jwtSignature: crypto
        .createHmac("sha256", this.clientSecret)
        .update(irn)
        .digest("base64"),
    });

    return {
      irn,
      ackNo,
      ackDate,
      signedQrCode,
      signedInvoice: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${Buffer.from(JSON.stringify(payload)).toString("base64")}.mockSignature`,
      status: "ACT",
    };
  }

  async cancelIrn(
    irn: string,
    generatedAt: Date,
    reason: string,
  ): Promise<{ ok: boolean; message: string }> {
    const now = Date.now();
    const elapsedMs = now - generatedAt.getTime();
    const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

    // Strict GST Rule 48(4) enforcement
    if (elapsedMs > TWENTY_FOUR_HOURS_MS) {
      throw new Error(
        NIC_ERROR_MAPPINGS["2301"] ||
          "Under GST Rule 48(4), an IRN cannot be canceled on the IRP portal after 24 hours. Please issue a Credit Note to cancel this invoice in your books.",
      );
    }

    return {
      ok: true,
      message: `IRN ${irn.slice(0, 8)}... cancelled successfully on sandbox IRP (Reason: ${reason}).`,
    };
  }

  async generateEwayBill(
    irn: string,
    transport: {
      transporterId?: string;
      transporterName?: string;
      vehicleNumber?: string;
      distanceKm: number;
    },
  ): Promise<EwayBillGenerationResult> {
    const ewbSeed = `ewb:${irn}:${transport.distanceKm}:${transport.vehicleNumber || ""}`;
    const ewbDigest = crypto.createHash("sha256").update(ewbSeed).digest("hex");
    const ewbNo = String(
      BigInt(`0x${ewbDigest.slice(0, 10)}`) % BigInt(10 ** 12),
    ).padStart(12, "0");

    // E-way bill validity: 1 day per 200 km (minimum 1 day)
    const validityDays = Math.max(1, Math.ceil(transport.distanceKm / 200));
    const validUntilDate = new Date(
      Date.now() + validityDays * 24 * 60 * 60 * 1000,
    );

    return {
      ewayBillNo: ewbNo,
      ewayBillDate: new Date().toISOString().slice(0, 10),
      validUntil: validUntilDate.toISOString().slice(0, 10),
    };
  }
}

/**
 * Checks whether a voucher is locked against editing due to an active IRN.
 */
export function isVoucherLockedByEInvoice(record: {
  irn: string | null;
  status: string;
}): { locked: boolean; reason?: string } {
  if (record.irn && record.status !== "cancelled") {
    return {
      locked: true,
      reason:
        "This voucher has an active registered IRN on the GST Portal. Lines and totals cannot be modified. Cancel the IRN (within 24 hrs) or issue a Credit/Debit Note to adjust values.",
    };
  }
  return { locked: false };
}
