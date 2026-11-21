"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import {
  companyHref as buildCompanyHref,
  stripCompanyPrefix,
} from "@indisoftpro/config/handles";

export {
  companyHref,
  extractCompanyHandleFromUrlOrReferer,
  isValidCompanyHandle,
  slugifyCompanyHandle,
  stripCompanyPrefix,
} from "@indisoftpro/config/handles";

export function useCompanyHandle(
  fallbackHandle?: string | null,
): string | null {
  const pathname = usePathname() ?? "/";
  const parsed = stripCompanyPrefix(pathname);
  return parsed.handle ?? fallbackHandle ?? null;
}

export function useCompanyPathname(): string {
  const pathname = usePathname() ?? "/";
  return stripCompanyPrefix(pathname).path;
}

export function useCompanyHref(fallbackHandle?: string | null) {
  const handle = useCompanyHandle(fallbackHandle);
  return React.useCallback(
    (path: string) => buildCompanyHref(handle, path),
    [handle],
  );
}
