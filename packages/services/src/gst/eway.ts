import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import type { ReportScope } from "@coridawn/contracts";
import {
  SandboxClient,
  shouldUseLiveSandbox,
  type SandboxTaxpayerCredentials,
} from "./sandbox-client";
import { decryptTenantSecret } from "./statutory-verification";

const client = createSql();

export type EwayStatus =
  "not_required" | "ready" | "generated" | "cancelled" | "failed";

export type EwayRecord = {
  status: EwayStatus;
  provider: "mock" | "nic";
  ewbNo: string | null;
  validUntil: string | null;
  transporterName: string | null;
  vehicleNumber: string | null;
  error: string | null;
};

export type EwayRequest = {
  companyId: string;
  voucherId: string;
  date: string;
  invoiceNumber: string;
  sellerGstin: string | null;
  buyerGstin: string | null;
  total: string;
  transporterName: string | null;
  vehicleNumber: string | null;
  irn?: string | null;
  distanceKm?: number;
  transporterId?: string | null;
  transMode?: "1" | "2" | "3" | "4";
  transDocNo?: string | null;
  transDocDate?: string | null;
  vehicleType?: "R" | "O";
};

export interface EwayProvider {
  readonly id: "mock" | "nic";
  generate(
    request: EwayRequest,
  ): Promise<{ ewbNo: string; validUntil: string }>;
}

export const mockEwayProvider: EwayProvider = {
  id: "mock",
  async generate(request) {
    const digest = createHash("sha256")
      .update(`${request.companyId}:${request.voucherId}:eway`)
      .digest("hex");
    const ewbNo = String(
      BigInt(`0x${digest.slice(0, 12)}`) % BigInt(10 ** 12),
    ).padStart(12, "0");
    const valid = new Date(`${request.date}T00:00:00Z`);
    valid.setUTCDate(valid.getUTCDate() + 1);
    return { ewbNo, validUntil: valid.toISOString().slice(0, 10) };
  },
};

export function sandboxEwayProvider(
  creds: SandboxTaxpayerCredentials,
  options?: { fetchFn?: typeof fetch },
): EwayProvider {
  const sandbox = new SandboxClient({ fetchFn: options?.fetchFn });
  return {
    id: "nic",
    async generate(request) {
      if (!request.irn) {
        throw new Error(
          "Generate the invoice's IRN first to issue a live E-Way Bill via Sandbox IRP-by-IRN.",
        );
      }
      const res = await sandbox.generateEwayByIrn(creds, {
        irn: request.irn,
        distanceKm: request.distanceKm ?? 50,
        transMode: request.transMode ?? "1",
        transporterId: request.transporterId ?? undefined,
        transporterName: request.transporterName ?? undefined,
        transDocNo: request.transDocNo ?? undefined,
        transDocDate: request.transDocDate ?? undefined,
        vehicleNo: request.vehicleNumber ?? undefined,
        vehicleType: request.vehicleType ?? "R",
      });
      return {
        ewbNo: res.ewbNo,
        validUntil: (res.ewbValidTill || request.date).slice(0, 10),
      };
    },
  };
}

export async function resolveEwayProviderForCompany(
  scope: ReportScope,
  options?: { fetchFn?: typeof fetch },
): Promise<EwayProvider> {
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
        eway_username: string | null;
        eway_password_enc: string | null;
        company_gstin: string | null;
      }>(sql`
      SELECT gs.sandbox_mode, gs.irp_username, gs.irp_password_enc, gs.irp_gstin,
             gs.eway_username, gs.eway_password_enc, c.gstin AS company_gstin
      FROM company c
      LEFT JOIN gst_settings gs ON gs.company_id = c.id
      WHERE c.id = ${scope.companyId}::uuid
      LIMIT 1
    `)) as Array<{
        sandbox_mode: string | null;
        irp_username: string | null;
        irp_password_enc: string | null;
        irp_gstin: string | null;
        eway_username: string | null;
        eway_password_enc: string | null;
        company_gstin: string | null;
      }>;
    },
  );

  const cfg = rows[0];
  const mode = (cfg?.sandbox_mode ?? "auto").toLowerCase();
  if (mode === "mock") {
    return mockEwayProvider;
  }
  const useSandbox = shouldUseLiveSandbox({
    hasCustomFetch: Boolean(options?.fetchFn),
  });
  if (!useSandbox) {
    return mockEwayProvider;
  }

  const username = (cfg?.eway_username || cfg?.irp_username || "").trim();
  const password = decryptTenantSecret(
    cfg?.eway_password_enc || cfg?.irp_password_enc,
  );
  const gstin = (cfg?.irp_gstin || cfg?.company_gstin || "")
    .trim()
    .toUpperCase();

  if (!username || !password || !gstin) {
    return {
      id: "nic",
      async generate() {
        throw new Error(
          "Configure NIC IRP / E-Way credentials in GST Settings (/gst/settings) before generating live E-Way Bills via Sandbox.co.in.",
        );
      },
    };
  }
  return sandboxEwayProvider({ username, password, gstin }, options);
}

export function nicEwayProvider(env: {
  NIC_EWAY_CLIENT_ID?: string;
  NIC_EWAY_CLIENT_SECRET?: string;
}): EwayProvider {
  const ready = Boolean(env.NIC_EWAY_CLIENT_ID && env.NIC_EWAY_CLIENT_SECRET);
  return {
    id: "nic",
    async generate() {
      if (!ready) {
        throw new Error(
          "The e-way bill sandbox is not configured. Use the mock provider.",
        );
      }
      throw new Error(
        "Use sandboxEwayProvider with per-tenant NIC IRP credentials via GST Settings.",
      );
    },
  };
}

