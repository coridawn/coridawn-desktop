import type { Metadata } from "next";
import Link from "next/link";
import { systemClock } from "@indisoftpro/contracts";
import { formatDate } from "@indisoftpro/i18n";
import { ReceiptIcon } from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { DateField } from "@indisoftpro/ui/components/ui/date-field";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { InvoiceQueue } from "@/modules/gst/invoice-queue";
import { getGstSettingsAction, listInvoicesAction } from "../actions";

export const metadata: Metadata = { title: "E-invoices — Indisoftpro" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function monthWindow() {
  const today = systemClock.today();
  const last = new Date(
    Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0),
  );
  return {
    from: `${today.slice(0, 7)}-01`,
    to: last.toISOString().slice(0, 10),
  };
}

function windowOf(params: { from?: string; to?: string }) {
  const fallback = monthWindow();
  const from =
    params.from && DATE.test(params.from) ? params.from : fallback.from;
  const to = params.to && DATE.test(params.to) ? params.to : fallback.to;
  return from <= to ? { from, to } : fallback;
}

interface PageProps {
  searchParams: Promise<{ from?: string; to?: string }>;
}

export default async function EInvoicesPage({ searchParams }: PageProps) {
  const { from, to } = windowOf(await searchParams);
  const header = (
    <SceneHeader
      actions={
        <Button variant="tertiary" size="sm" render={<Link href="/gst" />}>
          Back to summary
        </Button>
      }
      description="Which sales invoices carry an IRN, which are waiting, and which failed."
      icon={<ReceiptIcon aria-hidden="true" className="size-5 text-chart-1" />}
      title="E-invoices"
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

  const [listResult, settingsResult] = await Promise.all([
    listInvoicesAction(from, to),
    getGstSettingsAction(),
  ]);
  if (!listResult.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={listResult.error}
          icon={ReceiptIcon}
          title="Invoices could not be read"
        />
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      {header}

      <form className="flex flex-wrap items-end gap-3" method="get">
        <div className="grid gap-1.5">
          <Label htmlFor="from">From</Label>
          <DateField defaultValue={from} id="from" name="from" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="to">To</Label>
          <DateField defaultValue={to} id="to" name="to" />
        </div>
        <Button size="sm" type="submit" variant="secondary">
          Show
        </Button>
        <p className="text-xs text-muted-foreground ms-auto">
          {formatDate(from)} to {formatDate(to)}
        </p>
      </form>

      <InvoiceQueue
        applicable={
          settingsResult.ok ? settingsResult.data.einvoiceApplicable : false
        }
        canWrite={
          resolution.tenant.role !== "viewer" &&
          resolution.tenant.role !== "ca_auditor"
        }
        gspConnected={Boolean(
          (settingsResult.ok &&
            settingsResult.data.sandboxPlatformConfigured) ||
          (process.env.NIC_EINV_CLIENT_ID &&
            process.env.NIC_EINV_CLIENT_SECRET),
        )}
        irpConfigured={
          settingsResult.ok
            ? Boolean(
                settingsResult.data.irpUsername &&
                settingsResult.data.irpPasswordSet,
              )
            : false
        }
        sandboxMode={
          settingsResult.ok
            ? (settingsResult.data.sandboxMode ?? "auto")
            : "auto"
        }
        from={from}
        invoices={listResult.data}
        to={to}
      />
    </main>
  );
}
