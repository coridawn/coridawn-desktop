import fs from "fs";
import path from "path";
import { PNG } from "pngjs";

const dir = "D:/indisoftpro/docs/reference/posthog";
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".png")).sort();
function hex(r, g, b) {
  return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
}

const report = [];
for (const file of files) {
  const buf = fs.readFileSync(path.join(dir, file));
  const { width, height, data } = PNG.sync.read(buf);
  let danger = null; // max r, r>160, g<110, b<110
  let success = null; // max g, g>140, r<120, b<120
  let purple = null; // max b, b>120, r>80, r<210, b>r+20
  for (let y = 0; y < height; y += 4) {
    for (let x = 0; x < width; x += 4) {
      const i = (y * width + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (r > 160 && g < 110 && b < 110 && (!danger || r > danger.r)) danger = { r, g, b };
      if (g > 140 && r < 120 && b < 120 && (!success || g > success.g)) success = { r, g, b };
      if (b > 120 && r > 80 && r < 210 && b > r + 20 && (!purple || b > purple.b)) purple = { r, g, b };
    }
  }
  report.push({ file, danger: danger ? hex(danger.r, danger.g, danger.b) : null, success: success ? hex(success.r, success.g, success.b) : null, purple: purple ? hex(purple.r, purple.g, purple.b) : null });
}
console.log(JSON.stringify(report, null, 2));
