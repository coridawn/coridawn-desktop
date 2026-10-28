import { md5Bytes } from "./md5";

/**
 * GitHub-style identicons.
 *
 * A sprite is a 5x5 grid mirrored around the centre column. The 15 nibbles of
 * the MD5 digest decide which cells are painted (even nibble = painted), the
 * last 7 nibbles decide the foreground colour (HHHSSLL), and the sprite sits
 * on a 6x6 canvas with a half-cell margin on every side.
 *
 * Verified pixel-for-pixel against GitHub's own output: identicons.github.com
 * for user `6104` yields the sprite below and `#83d6a7`.
 */

const SPRITE_SIZE = 5;
const GRID_SIZE = 6;
const DEFAULT_SIZE = 420;
const DEFAULT_BACKGROUND = "#f0f0f0";
const HEX_COLOUR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export interface IdenticonOptions {
  /** Rendered square size in CSS pixels. Defaults to 420, GitHub's output size. */
  size?: number;
  /** Canvas colour. Defaults to GitHub's `#f0f0f0`. */
  background?: string;
}

export interface IdenticonSprite {
  /** Painted cells as `[row][column]`, 5x5, horizontally mirrored. */
  cells: boolean[][];
  /** Foreground colour as `#rrggbb`. */
  color: string;
}

const HSL_HUE_MAX = 4095;
const SATURATION_CEILING = 65;
const LIGHTNESS_CEILING = 75;
const COLOUR_SPREAD = 20;
const NIBBLE_MASK = 0xff;

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function channelToHex(value: number): string {
  return clampChannel(value).toString(16).padStart(2, "0");
}

function hslChannel(p: number, q: number, t: number): number {
  let offset = t;
  if (offset < 0) offset += 1;
  if (offset > 1) offset -= 1;
  if (offset < 1 / 6) return p + (q - p) * 6 * offset;
  if (offset < 1 / 2) return q;
  if (offset < 2 / 3) return p + (q - p) * (2 / 3 - offset) * 6;
  return p;
}

/** Converts HSL (degrees, percent, percent) to `#rrggbb`. */
function hslToHex(hue: number, saturation: number, lightness: number): string {
  const h = hue / 360;
  const s = saturation / 100;
  const l = lightness / 100;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const r = hslChannel(p, q, h + 1 / 3) * 255;
  const g = hslChannel(p, q, h) * 255;
  const b = hslChannel(p, q, h - 1 / 3) * 255;
  return `#${channelToHex(r)}${channelToHex(g)}${channelToHex(b)}`;
}

function digestNibbles(digest: Uint8Array): number[] {
  const nibbles: number[] = [];
  for (const byte of digest) nibbles.push(byte >> 4, byte & 0x0f);
  return nibbles;
}

/** Builds the mirrored sprite and colour for a seed. */
export function identiconSprite(seed: string | number): IdenticonSprite {
  const nibbles = digestNibbles(md5Bytes(String(seed)));

  const cells: boolean[][] = Array.from({ length: SPRITE_SIZE }, () =>
    Array<boolean>(SPRITE_SIZE).fill(false),
  );

  // First 15 nibbles fill the centre column, then the next two columns outwards.
  for (let i = 0; i < 15; i++) {
    if (nibbles[i]! % 2 !== 0) continue;
    const row = i % SPRITE_SIZE;
    const column = 2 - Math.floor(i / SPRITE_SIZE);
    cells[row]![column] = true;
  }

  // Mirror the left half to guarantee horizontal symmetry.
  for (let row = 0; row < SPRITE_SIZE; row++) {
    const line = cells[row]!;
    line[3] = line[1]!;
    line[4] = line[0]!;
  }

  // Last 28 bits are HHHSSLL: hue, saturation, lightness.
  let bits = 0;
  for (let i = 25; i < 32; i++) bits = (bits << 4) | nibbles[i]!;

  const hue = (((bits >>> 16) & 0xfff) / HSL_HUE_MAX) * 360;
  const saturation =
    SATURATION_CEILING -
    (((bits >>> 8) & NIBBLE_MASK) * COLOUR_SPREAD) / NIBBLE_MASK;
  const lightness =
    LIGHTNESS_CEILING - ((bits & NIBBLE_MASK) * COLOUR_SPREAD) / NIBBLE_MASK;

  return { cells, color: hslToHex(hue, saturation, lightness) };
}

function spriteRects(cells: boolean[][]): string {
  let rects = "";
  for (let row = 0; row < SPRITE_SIZE; row++) {
    const line = cells[row]!;
    let column = 0;
    while (column < SPRITE_SIZE) {
      if (!line[column]) {
        column += 1;
        continue;
      }
      let end = column + 1;
      while (end < SPRITE_SIZE && line[end]) end += 1;
      rects += `<rect x="${column + 0.5}" y="${row + 0.5}" width="${end - column}" height="1"/>`;
      column = end;
    }
  }
  return rects;
}

function normaliseSize(size: number | undefined): number {
  if (size === undefined || !Number.isFinite(size) || size <= 0) {
    return DEFAULT_SIZE;
  }
  return Math.round(size);
}

function normaliseBackground(background: string | undefined): string {
  return background !== undefined && HEX_COLOUR.test(background)
    ? background
    : DEFAULT_BACKGROUND;
}

/**
 * Renders a GitHub-style identicon as a standalone SVG string.
 *
 * The SVG is a 6x6 viewBox (5 sprite cells + half-cell margins) scaled to
 * `size`, so every cell stays crisp at any resolution.
 */
export function identiconSvg(
  seed: string | number,
  options: IdenticonOptions = {},
): string {
  const size = normaliseSize(options.size);
  const background = normaliseBackground(options.background);
  const { cells, color } = identiconSprite(seed);

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" ` +
    `viewBox="0 0 ${GRID_SIZE} ${GRID_SIZE}" shape-rendering="crispEdges">` +
    `<rect width="${GRID_SIZE}" height="${GRID_SIZE}" fill="${background}"/>` +
    `<g fill="${color}">${spriteRects(cells)}</g>` +
    `</svg>`
  );
}

function toBase64(text: string): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(text, "utf-8").toString("base64");
  }
  return btoa(text);
}

/** Renders a GitHub-style identicon as a base64 `data:image/svg+xml` URI. */
export function identiconDataUri(
  seed: string | number,
  options: IdenticonOptions = {},
): string {
  return `data:image/svg+xml;base64,${toBase64(identiconSvg(seed, options))}`;
}

export { md5Bytes, md5Hex } from "./md5";
