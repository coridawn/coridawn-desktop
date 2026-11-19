"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Popover,
  PopoverTrigger,
  PopoverPopup,
} from "@indisoftpro/ui/components/ui/popover";
import { Calendar } from "@indisoftpro/ui/components/ui/calendar";
import { CalendarIcon } from "@indisoftpro/ui/components/ui/icons";

export interface DateFieldProps {
  id?: string;
  name?: string;
  defaultValue?: string | Date;
  /** Date in ISO (yyyy-MM-dd) or dd/MM/yyyy format or Date object */
  value?: string | Date | null;
  onChange?: (val: string) => void;
  label?: string;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  required?: boolean;
  invalid?: boolean;
  minDate?: Date | string;
  maxDate?: Date | string;
  /** Alias for minDate (ISO yyyy-MM-dd or Date) */
  min?: Date | string;
  /** Alias for maxDate (ISO yyyy-MM-dd or Date) */
  max?: Date | string;
  className?: string;
}

/** Format a local Date to YYYY-MM-DD without UTC timezone shift (IST-safe). */
export function toIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Parse ISO (yyyy-MM-dd) or dd/MM/yyyy into a local noon Date (immune to DST/UTC midnight shifts). */
export function parseCalendarDate(
  input: string | Date | null | undefined,
): Date | undefined {
  if (!input) return undefined;
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return undefined;
    return new Date(
      input.getFullYear(),
      input.getMonth(),
      input.getDate(),
      12,
      0,
      0,
    );
  }
  const trimmed = input.trim();
  if (!trimmed) return undefined;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const d = new Date(y, m - 1, day, 12, 0, 0);
    if (
      d.getFullYear() === y &&
      d.getMonth() === m - 1 &&
      d.getDate() === day
    ) {
      return d;
    }
    return undefined;
  }

  const dmyMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    const d = new Date(y, m - 1, day, 12, 0, 0);
    if (
      d.getFullYear() === y &&
      d.getMonth() === m - 1 &&
      d.getDate() === day
    ) {
      return d;
    }
    return undefined;
  }

  return undefined;
}

/** Format a local Date to dd/MM/yyyy for display. */
export function toDisplayDate(d: Date): string {
  const day = String(d.getDate()).padStart(2, "0");
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const y = d.getFullYear();
  return `${day}/${m}/${y}`;
}

/** Auto-mask digits into dd/mm/yyyy while typing. */
function maskDmyInput(raw: string, prev: string): string {
  // Allow direct ISO paste (yyyy-MM-dd)
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return raw.trim();
  }
  // If user is deleting, don't force slashes back
  if (raw.length < prev.length) {
    return raw.replace(/[^\d/]/g, "").slice(0, 10);
  }
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * DateField per U8 & U15:
 * Typed dd/mm/yyyy entry with popover calendar, replacing native date input.
 * - Empty value renders no selected date (today is styled via `today` modifier only).
 * - Clicking today on an empty field selects today; clicking an already-selected date keeps it.
 * - Timezone-safe local calendar math (no UTC/IST off-by-one shifts).
 */
