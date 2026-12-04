import { verifyParityRegistry } from "../src/parity";

const result = verifyParityRegistry();

if (!result.ok) {
  console.error(`[verify:parity] FAILED: ${result.summary}`);
  for (const issue of result.invalidSpecs) {
    console.error(`  - ${issue.entity}.${issue.key}: ${issue.reason}`);
  }
  process.exit(1);
}

console.log(`[verify:parity] PASS: ${result.summary}`);
