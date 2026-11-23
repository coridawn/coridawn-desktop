"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Button } from "@indisoftpro/ui/components/ui/button";

export interface SuggestionsProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

export function Suggestions({
  children,
  className,
  ...props
}: SuggestionsProps) {
  return (
    <div
      data-slot="ai-suggestions"
      className={cn(
        "flex w-full items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar",
        className,
      )}
      role="group"
      aria-label="Suggested prompts"
      {...props}
    >
      {children}
    </div>
  );
}

export interface SuggestionProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
}

export function Suggestion({ children, className, ...props }: SuggestionProps) {
  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      className={cn(
        "shrink-0 rounded-full px-3 text-xs font-medium whitespace-nowrap",
        className,
      )}
      {...props}
    >
      {children}
    </Button>
  );
}
