import { existsSync } from "node:fs";
import { resolve } from "node:path";

const envPath = resolve(process.cwd(), ".env");
if (existsSync(envPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envPath);
}

import { ask } from "../packages/services/src/ai/answer";

async function main() {
  const scope = {
    companyId: "00000000-0000-0000-0000-000000000001",
    userId: "00000000-0000-0000-0000-000000000001",
    period: { key: "this_fy", from: "2026-04-01", to: "2027-03-31" },
  };

  console.log("=== TEST 1: Sales Trend ===");
  const res1 = await ask({
    scope,
    userId: scope.userId,
    question: "Show my sales trend and top customers for this FY",
  });
  console.log("Res 1 skeleton:", res1.envelope.skeleton);
  console.log("Res 1 thought:", res1.envelope.thought);
  console.log(
    "Res 1 blocks:",
    res1.envelope.blocks.map((b) => b.kind),
  );
  console.log("Res 1 facts:", res1.envelope.facts.length);

  console.log("\n=== TEST 2: Month-End Plan ===");
  const res2 = await ask({
    scope,
    userId: scope.userId,
    question: "Plan my month-end accounting checklist and reconciliation",
  });
  console.log("Res 2 skeleton:", res2.envelope.skeleton);
  console.log("Res 2 thought:", res2.envelope.thought);
  console.log(
    "Res 2 blocks:",
    res2.envelope.blocks.map((b) => b.kind),
  );
}

main().catch(console.error);
