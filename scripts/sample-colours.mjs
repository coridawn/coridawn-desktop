import fs from "fs";
import path from "path";
import { PNG } from "pngjs";

const dir = "D:/indisoftpro/docs/reference/posthog";
const out = "D:/indisoftpro/scripts/sample-colours.json";

function quantize(r, g, b) {
  return `${Math.floor(r / 16) * 16},${Math.floor(g / 16) * 16},${Math.floor(b / 16) * 16}`;
}
function hex(r, g, b) {
  return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
}

const files = fs.readdirSync(dir).filter((f) => f.endsWith(".png")).sort();
const report = [];

for (const file of files) {
  const buf = fs.readFileSync(path.join(dir, file));
  const png = PNG.sync.read(buf);
  const { width, height, data } = png;
  const counts = {};
  const samples = {};
  const pts = [0.03, 0.5, 0.97];
  for (const x of pts) {
    for (const y of pts) {
      const i = (Math.round(y * height) * width + Math.round(x * width)) * 4;
      samples[`${Math.round(x * 100)}%x${Math.round(y * 100)}%`] = [
        data[i], data[i + 1], data[i + 2],
      ];
    }
  }
  let orange = null; // max (r - b) with r > 120, g between 60..210, b < r
  let blue = null; // max (b - r)
  let purple = null; // max (b - r) with r > 80
  for (let y = 0; y < height; y += 4) {
    for (let x = 0; x < width; x += 4) {
      const i = (y * width + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const key = quantize(r, g, b);
      counts[key] = (counts[key] || 0) + 1;
      if (r > 140 && g > 60 && g < 220 && b < 140 && r - b > (orange ? orange.r - orange.b : 0)) {
        orange = { r, g, b };
      }
      if (b > 100 && b - r > (blue ? blue.b - blue.r : 0)) {
        blue = { r, g, b };
      }
      if (b > 100 && r > 70 && b - r > (purple ? purple.b - purple.r : 0)) {
        purple = { r, g, b };
      }
    }
  }
  const top = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map(([key, n]) => ({ rgb: key.split(",").map(Number), n }));
  report.push({ file, width, height, top, samples, orange, blue, purple });
}

fs.writeFileSync(out, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.map(({ file, width, height, top, samples, orange, blue, purple }) => ({
  file, width, height,
  top: top.map(t => `${hex(...t.rgb)} x${t.n}`),
  samples: Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, hex(...v)])),
  orange: orange ? hex(orange.r, orange.g, orange.b) : null,
  blue: blue ? hex(blue.r, blue.g, blue.b) : null,
  purple: purple ? hex(purple.r, purple.g, purple.b) : null,
})), null, 2));
