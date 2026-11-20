import { redirect } from "next/navigation";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { resolveTenant } from "@/lib/tenant-context";

export default async function CostAllocationPage() {
  const res = await resolveTenant();
  if (!res.ok) {
    if (res.block === "no-company" || res.block === "not-a-member") {
      redirect("/onboarding");
    }
    return <TenantBlocked block={res.block} />;
  }
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
      <h1 className="text-title text-foreground">Cost allocation</h1>
      <p className="text-sm text-muted-foreground">
        Statistical key figures and monthly indirect cost allocation cycles.
      </p>
    </main>
  );
}
