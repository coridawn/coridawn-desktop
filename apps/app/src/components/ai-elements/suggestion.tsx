"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { SparklesIcon } from "@indisoftpro/ui/components/ui/icons";

export interface SuggestionsProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

export function Suggestions({ children, className, ...props }: SuggestionsProps) {
  return (
    <div
      className={cn("flex flex-wrap items-center gap-2", className)}
      role="group"
      aria-label="Suggested prompts"
      {...props}
    >
      {children}
    </div>
  );
}

export interface SuggestionProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
  icon?: React.ReactNode;
}

export function Suggestion({
  children,
  icon,
  className,
  ...props
}: SuggestionProps) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring cursor-pointer select-none",
        className,
      )}
      {...props}
    >
      {icon || <SparklesIcon className="size-3 text-muted-foreground" />}
      <span>{children}</span>
    </button>
  );
}
