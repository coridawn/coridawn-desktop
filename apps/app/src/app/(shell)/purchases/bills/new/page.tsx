import type { Metadata } from "next";
import NewVoucherPage from "@/app/(shell)/vouchers/new/page";

export const metadata: Metadata = {
  title: "New bill — Coridawn",
};

interface PageProps {
  searchParams: Promise<{
    poId?: string;
    grnId?: string;
    itemId?: string;
    partyId?: string;
    scannedBarcode?: string;
    suggestedName?: string;
  }>;
}

export default async function NewPurchaseBillPage({ searchParams }: PageProps) {
  const params = await searchParams;
  return (
    <NewVoucherPage
      searchParams={Promise.resolve({
        ...params,
        flow: "purchase",
      })}
    />
  );
}
