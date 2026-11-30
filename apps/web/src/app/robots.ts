import type { MetadataRoute } from "next";
import { wwwUrl } from "@indisoftpro/config/urls";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const indexingEnabled = process.env.SITE_INDEXING === "on";
  if (!indexingEnabled) {
    return {
      rules: [
        {
          userAgent: "*",
          disallow: "/",
        },
      ],
    };
  }
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/"],
      },
    ],
    sitemap: wwwUrl("/sitemap.xml", process.env),
  };
}
