import type { Metadata } from "next";
import NewVoucherPage from "@/app/(shell)/vouchers/new/page";

export const metadata: Metadata = {
  title: "Record payment — Indisoftpro",
};

export default function NewPaymentReceivedPage() {
  return (
    <NewVoucherPage
      searchParams={Promise.resolve({
        flow: "money-in",
      })}
    />
  );
}
