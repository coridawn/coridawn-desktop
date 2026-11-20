import type { Metadata } from "next";
import ReportPage from "@/app/(shell)/reports/[report]/page";

export const metadata: Metadata = {
  title: "Sales register — Indisoftpro",
};

export default function SalesRegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <ReportPage
      params={Promise.resolve({ report: "sales-register" })}
      searchParams={searchParams}
    />
  );
}
