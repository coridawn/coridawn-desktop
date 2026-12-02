import type { Metadata } from "next";
import NewVoucherPage from "@/app/(shell)/vouchers/new/page";

export const metadata: Metadata = {
  title: "Record payment — Coridawn",
};

export default async function NewPaymentReceivedPage({
  searchParams,
}: {
  searchParams: Promise<{
    partyId?: string;
    amount?: string;
    reference?: string;
    narration?: string;
  }>;
}) {
  const params = await searchParams;
  return (
    <NewVoucherPage
      searchParams={Promise.resolve({
        ...params,
        flow: "money-in",
      })}
    />
  );
}
