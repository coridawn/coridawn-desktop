"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { PlusIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface DocumentDashedAddButtonProps {
  id?: string;
  label?: string;
  onClick: () => void;
  className?: string;
  dataTestId?: string;
}

export function DocumentDashedAddButton({
  id,
  label = "Add a Line",
  onClick,
  className,
  dataTestId,
}: DocumentDashedAddButtonProps) {
  return (
    <Button
      id={id}
      type="button"
      variant="ghost"
      data-testid={dataTestId}
      onClick={onClick}
      className={cn(
        "voucher-no-print h-(--control-h-default) w-full justify-center gap-2 rounded-control border border-dashed border-paper-border bg-paper-accent/30 text-label text-paper-foreground shadow-none transition-colors duration-150 hover:border-border-strong hover:bg-paper-accent hover:text-foreground active:scale-[0.99] motion-reduce:transition-none",
        className,
      )}
    >
      <PlusIcon className="size-4 text-paper-muted" />
      <span>{label}</span>
    </Button>
  );
}

export interface PolarisActionPillProps {
  id?: string;
  onClick: () => void;
  icon?: React.ReactNode;
  label?: React.ReactNode;
  children?: React.ReactNode;
  variant?: "link" | "ai" | "chip";
  className?: string;
  dataTestId?: string;
}

export function PolarisActionPill({
  id,
  onClick,
  icon,
  label,
  children,
  variant = "link",
  className,
  dataTestId,
}: PolarisActionPillProps) {
  return (
    <Button
      id={id}
      type="button"
      variant="ghost"
      size="xs"
      data-testid={dataTestId}
      onClick={onClick}
      className={cn(
        "voucher-no-print h-auto min-h-0 gap-1 border-0 shadow-none transition-colors duration-150 motion-reduce:transition-none",
        variant === "link" &&
          "rounded-control px-1.5 py-0.5 text-caption font-medium text-info-foreground hover:bg-paper-accent hover:underline",
        variant === "ai" &&
          "rounded-full border border-badge-ai-border bg-badge-ai px-2.5 py-0.5 text-badge text-badge-ai-foreground hover:bg-badge-ai/80",
        variant === "chip" &&
          "rounded-full border border-dashed border-paper-border bg-paper-accent/40 px-2.5 py-0.5 text-caption font-medium text-paper-muted hover:border-border-strong hover:bg-paper-accent hover:text-paper-foreground",
        className,
      )}
    >
      {icon}
      {label}
      {children}
    </Button>
  );
}
