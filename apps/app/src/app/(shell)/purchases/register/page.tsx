import type { Metadata } from "next";
import ReportPage from "@/app/(shell)/reports/[report]/page";

export const metadata: Metadata = {
  title: "Purchase register — Indisoftpro",
};

export default function PurchaseRegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <ReportPage
      params={Promise.resolve({ report: "purchase-register" })}
      searchParams={searchParams}
    />
  );
}
