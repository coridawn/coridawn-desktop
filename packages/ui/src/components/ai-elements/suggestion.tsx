"use client";

import type { ComponentProps } from "react";
import { useCallback } from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ScrollArea,
  ScrollBar,
} from "@indisoftpro/ui/components/ui/scroll-area";
import { cn } from "@indisoftpro/ui/lib/utils";

export type SuggestionsProps = ComponentProps<typeof ScrollArea>;

export const Suggestions = ({
  className,
  children,
  ...props
}: SuggestionsProps) => (
  <ScrollArea
    className="w-full overflow-x-auto whitespace-nowrap"
    aria-label="Suggested prompts"
    {...props}
  >
    <div
      className={cn(
        "flex w-max flex-nowrap items-center gap-1.5 pb-1",
        className,
      )}
    >
      {children}
    </div>
    <ScrollBar className="hidden" orientation="horizontal" />
  </ScrollArea>
);

export type SuggestionProps = Omit<ComponentProps<typeof Button>, "onClick"> & {
  suggestion: string;
  onClick?: (suggestion: string) => void;
};

export const Suggestion = ({
  suggestion,
  onClick,
  className,
  variant = "secondary",
  size = "sm",
  children,
  ...props
}: SuggestionProps) => {
  const handleClick = useCallback(() => {
    onClick?.(suggestion);
  }, [onClick, suggestion]);

  return (
    <Button
      className={cn(
        "shrink-0 cursor-pointer rounded-full px-3 text-xs",
        className,
      )}
      onClick={handleClick}
      size={size}
      type="button"
      variant={variant}
      {...props}
    >
      {children || suggestion}
    </Button>
  );
};
