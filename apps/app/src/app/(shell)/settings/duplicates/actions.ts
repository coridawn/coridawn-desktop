"use server";

import { revalidatePath } from "next/cache";
import {
  listCompanyDuplicates,
  resolveCompanyDuplicate,
  type DuplicateGroupEntry,
  type ResolveDuplicateInput,
} from "@indisoftpro/services/duplicates";
import { attempt, writeGate, type GateResult } from "@/lib/tenant-gate";

export type CompanyDuplicatesSummary = {
  groups: DuplicateGroupEntry[];
  indexStatuses: Array<{
    indexName: string;
    entity: string;
    status: string;
    duplicateGroupCount: number;
  }>;
};

export async function getCompanyDuplicatesAction(): Promise<
  GateResult<CompanyDuplicatesSummary>
> {
  const gate = await writeGate("settings:manage");
  return attempt(gate, "load duplicate diagnostics", (scope, tenant) =>
    listCompanyDuplicates(scope, tenant.handle),
  );
}

export async function resolveCompanyDuplicateAction(
  input: ResolveDuplicateInput,
): Promise<GateResult<{ ok: boolean; message: string }>> {
  const gate = await writeGate("settings:manage");
  const res = await attempt(gate, "resolve duplicate record", (scope) =>
    resolveCompanyDuplicate(scope, input),
  );
  if (res.ok) {
    revalidatePath("/settings/duplicates");
  }
  return res;
}
