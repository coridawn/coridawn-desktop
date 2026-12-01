import { STATIC_COLORS } from "@indisoftpro/config/theme/static-colors";

export const dynamic = "force-static";

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">
  <rect width="32" height="32" rx="8" fill="${STATIC_COLORS.primary}"/>
  <path d="M8.5 11.5C8.5 10.12 9.62 9 11 9h10c1.38 0 2.5 1.12 2.5 2.5v9c0 1.38-1.12 2.5-2.5 2.5H11c-1.38 0-2.5-1.12-2.5-2.5v-9Z" stroke="${STATIC_COLORS.primaryForeground}" stroke-width="2"/>
  <path d="M18.5 16h5" stroke="${STATIC_COLORS.brandAccent}" stroke-width="2" stroke-linecap="round"/>
  <circle cx="19" cy="16" r="1.25" fill="${STATIC_COLORS.brandAccent}"/>
</svg>`;

export function GET() {
  return new Response(ICON_SVG, {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
