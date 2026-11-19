"use server";

import {
  getTablePreference,
  resetTablePreference,
  saveTablePreference,
  type TablePreferenceConfig,
} from "@indisoftpro/services";
import {
  attempt,
  readGate,
  writeGate,
  type GateResult,
} from "@/lib/tenant-gate";

export async function getTablePreferenceAction(
  tableKey: string,
): Promise<GateResult<TablePreferenceConfig | null>> {
  const gate = await readGate();
  return attempt(gate, "load table column preferences", (scope) =>
    getTablePreference(scope, tableKey),
  );
}

export async function saveTablePreferenceAction(input: {
  tableKey: string;
  config: TablePreferenceConfig;
}): Promise<GateResult<TablePreferenceConfig>> {
  const gate = await writeGate();
  return attempt(gate, "save table column preferences", (scope) =>
    saveTablePreference(scope, input.tableKey, input.config),
  );
}

export async function resetTablePreferenceAction(
  tableKey: string,
): Promise<GateResult<void>> {
  const gate = await writeGate();
  return attempt(gate, "reset table column preferences", (scope) =>
    resetTablePreference(scope, tableKey),
  );
}
