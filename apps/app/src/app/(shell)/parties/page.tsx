import { redirect } from "next/navigation";

export default async function PartiesRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{
    side?: string;
    q?: string;
    new?: string;
    gstin?: string;
  }>;
}) {
  const { side, q, new: isNew, gstin } = await searchParams;
  const targetBase =
    side === "creditor" ? "/purchases/suppliers" : "/sales/customers";
  const usp = new URLSearchParams();
  if (q) usp.set("q", q);
  if (isNew) usp.set("new", isNew);
  if (gstin) usp.set("gstin", gstin);
  const qs = usp.toString();
  redirect(qs ? `${targetBase}?${qs}` : targetBase);
}