export function createEwayService(provider: EwayProvider = mockEwayProvider) {
  return {
    async get(
      scope: ReportScope,
      voucherId: string,
    ): Promise<EwayRecord | null> {
      return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        const rows = (await tx.execute<{
          status: EwayStatus;
          provider: "mock" | "nic";
          ewb_no: string | null;
          valid_until: string | null;
          transporter_name: string | null;
          vehicle_number: string | null;
          error: string | null;
        }>(sql`
          SELECT status, provider, ewb_no, valid_until::text, transporter_name,
                 vehicle_number, error
          FROM e_way_bill
          WHERE company_id = ${scope.companyId}::uuid
            AND voucher_id = ${voucherId}::uuid
          LIMIT 1`)) as Array<{
          status: EwayStatus;
          provider: "mock" | "nic";
          ewb_no: string | null;
          valid_until: string | null;
          transporter_name: string | null;
          vehicle_number: string | null;
          error: string | null;
        }>;
        const row = rows[0];
        if (!row) return null;
        return {
          status: row.status,
          provider: row.provider,
          ewbNo: row.ewb_no,
          validUntil: row.valid_until,
          transporterName: row.transporter_name,
          vehicleNumber: row.vehicle_number,
          error: row.error,
        };
      });
    },

    async generate(
      scope: ReportScope,
      voucherId: string,
      details: {
        transporterName: string;
        vehicleNumber: string;
        distanceKm?: number;
        transporterId?: string;
      },
    ): Promise<EwayRecord> {
      if (!details.transporterName.trim() || !details.vehicleNumber.trim()) {
        throw new Error("Enter the transporter and vehicle number.");
      }
      const rows = await withTenantTx(
        client,
        scope.companyId,
        scope.userId,
        async (tx) =>
          (await tx.execute<{
            document_date: string;
            grand_total: string;
            party_gstin: string | null;
            seller_gstin: string | null;
            voucher_number: string;
            irn: string | null;
          }>(sql`
          SELECT d.document_date::text, d.grand_total::text, d.party_gstin,
                 c.gstin AS seller_gstin, v.voucher_number::text, ei.irn
          FROM gst_document d
          JOIN company c ON c.id = d.company_id
          JOIN voucher v ON v.id = d.voucher_id
          LEFT JOIN e_invoice ei
            ON ei.company_id = d.company_id AND ei.voucher_id = d.voucher_id
          WHERE d.company_id = ${scope.companyId}::uuid
            AND d.voucher_id = ${voucherId}::uuid
            AND d.status = 'active'
          LIMIT 1`)) as Array<{
            document_date: string;
            grand_total: string;
            party_gstin: string | null;
            seller_gstin: string | null;
            voucher_number: string;
            irn: string | null;
          }>,
      );
      const doc = rows[0];
      if (!doc) throw new Error("That invoice has no GST document yet.");

      let generated: { ewbNo: string; validUntil: string };
      try {
        generated = await provider.generate({
          companyId: scope.companyId,
          voucherId,
          date: doc.document_date,
          invoiceNumber: doc.voucher_number,
          sellerGstin: doc.seller_gstin,
          buyerGstin: doc.party_gstin,
          total: doc.grand_total,
          transporterName: details.transporterName.trim(),
          vehicleNumber: details.vehicleNumber.trim().toUpperCase(),
          irn: doc.irn,
          distanceKm: details.distanceKm,
          transporterId: details.transporterId ?? null,
        });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "The provider did not respond.";
        await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
          tx.execute(sql`
            INSERT INTO e_way_bill (company_id, voucher_id, status, provider, error)
            VALUES (${scope.companyId}::uuid, ${voucherId}::uuid, 'failed', ${provider.id}, ${message})
            ON CONFLICT ("company_id", "voucher_id") DO UPDATE SET
              status = 'failed', error = EXCLUDED.error, updated_at = NOW()`),
        );
        throw new Error(message, { cause: error });
      }

      await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          INSERT INTO e_way_bill (company_id, voucher_id, status, provider, ewb_no,
                                  valid_until, transporter_name, vehicle_number, payload)
          VALUES (${scope.companyId}::uuid, ${voucherId}::uuid, 'generated', ${provider.id},
                  ${generated.ewbNo}, ${generated.validUntil}::date,
                  ${details.transporterName.trim()}, ${details.vehicleNumber.trim().toUpperCase()},
                  ${JSON.stringify({ invoiceNumber: doc.voucher_number, total: doc.grand_total })}::jsonb)
          ON CONFLICT ("company_id", "voucher_id") DO UPDATE SET
            status = 'generated', provider = EXCLUDED.provider, ewb_no = EXCLUDED.ewb_no,
            valid_until = EXCLUDED.valid_until,
            transporter_name = EXCLUDED.transporter_name,
            vehicle_number = EXCLUDED.vehicle_number, error = NULL, updated_at = NOW()`),
      );
      return {
        status: "generated",
        provider: provider.id,
        ewbNo: generated.ewbNo,
        validUntil: generated.validUntil,
        transporterName: details.transporterName.trim(),
        vehicleNumber: details.vehicleNumber.trim().toUpperCase(),
        error: null,
      };
    },

    async cancel(scope: ReportScope, voucherId: string): Promise<void> {
      await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          UPDATE e_way_bill SET status = 'cancelled', updated_at = NOW()
          WHERE company_id = ${scope.companyId}::uuid
            AND voucher_id = ${voucherId}::uuid AND status = 'generated'`),
      );
    },
  };
}
