"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@coridawn/ui/components/ui/input-group";
import type {
  ControlSize,
  ControlVariant,
} from "@coridawn/ui/lib/control-styles";

export interface AdornedInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    "prefix" | "size"
  > {
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  trailingAddon?: React.ReactNode;
  caption?: React.ReactNode;
  error?: string;
  size?: ControlSize;
  variant?: ControlVariant;
  invalid?: boolean;
  ai?: boolean;
  inputClassName?: string;
}

/**
 * Composable adorned input using Coridawn `InputGroup` tokens:
 * supports leading `prefix`, trailing `suffix`, flush interactive `trailingAddon`,
 * and an optional subtle `caption` underneath (e.g. unit conversion hint).
 */
export function AdornedInput({
  prefix,
  suffix,
  trailingAddon,
  caption,
  error,
  size = "md",
  variant = "default",
  invalid,
  ai,
  className,
  inputClassName,
  ...props
}: AdornedInputProps) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <InputGroup
        ai={ai}
        invalid={invalid ?? Boolean(error)}
        size={size}
        variant={variant}
      >
        {prefix !== undefined && prefix !== null && (
          <InputGroupAddon align="inline-start">
            {typeof prefix === "string" ? (
              <InputGroupText className="text-xs text-muted-foreground">
                {prefix}
              </InputGroupText>
            ) : (
              prefix
            )}
          </InputGroupAddon>
        )}
        <InputGroupInput
          className={cn("min-w-0", inputClassName)}
          {...props}
        />
        {suffix !== undefined && suffix !== null && (
          <InputGroupAddon align="inline-end">
            {typeof suffix === "string" ? (
              <InputGroupText className="text-xs text-muted-foreground">
                {suffix}
              </InputGroupText>
            ) : (
              suffix
            )}
          </InputGroupAddon>
        )}
        {trailingAddon !== undefined && trailingAddon !== null && (
          <InputGroupAddon align="inline-end" className="pr-1">
            {trailingAddon}
          </InputGroupAddon>
        )}
      </InputGroup>
      {caption && !error && (
        <p className="text-xs text-muted-foreground tabular-nums">{caption}</p>
      )}
      {error && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
