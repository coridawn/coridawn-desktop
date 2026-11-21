"use server";

import { revalidatePath } from "next/cache";
import { systemClock, type Period } from "@indisoftpro/contracts";
import {
  createCustomDashboardCard,
  deleteCustomDashboardCard,
  getHomeCanvasState,
  saveHomeCanvasLayout,
  type CanvasCardPlacement,
  type CanvasPresetKey,
  type CustomCardAggregation,
  type CustomCardChartType,
  type CustomCardComparisonMode,
  type CustomCardGroupBy,
  type CustomCardMetricKey,
  type HomeCanvasState,
} from "@indisoftpro/services/dashboard";
import { resolvePeriod } from "@indisoftpro/services";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import type { ServerActionResult } from "./vouchers/actions";

function activePeriod(): Period {
  return resolvePeriod(systemClock, "this_month");
}

export async function getHomeCanvasStateAction(): Promise<
  ServerActionResult<HomeCanvasState>
> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const data = await getHomeCanvasState(
      reportScope(resolved.tenant, activePeriod()),
      resolved.tenant.role,
    );
    return { ok: true, data };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "Could not load home canvas.",
      code: "READ_FAILED",
    };
  }
}

export async function saveHomeCanvasLayoutAction(input: {
  presetKey: CanvasPresetKey;
  cards: CanvasCardPlacement[];
}): Promise<ServerActionResult<{ savedCount: number }>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const res = await saveHomeCanvasLayout(
      reportScope(resolved.tenant, activePeriod()),
      input,
    );
    revalidatePath("/");
    return { ok: true, data: res };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not save layout.",
      code: "WRITE_FAILED",
    };
  }
}

export async function createCustomDashboardCardAction(input: {
  title: string;
  metricKey: CustomCardMetricKey;
  aggregation: CustomCardAggregation;
  groupBy: CustomCardGroupBy;
  chartType: CustomCardChartType;
  comparisonMode: CustomCardComparisonMode;
  colSpan: number;
  rowSpan: number;
}): Promise<ServerActionResult<{ cardId: string; state: HomeCanvasState }>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant not available.",
      code: "TENANT_BLOCKED",
    };
  }
  if (resolved.tenant.role === "viewer") {
    return {
      ok: false,
      error: "Viewers cannot create custom cards.",
      code: "ROLE_FORBIDDEN",
    };
  }
  try {
    const scope = reportScope(resolved.tenant, activePeriod());
    const { cardId } = await createCustomDashboardCard(scope, input);
    const state = await getHomeCanvasState(scope, resolved.tenant.role);
    revalidatePath("/");
    return { ok: true, data: { cardId, state } };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Could not create custom card.",
      code: "WRITE_FAILED",
    };
  }
}

export async function deleteCustomDashboardCardAction(
  cardId: string,
): Promise<ServerActionResult<HomeCanvasState>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant not available.",
      code: "TENANT_BLOCKED",
    };
  }
  if (resolved.tenant.role === "viewer") {
    return {
      ok: false,
      error: "Viewers cannot delete custom cards.",
      code: "ROLE_FORBIDDEN",
    };
  }
  try {
    const scope = reportScope(resolved.tenant, activePeriod());
    await deleteCustomDashboardCard(scope, cardId);
    const state = await getHomeCanvasState(scope, resolved.tenant.role);
    revalidatePath("/");
    return { ok: true, data: state };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Could not delete custom card.",
      code: "DELETE_FAILED",
    };
  }
}
