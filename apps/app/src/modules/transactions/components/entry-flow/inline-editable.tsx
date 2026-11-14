"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Input } from "@indisoftpro/ui/components/ui/input";

export interface InlineEditableProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  readOnly?: boolean;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
  "aria-label"?: string;
  autoFocus?: boolean;
  onBlur?: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

/**
 * InlineEditable — Document-first field that renders like high-fidelity plain text
 * until hover or focus, then reveals a subtle hairline underline and focus ring.
 * Looks completely natural on the printed invoice while remaining editable in place.
 */
export const InlineEditable = React.forwardRef<HTMLInputElement, InlineEditableProps>(
  function InlineEditable(
    {
      value,
      onChange,
      placeholder = "Type here...",
      readOnly = false,
      disabled = false,
      className,
      inputClassName,
      "aria-label": ariaLabel,
      autoFocus,
      onBlur,
      onKeyDown,
    },
    ref,
  ) {
    return (
      <div
        className={cn(
          "group relative inline-flex items-center min-w-[60px]",
          className,
        )}
      >
        <Input
          ref={ref}
          type="text"
          value={value}
          disabled={disabled}
          readOnly={readOnly}
          autoFocus={autoFocus}
          placeholder={placeholder}
          aria-label={ariaLabel}
          onBlur={onBlur}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          className={cn(
            "h-auto border-0 border-b border-transparent bg-transparent px-1 py-0.5 text-inherit font-inherit shadow-none transition-colors placeholder:text-muted-foreground/40",
            "hover:border-border/80 focus-visible:border-focus focus-visible:bg-background/80 focus-visible:ring-1 focus-visible:ring-focus rounded-xs",
            readOnly && "cursor-default border-transparent hover:border-transparent focus-visible:ring-0",
            disabled && "cursor-not-allowed opacity-50",
            inputClassName,
          )}
        />
      </div>
    );
  },
);
