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

    // Badge colors use the design-system status fills and contrast-safe text
    "badge-info": "var(--p-color-badge-bg-fill-info)",
    "badge-info-foreground": "var(--p-color-badge-text-info)",
    "badge-info-border": "var(--p-color-border-info)",
    "badge-info-solid": "var(--p-color-bg-info-accent)",
    "badge-info-solid-foreground": "var(--p-color-text-info-on-accent)",
    "badge-success": "var(--p-color-badge-bg-fill-success)",
    "badge-success-foreground": "var(--p-color-badge-text-success)",
    "badge-success-border": "var(--p-color-border-success)",
    "badge-success-solid": "var(--p-color-bg-success-accent)",
    "badge-success-solid-foreground": "var(--p-color-text-success-on-accent)",
    "badge-warning": "var(--p-color-badge-bg-fill-warning)",
    "badge-warning-foreground": "var(--p-color-badge-text-warning)",
    "badge-warning-border": "var(--p-color-border-warning)",
    "badge-warning-solid": "var(--p-color-bg-warning-accent)",
    "badge-warning-solid-foreground": "var(--p-color-text-warning-on-accent)",
    "badge-caution": "var(--p-color-badge-bg-fill-caution)",
    "badge-caution-foreground": "var(--p-color-badge-text-caution)",
    "badge-caution-border": "var(--p-color-border-caution)",
    "badge-caution-solid": "var(--p-color-bg-caution-accent)",
    "badge-caution-solid-foreground": "var(--p-color-text-caution-on-accent)",
    "badge-critical": "var(--p-color-badge-bg-fill-critical)",
    "badge-critical-foreground": "var(--p-color-badge-text-critical)",
    "badge-critical-border": "var(--p-color-border-critical)",
    "badge-critical-solid": "var(--p-color-bg-critical-accent)",
    "badge-critical-solid-foreground": "var(--p-color-text-critical-on-accent)",
    "badge-ai": "var(--p-color-badge-bg-fill-ai)",
    "badge-ai-foreground": "var(--p-color-badge-text-ai)",
    "badge-ai-border": "var(--p-color-border-ai)",
    "badge-ai-solid": "var(--p-color-bg-ai-accent)",
    "badge-ai-solid-foreground": "var(--p-color-text-ai-on-accent)",

    // Borders and inputs
    border: "var(--border)",
    input: "var(--input)",
    ring: "var(--ring)",

    // Charts
    "chart-neutral": "var(--chart-neutral)",
    "chart-neutral-strong": "var(--chart-neutral-strong)",
    "chart-1": "var(--chart-1)",
    "chart-2": "var(--chart-2)",
    "chart-3": "var(--chart-3)",
    "chart-4": "var(--chart-4)",
    "chart-5": "var(--chart-5)",
    "chart-6": "var(--chart-6)",
    "chart-7": "var(--chart-7)",
    "chart-8": "var(--chart-8)",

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
    "tabular-nums": '"Inter Variable", Inter, sans-serif',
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
    button: "var(--p-shadow-button)",
    buttonPrimary: "var(--p-shadow-button-primary)",
    buttonPrimaryCritical: "var(--p-shadow-button-primary-critical)",
    buttonInset: "var(--p-shadow-button-inset)",
    controlInset: "var(--p-shadow-control-inset)",
    controlKnob: "var(--p-shadow-control-knob)",
    input: "var(--p-shadow-input)",
    inputFocus: "var(--p-shadow-input-focus)",
    itemFocus: "var(--p-shadow-item-focus)",
    container: "var(--p-shadow-container)",
    popover: "var(--p-shadow-popover)",
    dialog: "var(--p-shadow-dialog)",
    toast: "var(--p-shadow-toast)",
    section: "var(--p-shadow-section)",
    level100: "var(--p-shadow-100)",
    level200: "var(--p-shadow-200)",
    gridPinned: "var(--p-shadow-grid-pinned)",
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
    fontCode: "var(--font-sans)",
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

/** Indisoftpro semantic tokens namespace (admin surfaces, control geometry, elevation). */
export const ispTokens = {
  surface: {
    bg: "var(--isp-bg)",
    card: "var(--isp-surface)",
    subdued: "var(--isp-surface-subdued)",
    hover: "var(--isp-surface-hover)",
    selected: "var(--isp-surface-selected)",
  },
  border: {
    default: "var(--isp-border)",
    hover: "var(--isp-border-hover)",
    focus: "var(--isp-border-focus)",
  },
  controlHeight: {
    sm: "var(--control-h-sm)", // 28px
    default: "var(--control-h-default)", // 36px
    lg: "var(--control-h-lg)", // 44px
  },
  radius: {
    control: "var(--isp-radius-control)", // 8px
    card: "var(--isp-radius-card)", // 16px
    frame: "var(--isp-radius-frame)", // 16px
    pill: "var(--radius-pill)",
  },
  shadow: {
    level100: "var(--isp-shadow-100)",
    level200: "var(--isp-shadow-200)",
    bevel: "var(--isp-shadow-bevel)",
    inset: "var(--isp-shadow-inset)",
    button: "var(--isp-shadow-button)",
    buttonPrimary: "var(--isp-shadow-button-primary)",
  },
} as const;

export type IspTokens = typeof ispTokens;

/** Helper to get a token value with fallback */
export function getToken<K extends keyof Tokens>(
  category: K,
  key: keyof Tokens[K],
): string {
  return tokens[category][key as keyof Tokens[K]] as string;
}
