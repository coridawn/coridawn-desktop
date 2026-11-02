import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";
import { validateGstin } from "@indisoftpro/tax";

const client = createSql();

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
  documentType: string;
  date: string;
  seller: { legalName: string; gstin: string | null; stateCode: string | null };
  buyer: {
    name: string | null;
    gstin: string | null;
    stateCode: string | null;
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
    hsnSac: string | null;
    rate: string;
    taxable: string;
    quantity: string | null;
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

/**
 * NIC sandbox skeleton. It is disabled until real credentials exist; the
 * official payload schema has not been obtained, so it does not invent one.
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
          "The e-invoice sandbox is not configured. Add its credentials or use the mock provider.",
        );
      }
      throw new Error(
        "The official NIC e-invoice schema is UNRESOLVED in docs/ca-signoff.md, so no payload is sent.",
      );
    },
    async cancel() {
      throw new Error("The e-invoice sandbox is not configured.");
    },
  };
}

function internalValidation(
  request: EInvoiceRequest,
  sellerState: string | null,
): string[] {
  const problems: string[] = [];
  if (!request.seller.gstin) problems.push("The company GSTIN is missing.");
  else if (!validateGstin(request.seller.gstin).valid) {
    problems.push("The company GSTIN does not pass the checksum.");
  }
  if (request.documentType !== "sales") {
    problems.push("Only sales invoices can carry an e-invoice.");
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
  document_type: string;
  document_date: string;
  party_name: string | null;
  party_gstin: string | null;
  party_state_code: string | null;
  taxable_value: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
  grand_total: string;
  legal_name: string;
  seller_gstin: string | null;
  seller_state: string | null;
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
        SELECT d.voucher_id, d.document_type, d.document_date::text, d.party_name,
               d.party_gstin, d.party_state_code, d.taxable_value::text, d.cgst::text,
               d.sgst::text, d.igst::text, d.cess::text, d.grand_total::text,
               c.legal_name, c.gstin AS seller_gstin, c.state_code AS seller_state
        FROM gst_document d
        JOIN company c ON c.id = d.company_id
        WHERE d.company_id = ${scope.companyId}::uuid
          AND d.voucher_id = ${voucherId}::uuid
        LIMIT 1`)) as DocumentRow[];
      const doc = rows[0];
      if (!doc) return null;
      const lines = (await tx.execute<{
        hsn_sac: string | null;
        rate: string;
        taxable_value: string;
        quantity: string | null;
      }>(sql`
        SELECT hsn_sac, rate::text, taxable_value::text, quantity::text
        FROM gst_document_line
        WHERE company_id = ${scope.companyId}::uuid AND document_id = (
          SELECT id FROM gst_document
          WHERE company_id = ${scope.companyId}::uuid AND voucher_id = ${voucherId}::uuid
        )
        ORDER BY position`)) as Array<{
        hsn_sac: string | null;
        rate: string;
        taxable_value: string;
        quantity: string | null;
      }>;
      return {
        sellerState: doc.seller_state,
        request: {
          companyId: scope.companyId,
          voucherId,
          documentType: doc.document_type,
          date: doc.document_date,
          seller: {
            legalName: doc.legal_name,
            gstin: doc.seller_gstin,
            stateCode: doc.seller_state,
          },
          buyer: {
            name: doc.party_name,
            gstin: doc.party_gstin,
            stateCode: doc.party_state_code,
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
                                 ack_date, qr_payload, payload)
          VALUES (${scope.companyId}::uuid, ${voucherId}::uuid, 'generated', ${provider.id},
                  ${result.irn}, ${result.ackNo}, ${result.ackDate}::date,
                  ${result.qrPayload}, ${JSON.stringify(record.payload)}::jsonb)
          ON CONFLICT ("company_id", "voucher_id") DO UPDATE SET
            status = 'generated', provider = EXCLUDED.provider, irn = EXCLUDED.irn,
            ack_no = EXCLUDED.ack_no, ack_date = EXCLUDED.ack_date,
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
          (await tx.execute<{ irn: string | null; status: string }>(sql`
          SELECT irn, status FROM e_invoice
          WHERE company_id = ${scope.companyId}::uuid
            AND voucher_id = ${voucherId}::uuid
          LIMIT 1`)) as { irn: string | null; status: string }[],
      );
      const current = rows[0];
      if (!current || current.status !== "generated" || !current.irn) {
        throw new Error("Only a generated e-invoice can be cancelled.");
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
