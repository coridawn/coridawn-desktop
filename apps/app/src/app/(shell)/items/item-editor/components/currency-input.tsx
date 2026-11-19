"use client";

import * as React from "react";
import { groupIndian } from "@indisoftpro/i18n";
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

function formatIndianCurrencyInput(raw: string | null | undefined): string {
  if (!raw) return "";
  const cleaned = raw.trim().replace(/[₹,\s]/g, "");
  if (!cleaned) return "";
  const match = /^(-?)(\d*)(?:\.(\d*))?$/.exec(cleaned);
  if (!match) return cleaned;
  const [, sign, intPart, fracPart] = match;
  const groupedInt = intPart ? groupIndian(intPart) : "0";
  return fracPart !== undefined
    ? `${sign}${groupedInt}.${fracPart}`
    : `${sign}${groupedInt}`;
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
  const [isFocused, setIsFocused] = React.useState(false);
  const [draft, setDraft] = React.useState(() =>
    (value ?? "").replace(/[₹,\s]/g, ""),
  );

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/[₹,\s]/g, "");
    // Allow empty, digits, and a single decimal point
    if (raw === "" || /^\d*\.?\d*$/.test(raw)) {
      setDraft(raw);
      onChange(raw === "" ? null : raw);
    }
  };

  return (
    <InputGroup
      className={cn(
        "w-full",
        isAi && [
          "border-ai/60 bg-ai-surface/40",
          "focus-within:border-ai focus-within:ring-ai/20",
        ],
        className,
      )}
      data-size={size}
    >
      <InputGroupAddon
        align="inline-start"
        className="ps-3 pe-1.5 text-muted-foreground select-none"
      >
        <InputGroupText className="font-sans font-medium text-label">
          ₹
        </InputGroupText>
      </InputGroupAddon>

      <InputGroupInput
        id={id}
        name={name}
        type="text"
        inputMode="decimal"
        placeholder={placeholder}
        value={isFocused ? draft : formatIndianCurrencyInput(value)}
        onFocus={() => {
          setIsFocused(true);
          setDraft((value ?? "").replace(/[₹,\s]/g, ""));
        }}
        onBlur={() => setIsFocused(false)}
        onChange={handleChange}
        disabled={disabled}
        autoFocus={autoFocus}
        size={size}
        className={cn(
          "w-full bg-transparent text-left tabular-nums text-foreground outline-none",
          "[&>input]:ps-0! [&>input]:pe-3!",
          "text-label",
        )}
      />

      {isAi && (
        <InputGroupAddon align="inline-end" className="pe-2">
          <span
            className="flex items-center gap-1 rounded-full bg-ai/15 px-1.5 py-0.5 text-xs font-semibold text-ai select-none"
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
