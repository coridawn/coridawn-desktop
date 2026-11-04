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

export interface CurrencyInputProps {
  id?: string;
  name?: string;
  value?: string | null | undefined;
  onChange: (val: string | null) => void;
  placeholder?: string;
  isAi?: boolean;
  disabled?: boolean;
  className?: string;
  size?: "sm" | "default" | "lg";
  autoFocus?: boolean;
}

export function CurrencyInput({
  id,
  name,
  value,
  onChange,
  placeholder = "0.00",
  isAi = false,
  disabled = false,
  className,
  size = "default",
  autoFocus = false,
}: CurrencyInputProps) {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    // Allow empty, digits, and a single decimal point
    if (raw === "" || /^\d*\.?\d*$/.test(raw)) {
      onChange(raw === "" ? null : raw);
    }
  };

  return (
    <InputGroup
      className={cn(
        "w-full transition-all duration-150",
        size === "sm" ? "h-7" : "h-9",
        isAi && [
          "border-[var(--ai)]/60 bg-[var(--ai-surface)]/40 dark:bg-[var(--ai-surface)]/20",
          "focus-within:border-[var(--ai)] focus-within:ring-[3px] focus-within:ring-[var(--ai)]/20",
        ],
        className,
      )}
      data-size={size}
    >
      <InputGroupAddon align="inline-start" className="ps-3 text-muted-foreground select-none">
        <InputGroupText className="font-sans font-medium text-xs sm:text-sm">
          ₹
        </InputGroupText>
      </InputGroupAddon>

      <InputGroupInput
        id={id}
        name={name}
        type="text"
        inputMode="decimal"
        placeholder={placeholder}
        value={value ?? ""}
        onChange={handleChange}
        disabled={disabled}
        autoFocus={autoFocus}
        size={size}
        className={cn(
          "w-full bg-transparent px-2 font-sans tabular-nums text-foreground outline-none",
          size === "sm" ? "text-xs" : "text-sm",
        )}
      />

      {isAi && (
        <InputGroupAddon align="inline-end" className="pe-2">
          <span
            className="flex items-center gap-1 rounded-full bg-[var(--ai)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ai)] select-none"
            title="Auto-filled by AI"
          >
            <SparklesIcon className="size-2.5" />
            <span>AI</span>
          </span>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}
