import { accountsUrl } from "@indisoftpro/config/urls";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import * as React from "react";
import { systemClock } from "@indisoftpro/contracts";
import { getEntitlements, resolvePeriod } from "@indisoftpro/services";
import {
  getReportingSchema,
  listSavedStudioReports,
  runVisualReportQuery,
} from "@indisoftpro/services/reports/studio";
import type { ReportingSchemaPayload } from "@indisoftpro/services/reports/sql-engine";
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

const ACCOUNTS_URL = accountsUrl("", process.env);

export default async function ReportStudioPage({
  searchParams,
}: {
  searchParams?: Promise<{ report?: string }>;
}): Promise<React.ReactElement> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    if (resolved.block === "signed-out") {
      redirect(`${ACCOUNTS_URL}/sign-in`);
    }
    redirect("/onboarding");
  }

  const sp = (await searchParams) ?? {};
  const initialReportId = typeof sp.report === "string" ? sp.report : null;

  const tenant = resolved.tenant;
  const scope = reportScope(tenant, resolvePeriod(systemClock, "this_fy"));
  const [entitlements, savedReports, initialSchema] = await Promise.all([
    getEntitlements(tenant.companyId),
    listSavedStudioReports(scope),
    getReportingSchema(scope),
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
      companyId={tenant.companyId}
      companyName={tenant.companyName}
      canEdit={tenant.role !== "viewer"}
      hasVisualAccess={hasVisualAccess}
      hasSqlAccess={hasSqlAccess}
      planDisplayName={entitlements.planDisplayName}
      datasets={REPORTING_DATASETS}
      sqlExamples={SQL_STARTER_EXAMPLES}
      initialSavedReports={savedReports}
      initialResult={initialResult}
      initialSchema={initialSchema as ReportingSchemaPayload}
      initialReportId={initialReportId}
    />
  );
}
