"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupText,
  InputGroupInput,
} from "@indisoftpro/ui/components/ui/input-group";
import { SparklesIcon } from "@indisoftpro/ui/components/ui/icons";

export interface NumericInputProps {
  id?: string;
  name?: string;
  value?: string | null | undefined;
  onChange: (val: string | null) => void;
  placeholder?: string;
  suffix?: React.ReactNode;
  prefix?: React.ReactNode;
  isAi?: boolean;
  disabled?: boolean;
  className?: string;
  size?: "sm" | "default" | "lg";
}

export function NumericInput({
  id,
  name,
  value,
  onChange,
  placeholder = "0",
  suffix,
  prefix,
  isAi = false,
  disabled = false,
  className,
  size = "default",
}: NumericInputProps) {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw === "" || /^\d*\.?\d*$/.test(raw)) {
      onChange(raw === "" ? null : raw);
    }
  };

  return (
    <InputGroup
      className={cn(
        "w-full transition-colors duration-150",
        size === "sm" ? "h-7!" : size === "lg" ? "h-9!" : "h-8!",
        isAi && [
          "border-ai/60 bg-ai-surface/40 dark:bg-ai-surface/20",
          "focus-within:border-ai focus-within:ring-[3px] focus-within:ring-ai/20",
        ],
        className,
      )}
      data-size={size}
    >
      {prefix && (
        <InputGroupAddon
          align="inline-start"
          className="ps-2.5 text-muted-foreground select-none"
        >
          <InputGroupText className="font-sans text-xs">
            {prefix}
          </InputGroupText>
        </InputGroupAddon>
      )}

      <InputGroupInput
        id={id}
        name={name}
        type="text"
        inputMode="decimal"
        placeholder={placeholder}
        value={value ?? ""}
        onChange={handleChange}
        disabled={disabled}
        size={size}
        className={cn(
          "w-full bg-transparent font-sans tabular-nums text-foreground outline-none",
          "text-sm",
        )}
      />

      {(suffix || isAi) && (
        <InputGroupAddon
          align="inline-end"
          className="pe-2.5 select-none gap-1.5"
        >
          {suffix && (
            <span className="font-sans text-xs text-muted-foreground">
              {suffix}
            </span>
          )}
          {isAi && (
            <span
              className="flex items-center gap-1 rounded-full bg-ai/15 px-1.5 py-0.5 text-xs font-semibold text-ai"
              title="Auto-filled by AI"
            >
              <SparklesIcon className="size-2.5" />
              <span>AI</span>
            </span>
          )}
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}
