import type { Metadata } from "next";
import { redirect } from "next/navigation";
import * as React from "react";
import { systemClock } from "@indisoftpro/contracts";
import { getEntitlements, resolvePeriod } from "@indisoftpro/services";
import {
  listSavedStudioReports,
  runVisualReportQuery,
} from "@indisoftpro/services/reports/studio";
import {
  REPORTING_DATASETS,
  SQL_STARTER_EXAMPLES,
  type StudioQueryResult,
} from "@indisoftpro/services/reports/studio-types";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { ReportStudioWorkspace } from "./report-studio-workspace";

export const metadata: Metadata = {
  title: "Report Studio — Indisoftpro",
};

const ACCOUNTS_URL = process.env.ACCOUNTS_URL ?? "http://localhost:3001";

export default async function ReportStudioPage(): Promise<React.ReactElement> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    if (resolved.block === "signed-out") {
      redirect(`${ACCOUNTS_URL}/sign-in`);
    }
    redirect("/onboarding");
  }

  const tenant = resolved.tenant;
  const scope = reportScope(tenant, resolvePeriod(systemClock, "this_fy"));
  const [entitlements, savedReports] = await Promise.all([
    getEntitlements(tenant.companyId),
    listSavedStudioReports(scope),
  ]);

  const hasVisualAccess = Boolean(entitlements.features.visual_report_studio);
  const hasSqlAccess = Boolean(entitlements.features.sql_report_studio);

  let initialResult: StudioQueryResult | null = null;
  if (hasVisualAccess) {
    try {
      const defaultDataset = REPORTING_DATASETS[0]!;
      initialResult = await runVisualReportQuery(scope, {
        datasetKey: defaultDataset.key,
        dimension: defaultDataset.defaultDimension,
        measureField: defaultDataset.defaultMeasureField,
        measureFn: defaultDataset.defaultMeasureFn,
        chartType: "bar",
        limit: 50,
      });
    } catch {
      initialResult = null;
    }
  }

  return (
    <ReportStudioWorkspace
      companyName={tenant.companyName}
      canEdit={tenant.role !== "viewer"}
      hasVisualAccess={hasVisualAccess}
      hasSqlAccess={hasSqlAccess}
      planDisplayName={entitlements.planDisplayName}
      datasets={REPORTING_DATASETS}
      sqlExamples={SQL_STARTER_EXAMPLES}
      initialSavedReports={savedReports}
      initialResult={initialResult}
    />
  );
}
