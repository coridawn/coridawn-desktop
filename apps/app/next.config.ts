import type { NextConfig } from "next";
import { buildSecurityHeaders } from "@coridawn/config/http";

const securityHeaders = buildSecurityHeaders("app", process.env);
const lowMemoryBuild =
  process.env.SKIP_NEXT_TYPECHECK === "1" || process.env.RENDER === "true";
const parsedBuildCpus = Number(process.env.NEXT_BUILD_CPUS);
const buildCpus =
  Number.isFinite(parsedBuildCpus) && parsedBuildCpus > 0
    ? parsedBuildCpus
    : lowMemoryBuild
      ? 2
      : undefined;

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
    "@coridawn/ui",
    "@coridawn/i18n",
    "@coridawn/identicon",
    "@coridawn/validation",
  ],
  serverExternalPackages: [
    "@google/adk",
    "exceljs",
    "unzipper",
    "pdf-parse",
    "pdfjs-dist",
    "pgsql-parser",
    "@pgsql/parser",
    "libpg-query",
  ],
  outputFileTracingIncludes: {
    "/**": [
      "../../packages/services/node_modules/pgsql-parser/**",
      "../../node_modules/.pnpm/pgsql-parser*/node_modules/pgsql-parser/**",
      "../../node_modules/.pnpm/libpg-query*/node_modules/libpg-query/**",
    ],
  },
  poweredByHeader: false,
  reactStrictMode: true,
  productionBrowserSourceMaps: false,
  typescript: {
    ignoreBuildErrors: process.env.SKIP_NEXT_TYPECHECK === "1",
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        source: "/api/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-cache, no-store, max-age=0, must-revalidate",
          },
        ],
      },
      {
        source: "/s",
        headers: [
          {
            key: "Permissions-Policy",
            value: "camera=(self), geolocation=(), microphone=()",
          },
          {
            key: "Referrer-Policy",
            value: "no-referrer",
          },
        ],
      },
      {
        source: "/s/:path*",
        headers: [
          {
            key: "Permissions-Policy",
            value: "camera=(self), geolocation=(), microphone=()",
          },
          {
            key: "Referrer-Policy",
            value: "no-referrer",
          },
        ],
      },
    ];
  },
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
    serverSourceMaps: false,
    preloadEntriesOnStart: false,
    webpackMemoryOptimizations: true,
    ...(buildCpus !== undefined
      ? {
          cpus: buildCpus,
          staticGenerationMaxConcurrency: Math.min(buildCpus, 2),
        }
      : {}),
    ...(lowMemoryBuild ? { memoryBasedWorkersCount: false } : {}),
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
