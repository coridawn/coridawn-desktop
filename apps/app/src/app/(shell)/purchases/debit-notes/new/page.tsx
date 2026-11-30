import type { Metadata } from "next";
import NewVoucherPage from "@/app/(shell)/vouchers/new/page";

export const metadata: Metadata = {
  title: "New debit note — Coridawn",
};

export default function NewDebitNotePage() {
  return (
    <NewVoucherPage
      searchParams={Promise.resolve({
        flow: "purchase-return",
      })}
    />
  );
}
