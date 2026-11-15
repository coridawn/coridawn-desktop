export const BUILT_IN_ACCENT_COLORS = [
  "slate",
  "blue",
  "emerald",
  "indigo",
  "amber",
] as const;

export type BuiltInAccentColor = (typeof BUILT_IN_ACCENT_COLORS)[number];
export type InvoiceAccentColor = BuiltInAccentColor | `#${string}`;

const MIN_ACCENT_CONTRAST_RATIO = 3;

export interface RgbColor {
  red: number;
  green: number;
  blue: number;
}

const PAPER_SURFACES: readonly RgbColor[] = [
  { red: 255, green: 255, blue: 255 },
  { red: 252, green: 251, blue: 249 },
];

export interface AccessibleAccentColor {
  color: string;
  contrastRatio: number;
  adjusted: boolean;
}

export function isBuiltInAccentColor(
  color: string,
): color is BuiltInAccentColor {
  return BUILT_IN_ACCENT_COLORS.some((accent) => accent === color);
}

export function isHexAccentColor(color: string): color is `#${string}` {
  return /^#[0-9a-f]{6}$/i.test(color);
}

function parseHexColor(color: string): RgbColor | null {
  if (!isHexAccentColor(color)) return null;

  return {
    red: Number.parseInt(color.slice(1, 3), 16),
    green: Number.parseInt(color.slice(3, 5), 16),
    blue: Number.parseInt(color.slice(5, 7), 16),
  };
}

export function toHexColor({ red, green, blue }: RgbColor): `#${string}` {
  return `#${[red, green, blue]
    .map((channel) => channel.toString(16).padStart(2, "0"))
    .join("")}`;
}

function linearize(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.04045
    ? srgb / 12.92
    : ((srgb + 0.055) / 1.055) ** 2.4;
}

function luminance({ red, green, blue }: RgbColor): number {
  return (
    0.2126 * linearize(red) +
    0.7152 * linearize(green) +
    0.0722 * linearize(blue)
  );
}

function contrastAgainstPaper(color: RgbColor): number {
  const foregroundLuminance = luminance(color);

  return Math.min(
    ...PAPER_SURFACES.map((surface) => {
      const backgroundLuminance = luminance(surface);
      return (
        (Math.max(foregroundLuminance, backgroundLuminance) + 0.05) /
        (Math.min(foregroundLuminance, backgroundLuminance) + 0.05)
      );
    }),
  );
}

export function getAccessibleCustomAccentColor(
  value: string,
): AccessibleAccentColor | null {
  const original = parseHexColor(value);
  if (!original) return null;

  const originalContrast = contrastAgainstPaper(original);
  if (originalContrast >= MIN_ACCENT_CONTRAST_RATIO) {
    return {
      color: toHexColor(original),
      contrastRatio: originalContrast,
      adjusted: false,
    };
  }

  let passingScale = 0;
  let failingScale = 1;

  for (let iteration = 0; iteration < 24; iteration += 1) {
    const scale = (passingScale + failingScale) / 2;
    const candidate = {
      red: Math.round(original.red * scale),
      green: Math.round(original.green * scale),
      blue: Math.round(original.blue * scale),
    };

    if (contrastAgainstPaper(candidate) >= MIN_ACCENT_CONTRAST_RATIO) {
      passingScale = scale;
    } else {
      failingScale = scale;
    }
  }

  let adjustedColor = {
    red: Math.round(original.red * passingScale),
    green: Math.round(original.green * passingScale),
    blue: Math.round(original.blue * passingScale),
  };

  while (contrastAgainstPaper(adjustedColor) < MIN_ACCENT_CONTRAST_RATIO) {
    adjustedColor = {
      red: Math.max(0, adjustedColor.red - 1),
      green: Math.max(0, adjustedColor.green - 1),
      blue: Math.max(0, adjustedColor.blue - 1),
    };
  }

  return {
    color: toHexColor(adjustedColor),
    contrastRatio: contrastAgainstPaper(adjustedColor),
    adjusted: true,
  };
}
