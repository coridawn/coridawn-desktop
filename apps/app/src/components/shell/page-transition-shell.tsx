"use client";

import * as React from "react";
import { usePathname } from "next/navigation";

export function PageTransitionShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() ?? "/";

  return (
    <div
      key={pathname}
      data-slot="page-transition-content"
      className="page-content-enter min-h-full"
    >
      {children}
    </div>
  );
}
