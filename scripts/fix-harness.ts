import { readFileSync, writeFileSync } from "node:fs";

const p = "D:/wt-ui/scripts/ui-harness.ts";
let content = readFileSync(p, "utf8");
content = content.replace(
  /export function setupUiEnv\(\) \{[\r\n\s]+applyQaTestTarget\(\);[\r\n\s]+process\.env\.QA_MODE = "1";/,
  `export function setupUiEnv() {\n  process.env.QA_MODE = "1";\n  applyQaTestTarget();`,
);
writeFileSync(p, content, "utf8");
console.log("Updated ui-harness.ts successfully!");
