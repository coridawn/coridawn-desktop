import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@indisoftpro/ui", "@indisoftpro/i18n"],
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;
