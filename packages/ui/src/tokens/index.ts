/**
 * Indisoftpro design tokens — single source of truth for the design system.
 * These are exposed as CSS custom properties via Tailwind v4 @theme in globals.css.
 * Import tokens from here for TypeScript access; use Tailwind utilities in components.
 */

export const tokens = {
  /** Colour roles — semantic aliases used by components */
  colors: {
    // Core surfaces
    background: "var(--background)",
    foreground: "var(--foreground)",
    surface: "var(--surface)",
    card: "var(--card)",
    "card-foreground": "var(--card-foreground)",
    popover: "var(--popover)",
    "popover-foreground": "var(--popover-foreground)",
    muted: "var(--muted)",
    "muted-foreground": "var(--muted-foreground)",
    accent: "var(--accent)",
    "accent-foreground": "var(--accent-foreground)",

    // Action colours
    primary: "var(--primary)",
    "primary-hover": "var(--primary-hover)",
    "primary-active": "var(--primary-active)",
    "primary-foreground": "var(--primary-foreground)",
    "primary-edge": "var(--primary-edge)",

    secondary: "var(--secondary)",
    "secondary-foreground": "var(--secondary-foreground)",

    // Status colours
    destructive: "var(--destructive)",
    "destructive-foreground": "var(--destructive-foreground)",
    success: "var(--success)",
    "success-foreground": "var(--success-foreground)",
    warning: "var(--warning)",
    "warning-foreground": "var(--warning-foreground)",
    info: "var(--info)",
    "info-foreground": "var(--info-foreground)",

    // Borders and inputs
    border: "var(--border)",
    input: "var(--input)",
    ring: "var(--ring)",

    // Charts
    "chart-1": "var(--chart-1)",
    "chart-2": "var(--chart-2)",
    "chart-3": "var(--chart-3)",
    "chart-4": "var(--chart-4)",
    "chart-5": "var(--chart-5)",

    // Special
    code: "var(--code)",
    "code-foreground": "var(--code-foreground)",
    "code-highlight": "var(--code-highlight)",
    sidebar: "var(--sidebar)",
    "sidebar-foreground": "var(--sidebar-foreground)",
    "sidebar-border": "var(--sidebar-border)",
    "sidebar-accent": "var(--sidebar-accent)",
    "sidebar-accent-foreground": "var(--sidebar-accent-foreground)",
    "sidebar-primary": "var(--sidebar-primary)",
    "sidebar-primary-foreground": "var(--sidebar-primary-foreground)",
    "sidebar-ring": "var(--sidebar-ring)",

    // Indian number format helpers (used by components)
    "tabular-nums": '"SF Pro Text", "Inter Variable", monospace',
  },

  /** Spacing and sizing */
  spacing: {
    controlXs: "var(--control-h-xs)", // 28px
    controlSm: "var(--control-h-sm)", // 36px
    control: "var(--control-h)", // 40px
    controlLg: "var(--control-h-lg)", // 48px
    page: "var(--container-page)",
    reading: "var(--container-reading)",
  },

  /** Border radius — single tuning knob */
  radius: {
    xs: "var(--radius-xs)",
    sm: "var(--radius-sm)",
    md: "var(--radius-md)",
    lg: "var(--radius-lg)",
    xl: "var(--radius-xl)",
    "2xl": "var(--radius-2xl)",
    "3xl": "var(--radius-3xl)",
    "4xl": "var(--radius-4xl)",
    "5xl": "var(--radius-5xl)",
    "6xl": "var(--radius-6xl)",
  },

  /** Shadows */
  shadows: {
    "2xs": "var(--shadow-2xs)",
    xs: "var(--shadow-xs)",
    sm: "var(--shadow-sm)",
    md: "var(--shadow-md)",
    lg: "var(--shadow-lg)",
    xl: "var(--shadow-xl)",
    "2xl": "var(--shadow-2xl)",
    inner: "var(--shadow-inner)",
    card: "var(--shadow-card)",
    popover: "var(--shadow-popover)",
    focus: "var(--shadow-focus)",
  },

  /** Motion and timing */
  motion: {
    easeStandard: "var(--ease-standard)",
    easeEmphasized: "var(--ease-emphasized)",
    durationInstant: "var(--duration-instant)",
    durationFast: "var(--duration-fast)",
    durationNormal: "var(--duration-normal)",
    durationSlow: "var(--duration-slow)",
  },

  /** Typography */
  typography: {
    fontSans: "var(--font-sans)",
    fontHeading: "var(--font-heading)",
    fontMono: "var(--font-mono)",
    text3xs: "var(--text-3xs)",
    text2xs: "var(--text-2xs)",
    textXs: "var(--text-xs)",
    textSm: "var(--text-sm)",
    textBase: "var(--text-base)",
    textLg: "var(--text-lg)",
    textXl: "var(--text-xl)",
    text2xl: "var(--text-2xl)",
    text3xl: "var(--text-3xl)",
    text4xl: "var(--text-4xl)",
    text5xl: "var(--text-5xl)",
    text6xl: "var(--text-6xl)",
    text7xl: "var(--text-7xl)",
    text8xl: "var(--text-8xl)",
    text9xl: "var(--text-9xl)",
  },

  /** Density modes */
  density: {
    comfortable: "var(--control-h)", // 40px rows
    compact: "var(--control-h-sm)", // 36px rows
  },

  /** Breakpoints */
  breakpoints: {
    sm: "640px",
    md: "768px",
    lg: "1024px",
    xl: "1280px",
    "2xl": "1536px",
    "3xl": "1920px",
  },

  /** Z-index scale */
  zIndex: {
    hide: -1,
    base: 0,
    dropdown: 100,
    sticky: 200,
    overlay: 300,
    modal: 400,
    popover: 500,
    tooltip: 600,
    toast: 700,
  },
} as const;

export type Tokens = typeof tokens;

/** Helper to get a token value with fallback */
export function getToken<K extends keyof Tokens>(
  category: K,
  key: keyof Tokens[K],
): string {
  return tokens[category][key as keyof Tokens[K]] as string;
}
