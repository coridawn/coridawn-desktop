"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import { InfoIcon, XIcon } from "@indisoftpro/ui/components/ui/icons";
import { useState } from "react";

export function InfoBanner({
  children,
  action,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div
      className="flex flex-wrap items-center gap-3 rounded-card border-0 bg-card p-[var(--space-card-pad-sm)] text-label shadow-banner"
      role="status"
    >
      <InfoIcon aria-hidden="true" className="size-4 shrink-0 text-info" />
      <p className="min-w-[180px] flex-1 leading-relaxed text-foreground">
        {children}
      </p>
      <div className="flex items-center gap-1.5 max-sm:w-full max-sm:justify-between">
        {action}
        <Button
          aria-label="Dismiss"
          onClick={() => setOpen(false)}
          size="icon-xs"
          variant="ghost"
        >
          <XIcon aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
