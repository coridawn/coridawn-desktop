"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import { PrinterIcon } from "@indisoftpro/ui/components/ui/icons";

export interface PrintTriggerButtonProps {
  label?: string;
  size?: "sm" | "md";
  variant?: "auto" | "primary" | "secondary" | "tertiary";
  className?: string;
  primaryCta?: boolean;
}

export function PrintTriggerButton({
  label = "Print document",
  size = "sm",
  variant = "primary",
  className,
  primaryCta = false,
}: PrintTriggerButtonProps) {
  return (
    <Button
      type="button"
      size={size}
      variant={variant}
      className={className}
      data-primary-cta={primaryCta ? "" : undefined}
      onClick={() => window.print()}
    >
      <PrinterIcon aria-hidden="true" className="mr-1.5 size-4" />
      {label}
    </Button>
  );
}
