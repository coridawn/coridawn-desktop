import { STATIC_COLORS } from "@coridawn/config/theme/static-colors";

export const dynamic = "force-static";

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">
  <rect width="32" height="32" rx="8" fill="${STATIC_COLORS.primary}"/>
  <path d="M15.4 15.2C13.6 10.6 8.2 6.8 4.4 8.2C2.2 9 2.4 12.6 4.8 14.8C7.6 17.4 12 16.8 15.4 15.2Z" fill="${STATIC_COLORS.primaryForeground}" fill-opacity="0.95"/>
  <path d="M16.6 15.2C18.4 10.6 23.8 6.8 27.6 8.2C29.8 9 29.6 12.6 27.2 14.8C24.4 17.4 20 16.8 16.6 15.2Z" fill="${STATIC_COLORS.primaryForeground}" fill-opacity="0.95"/>
  <path d="M15.2 16.4C12.4 16.9 7.8 18 6.4 21.2C5.4 23.5 7.4 25.4 9.8 24.4C12.6 23.2 14.4 20 15.2 16.4Z" fill="${STATIC_COLORS.brandAccent}" fill-opacity="0.9"/>
  <path d="M16.8 16.4C19.6 16.9 24.2 18 25.6 21.2C26.6 23.5 24.6 25.4 22.2 24.4C19.4 23.2 17.6 20 16.8 16.4Z" fill="${STATIC_COLORS.brandAccent}" fill-opacity="0.9"/>
  <rect x="15.1" y="10.8" width="1.8" height="12.4" rx="0.9" fill="${STATIC_COLORS.primaryForeground}"/>
  <path d="M15.5 11.2L13 7.6M16.5 11.2L19 7.6" stroke="${STATIC_COLORS.primaryForeground}" stroke-width="1.2" stroke-linecap="round"/>
</svg>`;

export function GET() {
  return new Response(ICON_SVG, {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
