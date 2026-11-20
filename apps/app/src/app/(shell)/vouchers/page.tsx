import type { Metadata } from "next";
import { getNavEntryMeta } from "@/config/nav-manifest";
import {
  VouchersListView,
  type VouchersListPageSearchParams,
} from "@/modules/transactions/vouchers-list-view";

const meta = getNavEntryMeta("accounting.entries");

export const metadata: Metadata = {
  title: `${meta.title} — Indisoftpro`,
};

export default function VouchersPage({
  searchParams,
}: {
  searchParams: Promise<VouchersListPageSearchParams>;
}) {
  return (
    <VouchersListView
      navId="accounting.entries"
      detailBasePath="/vouchers"
      searchParams={searchParams}
    />
  );
}
