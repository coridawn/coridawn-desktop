import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { UsersIcon } from "@indisoftpro/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import type { PartySide } from "@indisoftpro/services/parties";
import { resolveTenant } from "@/lib/tenant-context";
import { PartiesScreen } from "@/modules/parties/parties-screen";
import { getPartiesAction } from "./actions";
import { getAccountMastersAction } from "@/app/(shell)/accounts/actions";

export const metadata: Metadata = { title: "Parties — Indisoftpro" };

const SIDES = new Set<string>(["debtor", "creditor"]);

export default async function PartiesPage({
  searchParams,
}: {
  searchParams: Promise<{ side?: string; q?: string }>;
}) {
  const { side, q } = await searchParams;

  if (!side) {
    const query = q ? `?side=debtor&q=${encodeURIComponent(q)}` : "?side=debtor";
    redirect(`/parties${query}`);
  }

  const chosen: PartySide | "all" = SIDES.has(side ?? "")
    ? (side as PartySide)
    : "all";

  const header = (
    <SceneHeader
      description="Customers & Suppliers, what they owe or you owe, and how long it has been outstanding."
      icon={<UsersIcon aria-hidden="true" className="size-5 text-chart-1" />}
      title="Parties"
    />
  );

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const [result, accountsResult] = await Promise.all([
    getPartiesAction(chosen === "all" ? undefined : chosen, q),
    getAccountMastersAction(),
  ]);
  if (!result.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={result.error}
          icon={UsersIcon}
          title="Parties could not be read"
        />
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      {header}
      <PartiesScreen
        accountGroups={accountsResult.ok ? accountsResult.data : []}
        asOf={result.data.asOf}
        canWrite={resolution.tenant.role !== "viewer"}
        rows={result.data.rows}
        search={q ?? ""}
        side={chosen}
      />
    </main>
  );
}
