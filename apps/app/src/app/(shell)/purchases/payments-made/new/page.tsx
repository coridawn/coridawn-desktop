import type { Metadata } from "next";
import NewVoucherPage from "@/app/(shell)/vouchers/new/page";

export const metadata: Metadata = {
  title: "Record payment made — Indisoftpro",
};

export default function NewPaymentMadePage() {
  return (
    <NewVoucherPage
      searchParams={Promise.resolve({
        flow: "money-out",
      })}
    />
  );
}
