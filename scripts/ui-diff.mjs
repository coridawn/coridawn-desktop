#!/usr/bin/env node
/**
 * `pnpm ui:diff` — compares `docs/ui/before/*.png` and `docs/ui/after/*.png`
 * using `pngjs` and prints which screenshots and regions changed (`M4`).
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const beforeDir = resolve(ROOT, "docs/ui/before");
const afterDir = resolve(ROOT, "docs/ui/after");

if (!existsSync(beforeDir) || !existsSync(afterDir)) {
  console.log(
    "[ui:diff] Missing docs/ui/before or docs/ui/after directory. Run `pnpm ui:shots --before` and `pnpm ui:shots --after` first.",
  );
  process.exit(0);
}

const files = readdirSync(beforeDir)
  .filter((f) => f.endsWith(".png"))
  .sort();
for (const file of files) {
  const beforePath = resolve(beforeDir, file);
  const afterPath = resolve(afterDir, file);
  if (!existsSync(afterPath)) {
    console.log(`[ui:diff] ${file}: missing in after/`);
    continue;
  }
  const imgA = PNG.sync.read(readFileSync(beforePath));
  const imgB = PNG.sync.read(readFileSync(afterPath));
  if (imgA.width !== imgB.width || imgA.height !== imgB.height) {
    console.log(
      `[ui:diff] ${file}: dimensions changed (${imgA.width}x${imgA.height} -> ${imgB.width}x${imgB.height})`,
    );
    continue;
  }
  let changedPixels = 0;
  const bands = { top: 0, middle: 0, bottom: 0 };
  for (let y = 0; y < imgA.height; y++) {
    for (let x = 0; x < imgA.width; x++) {
      const idx = (imgA.width * y + x) << 2;
      const dr = Math.abs(imgA.data[idx] - imgB.data[idx]);
      const dg = Math.abs(imgA.data[idx + 1] - imgB.data[idx + 1]);
      const db = Math.abs(imgA.data[idx + 2] - imgB.data[idx + 2]);
      if (dr + dg + db > 15) {
        changedPixels++;
        if (y < imgA.height / 3) bands.top++;
        else if (y < (imgA.height * 2) / 3) bands.middle++;
        else bands.bottom++;
      }
    }
  }
  const pct = ((changedPixels / (imgA.width * imgA.height)) * 100).toFixed(2);
  console.log(
    `[ui:diff] ${file}: ${pct}% changed (top=${bands.top}, middle=${bands.middle}, bottom=${bands.bottom})`,
  );
}
