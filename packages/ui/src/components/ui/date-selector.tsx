"use client";

import * as React from "react";
import { formatDate } from "@indisoftpro/i18n";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Calendar } from "@indisoftpro/ui/components/ui/calendar";
import {
  Popover,
  PopoverTrigger,
  PopoverPopup,
} from "@indisoftpro/ui/components/ui/popover";
import { CalendarIcon } from "@indisoftpro/ui/components/ui/icons";

export interface DateSelectorProps {
  value?: string;
  onChange?: (isoDate: string) => void;
  placeholder?: string;
  disabled?: boolean;
  size?: "sm" | "default" | "lg";
  id?: string;
  "aria-label"?: string;
  className?: string;
}

function isoToDisplay(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  return formatDate(iso);
}

function displayToIso(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const day = Number(dd);
  const month = Number(mm);
  const year = Number(yyyy);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900)
    return null;
  return `${yyyy}-${mm}-${dd}`;
}

export function DateSelector({
  value,
  onChange,
  placeholder = "dd/mm/yyyy",
  disabled,
  size = "default",
  id,
  "aria-label": ariaLabel,
  className,
}: DateSelectorProps) {
  const [prevValue, setPrevValue] = React.useState(value);
  const [text, setText] = React.useState(() => isoToDisplay(value));

  if (value !== prevValue) {
    setPrevValue(value);
    setText(isoToDisplay(value));
  }

  const selectedDate = React.useMemo(() => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
    const [y, m, d] = value.split("-").map(Number);
    return new Date(y!, m! - 1, d!);
  }, [value]);

  return (
    <div
      data-slot="date-selector"
      className={cn("inline-flex items-center gap-1", className)}
    >
      <Input
        id={id}
        aria-label={ariaLabel}
        size={size}
        value={text}
        disabled={disabled}
        placeholder={placeholder}
        className="w-32 tabular-nums"
        onChange={(e) => {
          const next = e.target.value;
          setText(next);
          const iso = displayToIso(next);
          if (iso) onChange?.(iso);
        }}
      />
      <Popover>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size={
                size === "sm" ? "icon-sm" : size === "lg" ? "icon-lg" : "icon"
              }
              disabled={disabled}
              aria-label="Choose date from calendar"
            >
              <CalendarIcon className="size-4" />
            </Button>
          }
        />
        <PopoverPopup align="start" className="p-2">
          <Calendar
            mode="single"
            selected={selectedDate}
            onSelect={(d) => {
              if (!d) return;
              const yyyy = String(d.getFullYear()).padStart(4, "0");
              const mm = String(d.getMonth() + 1).padStart(2, "0");
              const dd = String(d.getDate()).padStart(2, "0");
              const iso = `${yyyy}-${mm}-${dd}`;
              setText(formatDate(iso));
              onChange?.(iso);
            }}
          />
        </PopoverPopup>
      </Popover>
    </div>
  );
}
