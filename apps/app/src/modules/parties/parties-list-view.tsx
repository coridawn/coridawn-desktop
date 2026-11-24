import { UsersIcon } from "@indisoftpro/ui/components/ui/icons";
import type { PartySide } from "@indisoftpro/services/parties";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { getNavEntryMeta } from "@/config/nav-manifest";
import { resolveTenant } from "@/lib/tenant-context";
import { PartiesScreen } from "@/modules/parties/parties-screen";
import { getPartiesAction } from "@/app/(shell)/parties/actions";
import { getAccountMastersAction } from "@/app/(shell)/accounts/actions";

export async function PartiesListView({
  navId,
  side,
  searchParams,
}: {
  navId: "sales.customers" | "purchases.suppliers";
  side: PartySide;
  searchParams: Promise<{ q?: string; new?: string; gstin?: string }>;
}) {
  const { q, new: isNew, gstin } = await searchParams;
  const meta = getNavEntryMeta(navId);

  const header = (
    <SceneHeader
      description={meta.description}
      icon={<UsersIcon aria-hidden="true" className="size-5 text-chart-1" />}
      title={meta.title}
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
    getPartiesAction(undefined, q),
    getAccountMastersAction(),
  ]);
  if (!result.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={result.error}
          icon={UsersIcon}
          title={`${meta.title} could not be read`}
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
        side={side}
        initialCreateOpen={isNew === "1" || Boolean(gstin?.trim())}
        initialGstin={gstin}
      />
    </main>
  );
}
