"use server";

import { revalidatePath } from "next/cache";
import {
  applyQuickFixPatch,
  listHomeQuickFixes,
  suggestAiQuickFixForRecord,
  type ApplyQuickFixInput,
  type ApplyQuickFixResult,
  type HomeQuickFixSummaryDto,
  type QuickFixRecordGroup,
  type QuickFixSuggestionDto,
} from "@indisoftpro/services/quick-fix";
import {
  attempt,
  readGate,
  writeGate,
  type GateResult,
} from "@/lib/tenant-gate";

function revalidateQuickFixPaths(group?: QuickFixRecordGroup) {
  revalidatePath("/");
  if (!group || group === "company") revalidatePath("/settings");
  if (!group || group === "party") revalidatePath("/parties");
  if (!group || group === "item") revalidatePath("/items");
  if (!group || group === "voucher") revalidatePath("/vouchers");
}

export async function getHomeQuickFixesAction(): Promise<
  GateResult<HomeQuickFixSummaryDto>
> {
  const gate = await readGate();
  return attempt(gate, "load quick-fix suggestions", (scope) =>
    listHomeQuickFixes(scope),
  );
}

export async function suggestAiQuickFixAction(input: {
  group: QuickFixRecordGroup;
  recordId: string;
}): Promise<GateResult<QuickFixSuggestionDto | null>> {
  const gate = await readGate();
  return attempt(gate, "generate suggestion", (scope) =>
    suggestAiQuickFixForRecord(scope, input),
  );
}

export async function applyQuickFixAction(
  input: ApplyQuickFixInput,
): Promise<GateResult<ApplyQuickFixResult>> {
  const gate =
    input.group === "company"
      ? await writeGate("settings:manage")
      : await writeGate();
  const res = await attempt(gate, "apply quick fix", (scope) =>
    applyQuickFixPatch(scope, input),
  );
  if (res.ok) {
    revalidateQuickFixPaths(input.group);
  }
  return res;
}
