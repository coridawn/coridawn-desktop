import type { Metadata } from "next";
import { PartiesListView } from "@/modules/parties/parties-list-view";

export const metadata: Metadata = {
  title: "Suppliers — Indisoftpro",
};

export default function PurchaseSuppliersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; new?: string; gstin?: string }>;
}) {
  return (
    <PartiesListView
      navId="purchases.suppliers"
      searchParams={searchParams}
      side="creditor"
    />
  );
}
