"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Button } from "@indisoftpro/ui/components/ui/button";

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
}

export function Suggestion({
  children,
  className,
  ...props
}: SuggestionProps) {
  return (
    <Button
      type="button"
      size="xs"
      variant="secondary"
      className={cn(
        "h-7 rounded-full px-3 text-xs font-medium",
        className,
      )}
      {...props}
    >
      {children}
    </Button>
  );
}
