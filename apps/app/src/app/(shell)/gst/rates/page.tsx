import type { Metadata } from "next";
import Link from "next/link";
import { CalculatorIcon } from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { RatesScreen } from "@/modules/gst/rates-screen";
import { getTaxRatesAction } from "../actions";

export const metadata: Metadata = { title: "Tax rates — Indisoftpro" };

export default async function TaxRatesPage() {
  const header = (
    <SceneHeader
      actions={
        <Button variant="tertiary" size="sm" render={<Link href="/gst" />}>
          Back to summary
        </Button>
      }
      description="The rates you use on entries. Each one points at the source it came from."
      icon={
        <CalculatorIcon aria-hidden="true" className="size-5 text-chart-1" />
      }
      title="Tax rates"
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

  const result = await getTaxRatesAction();
  if (!result.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={result.error}
          icon={CalculatorIcon}
          title="Tax rates could not be read"
        />
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      {header}
      <RatesScreen
        canWrite={resolution.tenant.role !== "viewer"}
        rates={result.data}
      />
    </main>
  );
}
