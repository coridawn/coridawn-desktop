import type { Metadata } from "next";
import { PartiesListView } from "@/modules/parties/parties-list-view";

export const metadata: Metadata = {
  title: "Customers — Indisoftpro",
};

interface PageProps {
  searchParams: Promise<{
    new?: string;
  }>;
}

export default async function SalesCustomersPage({ searchParams }: PageProps) {
  const params = await searchParams;
  return (
    <PartiesListView
      initialCreateOpen={params.new === "1"}
      navId="sales.customers"
      side="debtor"
    />
  );
}
