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
 * PhoneInput per U15:
 * Standard 10-digit Indian mobile input with +91 country prefix.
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
      className={cn("flex items-center rounded-md border border-input bg-card shadow-xs/5 overflow-hidden", className)}
    >
      <div className="flex items-center px-2.5 text-xs font-semibold text-muted-foreground border-r border-border bg-tint select-none h-8 sm:h-8">
        +91
      </div>
      <Input
        value={phone}
        onChange={handleChange}
        disabled={disabled}
        placeholder={placeholder}
        type="tel"
        className="border-0 shadow-none focus-visible:ring-0 rounded-none sm:h-8 tabular-nums"
      />
    </div>
  );
}
