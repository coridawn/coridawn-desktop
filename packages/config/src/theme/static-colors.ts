/* eslint-disable indisoftpro/no-raw-design-tokens -- Single-source static hex fallbacks derived from globals.css */
/**
 * Static hex colour fallbacks for contexts that cannot resolve CSS custom properties
 * (HTML emails, standalone SVG favicons, third-party brand marks).
 *
 * Every value is derived directly from `packages/ui/src/styles/globals.css`.
 */
export const STATIC_COLORS = {
  white: "#ffffff",
  black: "#000000",

  // Stone (neutral warm gray-stone ramp)
  stone50: "#f7f7f3",
  stone100: "#f1f0e8",
  stone200: "#e6e5d6",
  stone300: "#d2d1c3",
  stone400: "#bebdb0",
  stone500: "#97978c",
  stone600: "#72726a",
  stone700: "#4f4f49",
  stone800: "#2f2f2b",
  stone900: "#11110f",
  stone950: "#090907",

  // Brand (lime)
  brand: "#79ae33", // --color-lime-500
  brandAccent: "#97d841", // --color-lime-400
  brandForeground: "#081001", // --color-lime-950

  // Primary / Interactive (sky)
  primary: "#071822", // --color-sky-900
  primaryHover: "#183749", // --color-sky-800
  primaryForeground: "#ffffff",

  // Status
  warningFg: "#6a561f", // --color-gold-700
  info: "#1e6ea0", // --color-azure-600
  success: "#357251", // --color-jade-600
  critical: "#b8352b", // --color-red-600

  // Email card shadow fallback
  emailCardShadow: "0 1px 3px #11110f0d",

  // Identicon default canvas (neutral stone-100 equivalent)
  identiconBg: "#f1f0e8",
} as const;

/** Official 4-colour Google brand mark palette (used in GoogleIcon). */
export const GOOGLE_BRAND_COLORS = {
  red: "#EA4335",
  yellow: "#FBBC05",
  blue: "#4285F4",
  green: "#34A853",
} as const;
