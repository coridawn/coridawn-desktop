import { z } from "zod";
import type { ModuleBadgeId } from "@coridawn/ui";

export const SHELL_PREFS_COOKIE = "isp_shell_prefs";
export const SHELL_PREFS_STORAGE_KEY = "isp_shell_prefs_v1";
export const SHELL_LAST_ROUTE_KEY = "isp_last_non_settings_route";

export type EffectsMode = "full" | "balanced" | "low";
export const effectsModeSchema = z.enum(["full", "balanced", "low"]);

const MODULE_BADGE_IDS = [
  "accounting",
  "sales",
  "purchases",
  "parties",
  "inventory",
  "banking",
  "gst",
  "reports",
  "controlling",
  "automations",
  "assets-bom",
  "import-capture",
] as const satisfies readonly ModuleBadgeId[];

export const moduleBadgeIdSchema = z.enum(MODULE_BADGE_IDS);

export const pinnedModulesByModeSchema = z
  .object({
    founder: z.array(moduleBadgeIdSchema).optional(),
    ca_pro: z.array(moduleBadgeIdSchema).optional(),
  })
  .default({});

export function parseEffectsMode(value: unknown): EffectsMode {
  if (value === "balanced" || value === "low" || value === "full") {
    return value;
  }
  return "full";
}

export const shellPrefsSchema = z.object({
  collapsed: z.boolean().default(false),
  hideAdvanced: z.boolean().default(false),
  openGroups: z
    .object({
      business: z.boolean().default(true),
      books: z.boolean().default(true),
    })
    .default({ business: true, books: true }),
  secondaryCollapsed: z.record(z.string(), z.boolean()).default({}),
  effectsMode: effectsModeSchema.default("full"),
  pinnedByMode: pinnedModulesByModeSchema.default({}),
});

export type ShellPrefs = z.infer<typeof shellPrefsSchema>;
export type ShellPreferences = ShellPrefs;

export const DEFAULT_SHELL_PREFS: ShellPrefs = {
  collapsed: false,
  hideAdvanced: false,
  openGroups: {
    business: true,
    books: true,
  },
  secondaryCollapsed: {},
  effectsMode: "full",
  pinnedByMode: {},
};

export function parseShellPrefs(raw: string | undefined | null): ShellPrefs {
  if (!raw) return DEFAULT_SHELL_PREFS;
  try {
    const decoded = raw.startsWith("%7B") ? decodeURIComponent(raw) : raw;
    const parsed = JSON.parse(decoded);
    const res = shellPrefsSchema.safeParse(parsed);
    return res.success ? res.data : DEFAULT_SHELL_PREFS;
  } catch {
    return DEFAULT_SHELL_PREFS;
  }
}

export function serializeShellPrefs(prefs: ShellPrefs): string {
  return encodeURIComponent(JSON.stringify(prefs));
}

export function writeShellPrefsClient(prefs: ShellPrefs): void {
  if (typeof document === "undefined") return;
  try {
    const encoded = serializeShellPrefs(prefs);
    document.cookie = `${SHELL_PREFS_COOKIE}=${encoded}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`;
    window.localStorage.setItem(SHELL_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage/cookie quota errors
  }
}
