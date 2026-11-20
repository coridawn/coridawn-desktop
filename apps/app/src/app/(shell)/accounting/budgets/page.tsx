import { redirect } from "next/navigation";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { resolveTenant } from "@/lib/tenant-context";

export default async function BudgetsPage() {
  const res = await resolveTenant();
  if (!res.ok) {
    if (res.block === "no-company" || res.block === "not-a-member") {
      redirect("/onboarding");
    }
    return <TenantBlocked block={res.block} />;
  }
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
      <h1 className="text-title text-foreground">Budgets</h1>
      <p className="text-sm text-muted-foreground">
        Monthly budget planning and budget-vs-actual controls.
      </p>
    </main>
  );
}
