import type React from "react";

export type AccessibilityRole =
  | "main"
  | "header"
  | "footer"
  | "section"
  | "region"
  | "aside"
  | "navigation"
  | "ordered-list"
  | "list-item"
  | "list-item-separator"
  | "unordered-list"
  | "separator"
  | "status"
  | "alert"
  | "generic"
  | "presentation"
  | "none";

export type AccessibilityVisibility = "visible" | "hidden" | "exclusive";

export type ColorKeyword = "subdued" | "base" | "strong";
export type BackgroundColorKeyword = "transparent" | ColorKeyword;

export type SizeKeyword =
  | "small-500"
  | "small-400"
  | "small-300"
  | "small-200"
  | "small-100"
  | "small"
  | "base"
  | "large"
  | "large-100"
  | "large-200"
  | "large-300"
  | "large-400"
  | "large-500";

export type PaddingKeyword = SizeKeyword | "none" | "auto";
export type GapKeyword = SizeKeyword | "none";
export type BorderSizeKeyword = SizeKeyword | "none";
export type BoxBorderWidthKeyword =
  | "small-100"
  | "small"
  | "base"
  | "large"
  | "large-100"
  | "none";
export type BorderStyleKeyword = "none" | "solid" | "dashed" | "dotted" | "auto";
export type BoxBorderStyles = "auto" | "none" | "solid" | "dashed";

export type BoxBorderRadii =
  | "small-200"
  | "small-100"
  | "small"
  | "base"
  | "large"
  | "large-100"
  | "large-200"
  | "none";

export type SizeUnits = `${number}px` | `${number}%` | "0";
export type SizeUnitsOrAuto = SizeUnits | "auto";
export type SizeUnitsOrNone = SizeUnits | "none";

export type MaybeTwoValuesShorthandProperty<T extends string> =
  | T
  | `${T} ${T}`;

export type MaybeAllValuesShorthandProperty<T extends string> =
  | T
  | `${T} ${T}`
  | `${T} ${T} ${T}`
  | `${T} ${T} ${T} ${T}`;

export type MaybeResponsive<T extends string> = T | `@container${string}`;

export type BorderShorthand =
  | BorderSizeKeyword
  | `${BorderSizeKeyword} ${ColorKeyword}`
  | `${BorderSizeKeyword} ${ColorKeyword} ${BorderStyleKeyword}`;

const SPACE_MAP: Record<string, string> = {
  none: "var(--p-space-none)",
  auto: "var(--p-section-padding-inherit, var(--p-space-base))",
  "small-500": "var(--p-space-small-500)",
  "small-400": "var(--p-space-small-400)",
  "small-300": "var(--p-space-small-300)",
  "small-200": "var(--p-space-small-200)",
  "small-100": "var(--p-space-small-100)",
  small: "var(--p-space-small)",
  base: "var(--p-space-base)",
  large: "var(--p-space-large)",
  "large-100": "var(--p-space-large-100)",
  "large-200": "var(--p-space-large-200)",
  "large-300": "var(--p-space-large-300)",
  "large-400": "var(--p-space-large-400)",
  "large-500": "var(--p-space-large-500)",
};

const RADIUS_MAP: Record<string, string> = {
  none: "var(--p-radius-none)",
  "small-200": "var(--p-radius-small-200)",
  "small-100": "var(--p-radius-small-100)",
  small: "var(--p-radius-small)",
  base: "var(--p-radius-base)",
  large: "var(--p-radius-large)",
  "large-100": "var(--p-radius-large-100)",
  "large-200": "var(--p-radius-large-200)",
};

const BORDER_WIDTH_MAP: Record<string, string> = {
  none: "var(--p-bw-none)",
  "small-500": "var(--p-bw-small-100)",
  "small-400": "var(--p-bw-small-100)",
  "small-300": "var(--p-bw-small-100)",
  "small-200": "var(--p-bw-small-100)",
  "small-100": "var(--p-bw-small-100)",
  small: "var(--p-bw-small)",
  base: "var(--p-bw-base)",
  large: "var(--p-bw-large)",
  "large-100": "var(--p-bw-large-100)",
  "large-200": "var(--p-bw-large-100)",
  "large-300": "var(--p-bw-large-100)",
  "large-400": "var(--p-bw-large-100)",
  "large-500": "var(--p-bw-large-100)",
};

export const BACKGROUND_MAP: Record<BackgroundColorKeyword, string> = {
  transparent: "transparent",
  subdued: "var(--surface-subdued)",
  base: "var(--card)",
  strong: "var(--surface-secondary)",
};

export const BORDER_COLOR_MAP: Record<ColorKeyword, string> = {
  subdued: "var(--border-subdued)",
  base: "var(--border)",
  strong: "var(--border-strong)",
};

export function resolveSpaceToken(value?: string): string | undefined {
  if (!value) return undefined;
  return value
    .trim()
    .split(/\s+/)
    .map((part) => SPACE_MAP[part] ?? part)
    .join(" ");
}

export function resolveRadiusToken(value?: string): string | undefined {
  if (!value) return undefined;
  return value
    .trim()
    .split(/\s+/)
    .map((part) => RADIUS_MAP[part] ?? part)
    .join(" ");
}

export function resolveBorderWidthToken(value?: string): string | undefined {
  if (!value) return undefined;
  return value
    .trim()
    .split(/\s+/)
    .map((part) => BORDER_WIDTH_MAP[part] ?? part)
    .join(" ");
}

