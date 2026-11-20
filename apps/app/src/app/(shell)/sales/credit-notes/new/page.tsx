import type { Metadata } from "next";
import NewVoucherPage from "@/app/(shell)/vouchers/new/page";

export const metadata: Metadata = {
  title: "New credit note — Indisoftpro",
};

export default function NewCreditNotePage() {
  return (
    <NewVoucherPage
      searchParams={Promise.resolve({
        flow: "sale-return",
      })}
    />
  );
}
