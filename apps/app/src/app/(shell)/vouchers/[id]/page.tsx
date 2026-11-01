import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  getVoucherByIdAction,
  getAccountsForVoucherAction,
  getInventoryMastersAction,
  type VoucherDetail,
} from "../actions";
import { getTimelineAction } from "../flow-actions";
import { getEInvoicePanelAction } from "../../gst/actions";

import { VoucherDetailClient } from "./voucher-detail-client";
import VoucherDetailLoading from "./voucher-detail-loading";

export const metadata: Metadata = {
  title: "Voucher Details — Indisoftpro",
};

interface VoucherPageProps {
  params: Promise<{ id: string }>;
}

async function VoucherDetailContent({
  id,
  data,
}: {
  id: string;
  data: VoucherDetail;
}) {
  const [accRes, invRes, timelineRes] = await Promise.all([
    getAccountsForVoucherAction(),
    getInventoryMastersAction(),
    getTimelineAction(id),
  ]);
  const { voucher, lines, stockLines, billAllocations } = data;
  const accounts = accRes.ok ? accRes.data : [];
  const stockItems = invRes.ok ? invRes.data.stockItems : [];
  const godowns = invRes.ok ? invRes.data.godowns : [];
  const timeline = timelineRes.ok ? timelineRes.data : [];
  const panelRes =
    voucher.voucherType === "sales" && voucher.status === "posted"
      ? await getEInvoicePanelAction(id)
      : null;
  const taxDocuments = panelRes?.ok ? panelRes.data : null;

  // If voucher is posted, reversed, or amended, render the detailed view with reverse/amend actions
  return (
    <VoucherDetailClient
      voucher={voucher}
      lines={lines}
      stockLines={stockLines}
      billAllocations={billAllocations}
      accounts={accounts}
      stockItems={stockItems}
      godowns={godowns}
      timeline={timeline}
      taxDocuments={taxDocuments}
    />
  );
}

export default async function VoucherDetailPage({ params }: VoucherPageProps) {
  const { id } = await params;
  const result = await getVoucherByIdAction(id);
  if (!result.ok) notFound();

  return (
    <Suspense fallback={<VoucherDetailLoading />}>
      <VoucherDetailContent data={result.data} id={id} />
    </Suspense>
  );
}
