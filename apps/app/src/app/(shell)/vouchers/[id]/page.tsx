import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { FileTextIcon } from "@coridawn/ui/components/ui/icons";
import {
  getVoucherByIdAction,
  getAccountsForVoucherAction,
  getInventoryMastersAction,
  type VoucherDetail,
} from "../actions";
import {
  getFlowAccountsAction,
  getCompanyInvoiceProfileAction,
  getTimelineAction,
} from "../flow-actions";
import { getTaxRatesAction } from "../../gst/actions";
import { and, eq, sql } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import { resolveTenant } from "@/lib/tenant-context";
import { getEInvoicePanelAction } from "../../gst/actions";
import { VoucherDetailClient } from "./voucher-detail-client";
import VoucherDetailLoading from "./voucher-detail-loading";

const dbSql = createSql();

export const metadata: Metadata = {
  title: "Voucher Details — Coridawn",
};

interface VoucherPageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ mode?: string; returnTo?: string }>;
}

function safeReturnTo(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return undefined;
  return trimmed;
}

async function VoucherDetailContent({
  id,
  data,
  initialMode,
  returnTo,
}: {
  id: string;
  data: VoucherDetail;
  initialMode?: "amend" | "edit";
  returnTo?: string;
}) {
  const [
    accRes,
    invRes,
    timelineRes,
    tenantRes,
    flowAccountsRes,
    taxRatesRes,
    companyProfileRes,
  ] = await Promise.all([
    getAccountsForVoucherAction(),
    getInventoryMastersAction({ includeInactive: true }),
    getTimelineAction(id),
    resolveTenant(),
    getFlowAccountsAction(),
    getTaxRatesAction(),
    getCompanyInvoiceProfileAction(),
  ]);
  const {
    voucher,
    lines,
    stockLines,
    billAllocations,
    costCentreAllocations,
    profitCentreNamesById,
  } = data;
  const accounts = accRes.ok ? accRes.data : [];
  const stockItems = invRes.ok ? invRes.data.stockItems : [];
  const godowns = invRes.ok ? invRes.data.godowns : [];
  const units = invRes.ok ? (invRes.data.units ?? []) : [];
  const stockGroups = invRes.ok ? (invRes.data.stockGroups ?? []) : [];
  const multiGodownEnabled = invRes.ok
    ? invRes.data.multiGodownEnabled
    : undefined;
  const timeline = timelineRes.ok ? timelineRes.data : [];
  const flowAccounts = flowAccountsRes.ok ? flowAccountsRes.data : [];
  const taxRates = taxRatesRes.ok ? taxRatesRes.data : [];
  const companyProfile = companyProfileRes.ok
    ? companyProfileRes.data
    : undefined;
  const panelRes =
    voucher.voucherType === "sales" && voucher.status === "posted"
      ? await getEInvoicePanelAction(id)
      : null;
  const taxDocuments = panelRes?.ok ? panelRes.data : null;

  const primaryPartyLine =
    lines.find((l) => accounts.find((a) => a.id === l.accountId)?.isParty) ??
    lines[0];
  const partyMeta =
    tenantRes.ok && primaryPartyLine?.accountId
      ? await withTenantTx(
          dbSql,
          tenantRes.tenant.companyId,
          tenantRes.tenant.userId,
          async (tx) => {
            const [row] = await tx
              .select({
                id: schema.account.id,
                email: schema.account.email,
                phone: schema.account.phone,
                gstin: schema.account.gstin,
                stateCode: schema.account.stateCode,
                gstRegistrationType: schema.account.gstRegistrationType,
                address: schema.account.address,
                addressLine1: schema.account.addressLine1,
                city: schema.account.city,
                pincode: schema.account.pincode,
                latitude: schema.account.latitude,
                longitude: schema.account.longitude,
                geoRefreshedAt: schema.account.geoRefreshedAt,
                geocodePrecision: schema.account.geocodePrecision,
              })
              .from(schema.account)
              .where(
                and(
                  eq(schema.account.id, primaryPartyLine.accountId),
                  eq(schema.account.companyId, tenantRes.tenant.companyId),
                ),
              )
              .limit(1);
            return row ?? null;
          },
        )
      : null;

  const captureAttachments = tenantRes.ok
    ? await withTenantTx(
        dbSql,
        tenantRes.tenant.companyId,
        tenantRes.tenant.userId,
        async (tx) => {
          const rows = await tx.execute<{
            id: string;
            document_id: string | null;
            file_name: string;
            mime: string;
          }>(sql`
            SELECT id::text, document_id::text, file_name, mime
            FROM public.voucher_attachments
            WHERE company_id = ${tenantRes.tenant.companyId}::uuid
              AND voucher_id = ${voucher.id}::uuid
            ORDER BY created_at ASC
          `);
          return rows.map((r) => ({
            id: r.id,
            documentId: r.document_id,
            fileName: r.file_name,
            mime: r.mime,
          }));
        },
      )
    : [];

  // Render detail view for all statuses (or open directly into Studio edit/amend if requested via ?mode=)
  return (
    <VoucherDetailClient
      voucher={voucher}
      lines={lines}
      stockLines={stockLines}
      billAllocations={billAllocations}
      costCentreAllocations={costCentreAllocations}
      profitCentreNamesById={profitCentreNamesById}
      accounts={accounts}
      flowAccounts={flowAccounts}
      stockItems={stockItems}
      godowns={godowns}
      units={units}
      stockGroups={stockGroups}
      multiGodownEnabled={multiGodownEnabled}
      taxRates={taxRates}
      companyProfile={companyProfile}
      initialMode={initialMode}
      returnTo={returnTo}
      timeline={timeline}
      taxDocuments={taxDocuments}
      companyName={tenantRes.ok ? tenantRes.tenant.companyName : undefined}
      partyMeta={partyMeta}
      captureAttachments={captureAttachments}
    />
  );
}

export default async function VoucherDetailPage({
  params,
  searchParams,
}: VoucherPageProps) {
  const [{ id }, query] = await Promise.all([
    params,
    searchParams ?? Promise.resolve({} as { mode?: string; returnTo?: string }),
  ]);
  const initialMode =
    query.mode === "amend"
      ? "amend"
      : query.mode === "edit"
        ? "edit"
        : undefined;
  const returnTo = safeReturnTo(query.returnTo);
  const result = await getVoucherByIdAction(id);
  if (!result.ok) {
    if (result.code === "NOT_FOUND") {
      notFound();
    }
    return (
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-6">
        <EmptyState
          icon={FileTextIcon}
          title="Could not load voucher"
          description={result.error}
        />
      </main>
    );
  }

  return (
    <Suspense fallback={<VoucherDetailLoading />}>
      <VoucherDetailContent
        data={result.data}
        id={id}
        initialMode={initialMode}
        returnTo={returnTo}
      />
    </Suspense>
  );
}
