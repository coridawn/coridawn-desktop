// Exact (non-quantised) colour sampler for docs/reference/posthog/*.png.
// Usage: node scripts/sample-exact.mjs [dir]   (requires pngjs; dev only)
import fs from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";

const dir = process.argv[2] ?? "docs/reference/posthog";
const files = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith(".png"))
  .sort();
const hex = (r, g, b) =>
  "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");

function hsv(r, g, b) {
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max ? d / max : 0, v: max / 255 };
}

const bins = {
  red: (h) => h < 8 || h >= 350,
  orange: (h) => h >= 8 && h < 38,
  amber: (h) => h >= 38 && h < 56,
  green: (h) => h >= 90 && h < 160,
  blue: (h) => h >= 205 && h < 232,
  violet: (h) => h >= 232 && h < 290,
};

const global = {};
const greys = {};
const sat = Object.fromEntries(Object.keys(bins).map((k) => [k, {}]));
for (const file of files) {
  const { width, height, data } = PNG.sync.read(
    fs.readFileSync(path.join(dir, file)),
  );
  const total = width * height;
  const counts = {};
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    const k = hex(r, g, b);
    counts[k] = (counts[k] || 0) + 1;
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b);
    if (max - min <= 24 && max >= 70 && max <= 175)
      greys[k] = (greys[k] || 0) + 1;
    const { h, s, v } = hsv(r, g, b);
    if (s > 0.45 && v > 0.45) {
      for (const [name, test] of Object.entries(bins)) {
        if (test(h)) {
          sat[name][k] = (sat[name][k] || 0) + 1;
          break;
        }
      }
    }
  }
  for (const [k, n] of Object.entries(counts))
    global[k] = (global[k] || 0) + n / total;
}
const top = (m, n) =>
  Object.entries(m)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n);
console.log("Top colours (avg share per image):");
for (const [k, n] of top(global, 20))
  console.log(`  ${k} ${((100 * n) / files.length).toFixed(2)}%`);
console.log(
  "Mid greys (muted text candidates):",
  top(greys, 8)
    .map(([k, n]) => `${k} x${n}`)
    .join(", "),
);
for (const [name, m] of Object.entries(sat))
  console.log(
    `${name}:`,
    top(m, 6)
      .map(([k, n]) => `${k} x${n}`)
      .join(", "),
  );
