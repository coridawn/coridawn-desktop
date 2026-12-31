"use client";

import * as React from "react";
import { usePathname } from "next/navigation";

export function PageTransitionShell({
  children,
  fillHeight = false,
}: {
  children: React.ReactNode;
  fillHeight?: boolean;
}) {
  const pathname = usePathname() ?? "/";

  return (
    <div
      key={pathname}
      data-slot="page-transition-content"
      className={
        fillHeight
          ? "page-content-enter flex h-full min-h-0 flex-1 flex-col overflow-hidden"
          : "page-content-enter min-h-full"
      }
    >
      {children}
    </div>
  );
}
