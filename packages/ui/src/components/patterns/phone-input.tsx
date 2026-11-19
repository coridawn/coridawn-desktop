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
 * Uses the shared 36px field height and standard field radius.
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
      data-slot="input-control"
      className={cn(
        "flex items-center rounded-control border-0 bg-surface shadow-input transition-shadow duration-[var(--duration-fast)] hover:shadow-input-strong focus-within:shadow-input-focus overflow-hidden h-[var(--control-h-default)]",
        disabled &&
          "bg-surface-subdued text-text-disabled shadow-input-disabled pointer-events-none",
        className,
      )}
    >
      <div className="flex items-center px-2.5 text-label font-semibold text-text-secondary border-r border-border bg-surface-secondary select-none h-full">
        +91
      </div>
      <Input
        unstyled
        value={phone}
        onChange={handleChange}
        disabled={disabled}
        placeholder={placeholder}
        type="tel"
        className="flex-1 h-full tabular-nums"
      />
    </div>
  );
}
