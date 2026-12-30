import type { Metadata } from "next";
import { systemClock } from "@coridawn/contracts";
import { FileTextIcon } from "@coridawn/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { GstWorkspace } from "@/modules/gst/gst-workspace";
import {
  getComplianceCalendarAction,
  getGstSettingsAction,
  getGstSummaryAction,
  getMsmeTrackerAction,
  getTaxRatesAction,
  listGstr2bRunsAction,
  listInvoicesAction,
} from "./actions";

export const metadata = {
  title: "GST — Coridawn",
} satisfies Metadata;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function monthWindow(): { from: string; to: string } {
  const today = systemClock.today();
  const from = `${today.slice(0, 7)}-01`;
  const last = new Date(
    Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0),
  );
  return { from, to: last.toISOString().slice(0, 10) };
}

function windowOf(params: { from?: string; to?: string }) {
  const fallback = monthWindow();
  const from =
    params.from && DATE.test(params.from) ? params.from : fallback.from;
  const to = params.to && DATE.test(params.to) ? params.to : fallback.to;
  return from <= to ? { from, to } : fallback;
}

interface GstPageProps {
  searchParams: Promise<{ from?: string; to?: string }>;
}

export default async function GstPage({ searchParams }: GstPageProps) {
  const { from, to } = windowOf(await searchParams);
  const today = systemClock.today();

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          description="Output GST, eligible Input Tax Credit, return preparation and e-invoicing."
          icon={
            <FileTextIcon
              aria-hidden="true"
              className="size-4.5 text-chart-1"
            />
          }
          title="GST"
        />
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const [
    summaryRes,
    ratesRes,
    settingsRes,
    invoicesRes,
    msmeRes,
    calRes,
    runsRes,
  ] = await Promise.all([
    getGstSummaryAction(from, to),
    getTaxRatesAction(),
    getGstSettingsAction(),
    listInvoicesAction(from, to),
    getMsmeTrackerAction(to),
    getComplianceCalendarAction({
      year: Number(to.slice(0, 4)),
      month: Number(to.slice(5, 7)),
    }),
    listGstr2bRunsAction(),
  ]);

  if (!summaryRes.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          description="Output GST, eligible Input Tax Credit, return preparation and e-invoicing."
          icon={
            <FileTextIcon
              aria-hidden="true"
              className="size-4.5 text-chart-1"
            />
          }
          title="GST"
        />
        <EmptyScene
          description={summaryRes.error}
          icon={FileTextIcon}
          title="The tax summary could not be read"
        />
      </main>
    );
  }

  const canWrite =
    resolution.tenant.role !== "viewer" &&
    resolution.tenant.role !== "ca_auditor";
  const settings = settingsRes.ok
    ? settingsRes.data
    : {
        einvoiceApplicable: false,
        einvoiceThreshold: null,
        ewayApplicable: true,
        ewayThreshold: "50000.00",
        thresholdSource: null,
        sandboxMode: "auto" as const,
        irpGstin: null,
        irpUsername: null,
        irpPasswordSet: false,
        sandboxPlatformConfigured: Boolean(
          process.env.NIC_EINV_CLIENT_ID && process.env.NIC_EINV_CLIENT_SECRET,
        ),
        gstinConfigured: Boolean(resolution.tenant.gstin),
      };

  const fallbackCalendar = {
    year: Number(to.slice(0, 4)),
    month: Number(to.slice(5, 7)),
    items: [],
  };

  return (
    <GstWorkspace
      from={from}
      to={to}
      today={today}
      summary={summaryRes.data}
      rates={ratesRes.ok ? ratesRes.data : []}
      settings={settings}
      invoices={invoicesRes.ok ? invoicesRes.data : []}
      msme={
        msmeRes.ok
          ? msmeRes.data
          : {
              asOfDate: to,
              totalTrackedPayables: "0.00",
              overdueDisallowedAmount: "0.00",
              dueSoonAmount: "0.00",
              withinLimitAmount: "0.00",
              overdueCount: 0,
              dueSoonCount: 0,
              rows: [],
            }
      }
      calendar={calRes.ok ? calRes.data : fallbackCalendar}
      runs={runsRes.ok ? runsRes.data : []}
      canWrite={canWrite}
      gspConnected={Boolean(
        settings.sandboxPlatformConfigured ||
        (process.env.NIC_EINV_CLIENT_ID && process.env.NIC_EINV_CLIENT_SECRET),
      )}
      irpConfigured={Boolean(settings.irpUsername && settings.irpPasswordSet)}
    />
  );
}
