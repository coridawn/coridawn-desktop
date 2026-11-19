import { existsSync } from "node:fs";
import { resolve } from "node:path";

const envPath = resolve(process.cwd(), ".env");
if (existsSync(envPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envPath);
}

import { AiProviderRouter } from "../packages/ai/src/router";

async function main() {
  const router = new AiProviderRouter();
  console.log(
    "Health summary:",
    router
      .getHealthSummary()
      .map((h) => ({ id: h.id, enabled: h.enabled, status: h.status })),
  );

  for (const id of ["gemini", "nvidia", "openrouter", "local"] as const) {
    const adapter = router.getAdapter(id);
    console.log(`\n--- Testing ${id} (${adapter.displayName}) ---`);
    try {
      const res = await adapter.complete(
        [
          {
            role: "user",
            content: "Show my sales trend and top customers for this FY",
          },
        ],
        [],
      );
      console.log(`${id} Result:`, {
        text: res.text?.slice(0, 80),
        toolCalls: res.toolCalls,
      });
    } catch (err: any) {
      console.error(`${id} ERROR:`, err?.message || err);
    }
  }
}

main().catch(console.error);
