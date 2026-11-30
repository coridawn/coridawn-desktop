import type { Metadata } from "next";
import { PartiesListView } from "@/modules/parties/parties-list-view";

export const metadata: Metadata = {
  title: "Customers — Coridawn",
};

export default function SalesCustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; new?: string; gstin?: string }>;
}) {
  return (
    <PartiesListView
      navId="sales.customers"
      searchParams={searchParams}
      side="debtor"
    />
  );
}
