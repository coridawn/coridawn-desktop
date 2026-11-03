"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Input } from "@indisoftpro/ui/components/ui/input";

export interface PhoneInputProps {
  value?: string;
  onChange?: (val: string) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

/**
 * PhoneInput per U15 & Indisoftpro Admin Polaris redesign:
 * Standard 10-digit Indian mobile input with +91 country prefix.
 * 32px height on desktop (sm:h-8), 36px on touch (h-9).
 */
export function PhoneInput({
  value = "",
  onChange,
  disabled,
  placeholder = "98200 12345",
  className,
}: PhoneInputProps): React.ReactElement {
  const [localPhone, setLocalPhone] = React.useState<string | null>(null);
  const phone = localPhone ?? value;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Only allow numbers, max 10 digits
    const digits = e.target.value.replace(/\D/g, "").slice(0, 10);
    setLocalPhone(digits);
    onChange?.(digits);
  };

  return (
    <div
      data-slot="phone-input"
      className={cn(
        "flex items-center rounded-lg border border-border bg-card shadow-xs transition-colors hover:border-border-strong focus-within:border-interactive focus-within:ring-2 focus-within:ring-interactive/20 overflow-hidden sm:h-8 h-9",
        disabled && "opacity-64 pointer-events-none",
        className,
      )}
    >
      <div className="flex items-center px-2.5 text-xs font-semibold text-text-secondary border-r border-border bg-surface-secondary select-none h-full">
        +91
      </div>
      <Input
        value={phone}
        onChange={handleChange}
        disabled={disabled}
        placeholder={placeholder}
        type="tel"
        className="border-0 shadow-none focus-visible:ring-0 rounded-none sm:h-8 h-9 tabular-nums"
      />
    </div>
  );
}
