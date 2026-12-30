import { z } from "zod";

export const A11Y_PREFS_COOKIE = "coridawn_a11y_prefs";
export const A11Y_PREFS_STORAGE_KEY = "coridawn_a11y_prefs_v1";
export const A11Y_CHANGE_EVENT = "coridawn:a11y-change";

// Legacy keys from prior settings panel (migrated automatically on read)
const LEGACY_CONTRAST_KEY = "indisoftpro_contrast";
const LEGACY_MOTION_KEY = "indisoftpro_reduced_motion";
const LEGACY_DENSITY_KEY = "indisoftpro_density";

export const contrastModeSchema = z.enum(["default", "high", "system"]);
export type ContrastMode = z.infer<typeof contrastModeSchema>;

export const motionModeSchema = z.enum([
  "full",
  "balanced",
  "reduce",
  "system",
]);
export type MotionMode = z.infer<typeof motionModeSchema>;

export const fontScaleSchema = z.enum(["95", "100", "110", "120"]);
export type FontScale = z.infer<typeof fontScaleSchema>;

export const colorVisionSchema = z.enum(["standard", "accessible"]);
export type ColorVisionMode = z.infer<typeof colorVisionSchema>;

export const densityModeSchema = z.enum(["comfortable", "compact"]);
export type DensityMode = z.infer<typeof densityModeSchema>;

export const a11yPreferencesSchema = z.object({
  contrast: contrastModeSchema.default("default"),
  motion: motionModeSchema.default("full"),
  fontScale: fontScaleSchema.default("100"),
  density: densityModeSchema.default("comfortable"),
  enhancedFocusRing: z.boolean().default(false),
  underlineLinks: z.boolean().default(false),
  colorVision: colorVisionSchema.default("standard"),
  voiceAlwaysCaptions: z.boolean().default(true),
  scoutAutoAnnounce: z.boolean().default(true),
  voicePushToTalk: z.boolean().default(false),
});

export type A11yPreferences = z.infer<typeof a11yPreferencesSchema>;

export const DEFAULT_A11Y_PREFERENCES: A11yPreferences = {
  contrast: "default",
  motion: "full",
  fontScale: "100",
  density: "comfortable",
  enhancedFocusRing: false,
  underlineLinks: false,
  colorVision: "standard",
  voiceAlwaysCaptions: true,
  scoutAutoAnnounce: true,
  voicePushToTalk: false,
};

export function parseA11yPreferences(
  raw: string | undefined | null,
): A11yPreferences {
  if (!raw) return DEFAULT_A11Y_PREFERENCES;
  try {
    const decoded = raw.startsWith("%7B") ? decodeURIComponent(raw) : raw;
    const parsed = JSON.parse(decoded);
    const res = a11yPreferencesSchema.safeParse(parsed);
    return res.success ? res.data : DEFAULT_A11Y_PREFERENCES;
  } catch {
    return DEFAULT_A11Y_PREFERENCES;
  }
}

export function serializeA11yPreferences(prefs: A11yPreferences): string {
  return encodeURIComponent(JSON.stringify(prefs));
}

export function readA11yPreferencesClient(): A11yPreferences {
  if (typeof window === "undefined") return DEFAULT_A11Y_PREFERENCES;
  try {
    const stored = window.localStorage.getItem(A11Y_PREFS_STORAGE_KEY);
    if (stored) {
      return parseA11yPreferences(stored);
    }

    // Fallback to cookie if localStorage was cleared
    const cookieMatch = document.cookie
      .split("; ")
      .find((entry) => entry.startsWith(`${A11Y_PREFS_COOKIE}=`));
    if (cookieMatch) {
      return parseA11yPreferences(cookieMatch.split("=").slice(1).join("="));
    }

    // Migrate legacy keys seamlessly
    const legacyContrast = window.localStorage.getItem(LEGACY_CONTRAST_KEY);
    const legacyMotion = window.localStorage.getItem(LEGACY_MOTION_KEY);
    const legacyDensity = window.localStorage.getItem(LEGACY_DENSITY_KEY);
    if (legacyContrast || legacyMotion || legacyDensity) {
      return {
        ...DEFAULT_A11Y_PREFERENCES,
        contrast: legacyContrast === "high" ? "high" : "default",
        motion: legacyMotion === "reduce" ? "reduce" : "full",
        density:
          legacyDensity === "compact" || legacyDensity === "comfortable"
            ? legacyDensity
            : "comfortable",
      };
    }
  } catch {
    // Ignore storage access errors
  }
  return DEFAULT_A11Y_PREFERENCES;
}

