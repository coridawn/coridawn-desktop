import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  pageExtensions:
    process.env.NODE_ENV === "production"
      ? ["tsx", "ts"]
      : ["qa.ts", "tsx", "ts"],
  env: {
    QA_SESSION_ROUTE_ENABLED:
      process.env.NODE_ENV !== "production" && process.env.QA_MODE === "1"
        ? "1"
        : "0",
  },
  transpilePackages: [
    "@indisoftpro/ui",
    "@indisoftpro/i18n",
    "@indisoftpro/identicon",
  ],
  poweredByHeader: false,
  reactStrictMode: true,
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
  },
  async rewrites() {
    if (process.env.NODE_ENV === "production" || process.env.QA_MODE !== "1") {
      return [];
    }
    return [
      {
        source: "/api/_qa/session",
        destination: "/api/qa-session",
      },
    ];
  },
};

export default nextConfig;
