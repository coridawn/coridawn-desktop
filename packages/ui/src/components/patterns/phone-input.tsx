"use client";

import * as React from "react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@indisoftpro/ui/components/ui/input-group";
import type { ControlSize, ControlVariant } from "@indisoftpro/ui/lib/control-styles";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface PhoneInputProps {
  id?: string;
  name?: string;
  value?: string;
  onChange?: (val: string) => void;
  disabled?: boolean;
  readOnly?: boolean;
  invalid?: boolean;
  ai?: boolean;
  size?: ControlSize;
  variant?: ControlVariant;
  placeholder?: string;
  "aria-label"?: string;
  className?: string;
}

function normalizeIndianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length > 10 && digits.startsWith("91")) {
    return digits.slice(2, 12);
  }
  if (digits.length > 10 && digits.startsWith("0")) {
    return digits.slice(1, 11);
  }
  return digits.slice(0, 10);
}

/**
 * Standard 10-digit Indian mobile input with +91 country prefix,
 * composing Tier 1 InputGroup.
 */
export function PhoneInput({
  id,
  name,
  value,
  onChange,
  disabled,
  readOnly,
  invalid,
  ai,
  size = "md",
  variant = "default",
  placeholder = "98200 12345",
  "aria-label": ariaLabel = "Phone number",
  className,
}: PhoneInputProps): React.ReactElement {
  const [uncontrolled, setUncontrolled] = React.useState("");
  const isControlled = value !== undefined;
  const phone = isControlled ? value : uncontrolled;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = normalizeIndianPhone(e.target.value);
    if (!isControlled) {
      setUncontrolled(digits);
    }
    onChange?.(digits);
  };

  return (
    <InputGroup
      ai={ai}
      className={cn("overflow-hidden", className)}
      invalid={invalid}
      size={size}
      variant={variant}
    >
      <InputGroupAddon
        align="inline-start"
        className="h-full border-e border-border bg-surface-secondary pe-2.5"
      >
        <InputGroupText className="font-semibold text-text-secondary">
          +91
        </InputGroupText>
      </InputGroupAddon>
      <InputGroupInput
        aria-label={ariaLabel}
        className="tabular-nums"
        disabled={disabled}
        id={id}
        inputMode="tel"
        name={name}
        onChange={handleChange}
        placeholder={placeholder}
        readOnly={readOnly}
        type="tel"
        value={phone}
      />
    </InputGroup>
  );
}