export function DateField({
  id,
  name,
  defaultValue,
  value: controlledValue,
  onChange,
  placeholder = "dd/mm/yyyy",
  ariaLabel,
  disabled,
  required,
  invalid,
  minDate,
  maxDate,
  min,
  max,
  className,
}: DateFieldProps): React.ReactElement {
  const [internalValue, setInternalValue] = React.useState<
    string | Date | null | undefined
  >(defaultValue);
  const value = controlledValue !== undefined ? controlledValue : internalValue;
  const [open, setOpen] = React.useState(false);

  const minBound = minDate ?? min;
  const maxBound = maxDate ?? max;

  const minIso = React.useMemo(() => {
    const d = parseCalendarDate(minBound);
    return d ? toIsoDateLocal(d) : undefined;
  }, [minBound]);

  const maxIso = React.useMemo(() => {
    const d = parseCalendarDate(maxBound);
    return d ? toIsoDateLocal(d) : undefined;
  }, [maxBound]);

  const parsedDate = React.useMemo(() => parseCalendarDate(value), [value]);

  const isoValue = React.useMemo(
    () => (parsedDate ? toIsoDateLocal(parsedDate) : ""),
    [parsedDate],
  );

  const displayValue = React.useMemo(
    () => (parsedDate ? toDisplayDate(parsedDate) : ""),
    [parsedDate],
  );

  const [localText, setLocalText] = React.useState<string | null>(null);
  const textValue = localText ?? displayValue;

  const isOutOfRange = React.useCallback(
    (iso: string): boolean => {
      if (minIso && iso < minIso) return true;
      if (maxIso && iso > maxIso) return true;
      return false;
    },
    [minIso, maxIso],
  );

  const commitIso = React.useCallback(
    (iso: string) => {
      setInternalValue(iso);
      onChange?.(iso);
      setLocalText(null);
    },
    [onChange],
  );

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw.trim() === "") {
      setLocalText(null);
      if (!required) {
        setInternalValue("");
        onChange?.("");
      } else {
        setLocalText("");
      }
      return;
    }

    const masked = maskDmyInput(raw, textValue);
    setLocalText(masked);

    const d = parseCalendarDate(masked);
    if (d) {
      const iso = toIsoDateLocal(d);
      if (!isOutOfRange(iso)) {
        commitIso(iso);
      }
    }
  };

  const handleBlur = () => {
    if (localText === null) return;
    const d = parseCalendarDate(localText);
    if (d) {
      const iso = toIsoDateLocal(d);
      if (!isOutOfRange(iso)) {
        commitIso(iso);
        return;
      }
    }
    // Revert invalid/partial text to last valid displayValue
    setLocalText(null);
  };

  const handleSelectDate = (date: Date | undefined) => {
    if (!date) {
      // Never silently deselect when clicking the already-selected date
      if (parsedDate) {
        setOpen(false);
      }
      return;
    }
    const iso = toIsoDateLocal(date);
    if (isOutOfRange(iso)) return;
    commitIso(iso);
    setOpen(false);
  };

  const handleSelectToday = () => {
    const todayIso = toIsoDateLocal(new Date());
    if (isOutOfRange(todayIso)) return;
    commitIso(todayIso);
    setOpen(false);
  };

  const handleClear = () => {
    if (required) return;
    commitIso("");
    setOpen(false);
  };

  const defaultMonth = React.useMemo(
    () => parsedDate ?? parseCalendarDate(minBound) ?? new Date(),
    [parsedDate, minBound],
  );

  const todayIso = toIsoDateLocal(new Date());
  const todayDisabled = isOutOfRange(todayIso);

  return (
    <div
      data-slot="date-field"
      className={cn("relative inline-flex items-center w-full", className)}
    >
      <div className="relative w-full">
        {name && <Input type="hidden" name={name} value={isoValue} />}
        <Input
          id={id}
          data-date=""
          aria-label={ariaLabel}
          aria-invalid={invalid || undefined}
          inputMode="numeric"
          value={textValue}
          onChange={handleTextChange}
          onBlur={handleBlur}
          placeholder={placeholder}
          disabled={disabled}
          className="pr-9 tabular-nums"
        />
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                disabled={disabled}
                aria-label="Open calendar"
                className="absolute right-1 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <CalendarIcon className="size-4" />
              </Button>
            }
          />
          <PopoverPopup
            align="end"
            side="bottom"
            sideOffset={6}
            className="p-2 bg-popover z-50"
          >
            <Calendar
              mode="single"
              required
              defaultMonth={defaultMonth}
              selected={parsedDate}
              onSelect={handleSelectDate}
              disabled={(d) => isOutOfRange(toIsoDateLocal(d))}
            />
            <div className="mt-1 flex items-center justify-between border-t border-border pt-1.5">
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={todayDisabled}
                onClick={handleSelectToday}
              >
                Today
              </Button>
              {!required && isoValue && (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={handleClear}
                >
                  Clear
                </Button>
              )}
            </div>
          </PopoverPopup>
        </Popover>
      </div>
    </div>
  );
}