export function applyA11yPreferencesToDocument(
  prefs: A11yPreferences,
  options?: { persist?: boolean },
): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  const prefersMoreContrast =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-contrast: more)")?.matches;
  const effectiveContrast =
    prefs.contrast === "system"
      ? prefersMoreContrast
        ? "high"
        : "standard"
      : prefs.contrast === "high"
        ? "high"
        : "standard";
  root.dataset.contrast = effectiveContrast;

  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  if (prefs.motion === "reduce") {
    root.dataset.reducedMotion = "reduce";
    root.dataset.effectsMode = "low";
  } else if (prefs.motion === "balanced") {
    root.dataset.reducedMotion = "system";
    root.dataset.effectsMode = "balanced";
  } else if (prefs.motion === "system") {
    root.dataset.reducedMotion = prefersReducedMotion ? "reduce" : "system";
    root.dataset.effectsMode = prefersReducedMotion ? "low" : "full";
  } else {
    root.dataset.reducedMotion = "system";
  }

  root.dataset.fontScale = prefs.fontScale;
  root.dataset.density = prefs.density;
  root.dataset.focusRing = prefs.enhancedFocusRing ? "enhanced" : "default";
  root.dataset.underlineLinks = prefs.underlineLinks ? "true" : "false";
  root.dataset.colorVision = prefs.colorVision;

  if (options?.persist === false) return;

  try {
    const encoded = serializeA11yPreferences(prefs);
    document.cookie = `${A11Y_PREFS_COOKIE}=${encoded}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`;
    window.localStorage.setItem(A11Y_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    // Keep legacy keys in sync for any older listeners
    window.localStorage.setItem(
      LEGACY_CONTRAST_KEY,
      effectiveContrast === "high" ? "high" : "standard",
    );
    window.localStorage.setItem(
      LEGACY_MOTION_KEY,
      root.dataset.reducedMotion === "reduce" ? "reduce" : "system",
    );
    window.localStorage.setItem(LEGACY_DENSITY_KEY, prefs.density);
    window.dispatchEvent(
      new CustomEvent<A11yPreferences>(A11Y_CHANGE_EVENT, { detail: prefs }),
    );
  } catch {
    // Ignore storage/cookie quota errors
  }
}

/**
 * Tiny synchronous pre-paint script to apply persisted accessibility preferences
 * on `<html>` before first paint without forcing dynamic SSR on static routes.
 */
export const A11Y_HYDRATION_SCRIPT = `(function(){try{var d=document.documentElement,raw=localStorage.getItem("${A11Y_PREFS_STORAGE_KEY}");if(!raw){var m=document.cookie.match(/(?:^|; )${A11Y_PREFS_COOKIE}=([^;]*)/);if(m)raw=decodeURIComponent(m[1]);}if(!raw)return;var p=JSON.parse(raw);var mc=window.matchMedia&&window.matchMedia("(prefers-contrast: more)").matches;var mm=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;d.dataset.contrast=p.contrast==="high"||(p.contrast==="system"&&mc)?"high":"standard";if(p.motion==="reduce"||(p.motion==="system"&&mm)){d.dataset.reducedMotion="reduce";d.dataset.effectsMode="low";}else if(p.motion==="balanced"){d.dataset.effectsMode="balanced";}if(p.fontScale)d.dataset.fontScale=p.fontScale;if(p.density)d.dataset.density=p.density;if(p.enhancedFocusRing)d.dataset.focusRing="enhanced";if(p.underlineLinks)d.dataset.underlineLinks="true";if(p.colorVision)d.dataset.colorVision=p.colorVision;}catch(e){}})();`;
