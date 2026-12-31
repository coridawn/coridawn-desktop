import type { Metadata } from "next";
import Link from "next/link";
import { CalendarIcon } from "@coridawn/ui/components/ui/icons";
import { Button } from "@coridawn/ui/components/ui/button";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { ComplianceScreen } from "@/modules/gst/compliance-screen";
import {
  getComplianceCalendarAction,
  getMsmeTrackerAction,
  listGstr2bRunsAction,
} from "../actions";

export const metadata: Metadata = {
  title: "India Compliance & MSME — Coridawn",
};

export default async function GstCompliancePage() {
  const header = (
    <SceneHeader
      actions={
        <Button variant="tertiary" size="sm" render={<Link href="/gst" />}>
          Back to GST summary
        </Button>
      }
      description="MSME Sec. 43B(h) 45-day payable tracker, statutory compliance calendar, and GSTR-2B ITC reconciliation."
      icon={
        <CalendarIcon aria-hidden="true" className="size-4.5 text-chart-1" />
      }
      title="Compliance &amp; MSME"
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

  const [msmeRes, calRes, runsRes] = await Promise.all([
    getMsmeTrackerAction(),
    getComplianceCalendarAction(),
    listGstr2bRunsAction(),
  ]);

  if (!msmeRes.ok || !calRes.ok || !runsRes.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={
            (!msmeRes.ok && msmeRes.error) ||
            (!calRes.ok && calRes.error) ||
            (!runsRes.ok && runsRes.error) ||
            "Could not load compliance workspace."
          }
          icon={CalendarIcon}
          title="Compliance workspace unavailable"
        />
      </main>
    );
  }

  const canWrite =
    resolution.tenant.role !== "viewer" &&
    resolution.tenant.role !== "ca_auditor";

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      {header}
      <ComplianceScreen
        initialMsme={msmeRes.data}
        initialCalendar={calRes.data}
        initialRuns={runsRes.data}
        canWrite={canWrite}
      />
    </main>
  );
}
