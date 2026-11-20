import type { Metadata } from "next";
import NewVoucherPage from "@/app/(shell)/vouchers/new/page";

export const metadata: Metadata = {
  title: "New bill — Indisoftpro",
};

interface PageProps {
  searchParams: Promise<{
    poId?: string;
    grnId?: string;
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
