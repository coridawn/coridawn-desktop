import { verifyFullParity } from "../src/parity";

const strict = process.argv.includes("--strict");
const result = verifyFullParity({ strict });

if (!result.ok) {
  console.error(`[verify:parity] FAILED: ${result.summary}`);
  for (const issue of result.invalidSpecs) {
    console.error(
      `  - [invalidSpec] ${issue.entity}.${issue.key}: ${issue.reason}`,
    );
  }
  for (const col of result.missingDbColumns) {
    console.error(
      `  - [no-column] ${col.entity}.${col.key} -> ${col.table}.${col.column}: ${col.reason}`,
    );
  }
  for (const col of result.unregisteredDbColumns) {
    console.error(`  - [unregistered-column] ${col.table}.${col.column}`);
  }
  for (const ui of result.unmappedInventoryFields.slice(0, 25)) {
    console.error(
      `  - [unmapped-ui] ${ui.entityGuess}::${ui.fieldName} (${ui.file})`,
    );
  }
  for (const broken of result.brokenInventoryMappings.slice(0, 25)) {
    console.error(
      `  - [broken-ui-target] ${broken.entityGuess}::${broken.fieldName} -> ${broken.target}`,
    );
  }
  for (const z of result.zodStrippedFields.filter(
    (x) => !x.trackedInManifest || strict,
  )) {
    console.error(
      `  - [dropped-in-zod] ${z.entity}.${z.key} (${z.zodPath}) tracked=${String(z.trackedInManifest)}`,
    );
  }
  for (const m of result.openManifestNoColumn) {
    console.error(`  - [open-no-column] ${m.id}: ${m.entity}.${m.field}`);
  }
  process.exit(1);
}

console.log(`[verify:parity] PASS: ${result.summary}`);
