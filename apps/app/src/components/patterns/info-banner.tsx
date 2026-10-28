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
      className="flex items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm"
      role="status"
    >
      <InfoIcon aria-hidden="true" className="size-4 shrink-0" />
      <p className="flex-1">{children}</p>
      {action}
      <Button
        aria-label="Dismiss"
        onClick={() => setOpen(false)}
        size="icon-sm"
        variant="ghost"
      >
        <XIcon aria-hidden="true" />
      </Button>
    </div>
  );
}
