import { redirect } from "next/navigation";

export default async function PartiesRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ side?: string; q?: string; new?: string }>;
}) {
  const { side, q, new: isNew } = await searchParams;
  const targetBase =
    side === "creditor" ? "/purchases/suppliers" : "/sales/customers";
  const usp = new URLSearchParams();
  if (q) usp.set("q", q);
  if (isNew) usp.set("new", isNew);
  const qs = usp.toString();
  redirect(qs ? `${targetBase}?${qs}` : targetBase);
}
