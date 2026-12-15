"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { EntityRouteProvider as UiEntityRouteProvider } from "@coridawn/ui/components/data-grid/components/EntityRouteContext";
import { useCompanyHref } from "@/lib/company-urls";
import { createCoridawnEntityResolver } from "@/lib/entity-routes";

export function EntityRouteProvider({
  companyHandle,
  children,
}: {
  companyHandle?: string | null;
  children: React.ReactNode;
}): React.ReactElement {
  const router = useRouter();
  const hrefFor = useCompanyHref(companyHandle);

  const value = React.useMemo(() => {
    const resolver = createCoridawnEntityResolver(hrefFor);
    return {
      ...resolver,
      onNavigate: (href: string) => {
        router.push(href);
      },
      onPrefetch: (href: string) => {
        router.prefetch(href);
      },
    };
  }, [hrefFor, router]);

  return (
    <UiEntityRouteProvider value={value}>{children}</UiEntityRouteProvider>
  );
}