export function resolveBorderStyleToken(value?: string): string | undefined {
  if (!value) return undefined;
  return value
    .trim()
    .split(/\s+/)
    .map((part) => (part === "auto" ? "solid" : part))
    .join(" ");
}

export function resolveBorderShorthand(border?: BorderShorthand): {
  borderWidth?: string;
  borderColor?: string;
  borderStyle?: string;
} {
  if (!border || border === "none") return {};
  const parts = border.trim().split(/\s+/);
  const width = parts[0] ? BORDER_WIDTH_MAP[parts[0]] : undefined;
  const color = parts[1]
    ? BORDER_COLOR_MAP[parts[1] as ColorKeyword] ?? "var(--border)"
    : "var(--border)";
  const style = parts[2]
    ? parts[2] === "auto"
      ? "solid"
      : parts[2]
    : "solid";
  return {
    borderWidth: width ?? "var(--p-bw-base)",
    borderColor: color,
    borderStyle: style,
  };
}

export interface ParsedResponsiveRule {
  fallback?: string;
  queries: Array<{ containerName?: string; condition: string; value: string }>;
}

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let current = "";
  let depth = 0;
  for (const ch of input) {
    if (ch === "(") depth += 1;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/**
 * Parses Coridawn UI responsive container-query syntax:
 * Example: "@container (inline-size > 400px) 1fr 1fr 1fr, 1fr"
 */
export function parseResponsiveValue(
  raw: string | undefined,
  transform: (val: string) => string | undefined = (v) => v,
): ParsedResponsiveRule | null {
  if (!raw || !raw.includes("@container")) return null;
  const segments = splitTopLevelCommas(raw);
  const queries: ParsedResponsiveRule["queries"] = [];
  let fallback: string | undefined;

  for (const seg of segments) {
    const match = seg.match(
      /^@container(?:\s+([a-zA-Z0-9_-]+))?\s*(\([^)]+\))\s+(.+)$/,
    );
    if (match) {
      const [, containerName, condition, val] = match;
      if (condition && val) {
        const resolved = transform(val.trim());
        if (resolved !== undefined) {
          queries.push({
            containerName: containerName || undefined,
            condition: condition.trim(),
            value: resolved,
          });
        }
      }
    } else {
      fallback = transform(seg);
    }
  }

  return { fallback, queries };
}

/** Builds scoped native CSS `@container` rules keyed by `[data-p-id="..."]` */
export function buildContainerQueryCss(
  scopeId: string,
  entries: Array<{
    cssProp: string;
    parsed: ParsedResponsiveRule | null;
  }>,
): string {
  const chunks: string[] = [];
  const baseDecls: string[] = [];
  for (const { cssProp, parsed } of entries) {
    if (!parsed) continue;
    if (parsed.fallback !== undefined) {
      baseDecls.push(`${cssProp}:${parsed.fallback};`);
    }
  }
  if (baseDecls.length > 0) {
    chunks.push(`[data-p-id="${scopeId}"]{${baseDecls.join("")}}`);
  }
  for (const { cssProp, parsed } of entries) {
    if (!parsed) continue;
    for (const q of parsed.queries) {
      const target = q.containerName
        ? `@container ${q.containerName} ${q.condition}`
        : `@container ${q.condition}`;
      chunks.push(
        `${target}{[data-p-id="${scopeId}"]{${cssProp}:${q.value};}}`,
      );
    }
  }
  return chunks.join("");
}

export interface AccessibilityProps {
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityVisibility?: AccessibilityVisibility;
}

export function resolveAccessibilityAttributes({
  accessibilityLabel,
  accessibilityRole = "generic",
  accessibilityVisibility = "visible",
}: AccessibilityProps): {
  tag: keyof React.JSX.IntrinsicElements;
  ariaProps: Record<string, unknown>;
  visibilityClass?: string;
} {
  let tag: keyof React.JSX.IntrinsicElements = "div";
  let role: string | undefined;

  switch (accessibilityRole) {
    case "main":
      tag = "main";
      break;
    case "header":
      tag = "header";
      break;
    case "footer":
      tag = "footer";
      break;
    case "section":
      tag = "section";
      break;
    case "aside":
      tag = "aside";
      break;
    case "navigation":
      tag = "nav";
      break;
    case "ordered-list":
      tag = "ol";
      break;
    case "unordered-list":
      tag = "ul";
      break;
    case "list-item":
      tag = "li";
      break;
    case "separator":
    case "list-item-separator":
      role = "separator";
      break;
    case "region":
    case "status":
    case "alert":
    case "presentation":
    case "none":
      role = accessibilityRole;
      break;
    case "generic":
    default:
      tag = "div";
      break;
  }

  const ariaProps: Record<string, unknown> = {};
  if (role) ariaProps.role = role;
  if (accessibilityLabel) ariaProps["aria-label"] = accessibilityLabel;
  if (accessibilityRole === "status") ariaProps["aria-live"] = "polite";
  if (accessibilityRole === "alert") ariaProps["aria-live"] = "assertive";
  if (accessibilityVisibility === "hidden") ariaProps["aria-hidden"] = true;

  const visibilityClass =
    accessibilityVisibility === "exclusive" ? "sr-only" : undefined;

  return { tag, ariaProps, visibilityClass };
}
