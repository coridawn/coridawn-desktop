import type { Metadata } from "next";
import { systemClock } from "@indisoftpro/contracts";
import { computeLivePulse, resolvePeriod } from "@indisoftpro/services";
import { EyeIcon } from "@indisoftpro/ui/components/ui/icons";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { LiveViewClient } from "./live-client";

export const metadata: Metadata = {
  title: "Live View — Indisoftpro Analytics",
  description: "Real-time voucher activity, cash position, and today's sales pulse.",
};

export const dynamic = "force-dynamic";

export default async function AnalyticsLivePage() {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          description="Today's posted vouchers, collections, and cash position."
          icon={<EyeIcon aria-hidden="true" className="size-5 text-chart-1" />}
          title="Live View"
        />
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const period = resolvePeriod(systemClock, "this_month");
  const scope = reportScope(resolution.tenant, period);
  const pulse = await computeLivePulse(scope);

  return (
    <main className="flex flex-col gap-6 px-6 py-4 max-w-7xl">
      <LiveViewClient
        pulse={pulse}
        companyName={resolution.tenant.companyName}
      />
    </main>
  );
}
