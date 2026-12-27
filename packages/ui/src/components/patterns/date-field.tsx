"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Input } from "@coridawn/ui/components/ui/input";
import { Button } from "@coridawn/ui/components/ui/button";
import { Popover, PopoverPopup } from "@coridawn/ui/components/ui/popover";
import { Calendar } from "@coridawn/ui/components/ui/calendar";
import {
  CalendarIcon,
  WarningCircleIcon,
} from "@coridawn/ui/components/ui/icons";
import type {
  ControlSize,
  ControlVariant,
} from "@coridawn/ui/lib/control-styles";
import {
  formatViewMonth,
  isDateAllowed,
  parseCalendarDate,
  parseViewMonth,
  toDisplayDate,
  toIsoDateLocal,
  toLongDisplayDate,
  type DateRuleInput,
  type WeekdayRuleInput,
} from "@coridawn/ui/lib/date-rules";

export interface DateFieldPreset {
  label: string;
  getDate: () => string;
}

export type DateAutocompleteField =
  | "on"
  | "off"
  | "bday"
  | "bday-day"
  | "bday-month"
  | "bday-year"
  | "cc-expiry"
  | "cc-expiry-month"
  | "cc-expiry-year";

export interface DateFieldProps {
  id?: string;
  name?: string;
  defaultValue?: string | Date;
  /** Date in ISO (yyyy-MM-dd) or dd/MM/yyyy format or Date object */
  value?: string | Date | null;
  onChange?: (val: string) => void;
  onInput?: (val: string) => void;
  onInvalid?: (reason: string) => void;
  onFocus?: React.FocusEventHandler<HTMLInputElement>;
  onBlur?: React.FocusEventHandler<HTMLInputElement>;
  label?: React.ReactNode;
  labelAccessibilityVisibility?: "visible" | "exclusive";
  details?: React.ReactNode;
  error?: React.ReactNode;
  placeholder?: string;
  ariaLabel?: string;
  autoComplete?: DateAutocompleteField | (string & {});
  size?: ControlSize;
  variant?: ControlVariant;
  /**
   * - `"dmy"`: dd/MM/yyyy (Indian ERP default)
   * - `"polaris"`: "September 15, 2026" on blur, "2026-09-15" segmented editing on focus
   * - `"iso"`: YYYY-MM-DD always
   */
  displayFormat?: "dmy" | "polaris" | "iso";
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  invalid?: boolean;
  ai?: boolean;
  presets?: DateFieldPreset[];
  /** Polaris 2.0 date rule: allowed dates/ranges */
  allow?: DateRuleInput;
  /** Polaris 2.0 date rule: disallowed dates/ranges */
  disallow?: DateRuleInput;
  /** Polaris 2.0 date rule: allowed weekdays */
  allowDays?: WeekdayRuleInput;
  /** Polaris 2.0 date rule: disallowed weekdays */
  disallowDays?: WeekdayRuleInput;
  /** Controlled displayed calendar month in YYYY-MM */
  view?: string;
  /** Initial displayed calendar month in YYYY-MM */
  defaultView?: string;
  onViewChange?: (view: string) => void;
  visibleMonths?: "auto" | "1" | "2" | 1 | 2;
  minDate?: Date | string;
  maxDate?: Date | string;
  /** Alias for minDate (ISO yyyy-MM-dd or Date) */
  min?: Date | string;
  /** Alias for maxDate (ISO yyyy-MM-dd or Date) */
  max?: Date | string;
  className?: string;
}

export { toIsoDateLocal, parseCalendarDate, toDisplayDate };

function maskDateInput(
  raw: string,
  prev: string,
  format: "dmy" | "polaris" | "iso",
): string {
  const trimmed = raw.trim();
  if (/^(today|yesterday|tomorrow)$/i.test(trimmed)) return trimmed;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  if (format === "iso" || format === "polaris") {
    if (raw.length < prev.length) {
      return raw.replace(/[^\d-]/g, "").slice(0, 10);
    }
    const digits = raw.replace(/\D/g, "").slice(0, 8);
    if (digits.length <= 4) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
  }

  if (raw.length < prev.length) {
    return raw.replace(/[^\d/]/g, "").slice(0, 10);
  }
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * DateField — Polaris 2.0 compliant date input where clicking anywhere on the
 * field focuses edit mode and opens the calendar popover, with a decorative
 * leading calendar indicator, `allow`/`disallow`/`allowDays`/`disallowDays`
 * rules, keyboard ArrowUp/Down segment stepping, label/details/error slots,
 * and full dd/MM/yyyy ERP support.
 */
export function DateField({
  id,
  name,
  defaultValue,
  value: controlledValue,
  onChange,
  onInput,
  onInvalid,
  onFocus,
  onBlur,
  label,
  labelAccessibilityVisibility = "visible",
  details,
  error,
  placeholder,
  ariaLabel,
  autoComplete = "on",
  size = "md",
  variant = "default",
  displayFormat = "dmy",
  disabled,
  readOnly,
  required,
  invalid,
  ai,
  presets,
  allow,
  disallow,
  allowDays,
  disallowDays,
  view: controlledView,
  defaultView,
  onViewChange,
  visibleMonths = "auto",
  minDate,
  maxDate,
  min,
  max,
  className,
}: DateFieldProps): React.ReactElement {
  const generatedId = React.useId();
  const fieldId = id ?? generatedId;
  const detailsId = details ? `${fieldId}-details` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;

  const [internalValue, setInternalValue] = React.useState<
    string | Date | null | undefined
  >(defaultValue);
  const value = controlledValue !== undefined ? controlledValue : internalValue;
  const [open, setOpen] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const fieldWrapperRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const ruleOptions = React.useMemo(
    () => ({
      allow,
      disallow,
      allowDays,
      disallowDays,
      minDate,
      maxDate,
      min,
      max,
    }),
    [allow, disallow, allowDays, disallowDays, minDate, maxDate, min, max],
  );

  const parsedDate = React.useMemo(() => parseCalendarDate(value), [value]);

  const isoValue = React.useMemo(
    () => (parsedDate ? toIsoDateLocal(parsedDate) : ""),
    [parsedDate],
  );

  const formattedDisplay = React.useMemo(() => {
    if (!parsedDate) return "";
    if (displayFormat === "iso") return toIsoDateLocal(parsedDate);
    if (displayFormat === "polaris") {
      return focused
        ? toIsoDateLocal(parsedDate)
        : toLongDisplayDate(parsedDate);
    }
    return toDisplayDate(parsedDate);
  }, [parsedDate, displayFormat, focused]);

  const [localText, setLocalText] = React.useState<string | null>(null);
  const textValue = localText ?? formattedDisplay;

  const resolvedPlaceholder =
    placeholder ??
    (displayFormat === "polaris" || displayFormat === "iso"
      ? "YYYY-MM-DD"
      : "dd/mm/yyyy");

  const defaultMonth = React.useMemo(
    () =>
      parseViewMonth(controlledView) ??
      parseViewMonth(defaultView) ??
      parsedDate ??
      parseCalendarDate(minDate ?? min) ??
      new Date(),
    [controlledView, defaultView, parsedDate, minDate, min],
  );

  const [internalMonth, setInternalMonth] = React.useState<Date>(defaultMonth);
  const activeMonth = React.useMemo(
    () => parseViewMonth(controlledView) ?? internalMonth,
    [controlledView, internalMonth],
  );

  const handleMonthChange = React.useCallback(
    (next: Date) => {
      setInternalMonth(next);
      onViewChange?.(formatViewMonth(next));
    },
    [onViewChange],
  );

  const isDisallowed = React.useCallback(
    (iso: string) => !isDateAllowed(iso, ruleOptions),
    [ruleOptions],
  );

  const commitIso = React.useCallback(
    (iso: string) => {
      if (controlledValue === undefined) {
        setInternalValue(iso);
      }
      onChange?.(iso);
      setLocalText(null);
      const d = parseCalendarDate(iso);
      if (d) {
        handleMonthChange(new Date(d.getFullYear(), d.getMonth(), 1, 12));
      }
    },
    [controlledValue, onChange, handleMonthChange],
  );

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    onInput?.(raw);

    if (raw.trim() === "") {
      setLocalText(null);
      if (!required) {
        if (controlledValue === undefined) setInternalValue("");
        onChange?.("");
      } else {
        setLocalText("");
      }
      return;
    }

    const masked = maskDateInput(raw, textValue, displayFormat);
    setLocalText(masked);

    const d = parseCalendarDate(masked);
    if (d) {
      const iso = toIsoDateLocal(d);
      if (isDisallowed(iso)) {
        onInvalid?.(`Date ${iso} is outside allowed dates`);
      } else {
        commitIso(iso);
      }
    }
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocused(true);
    if (displayFormat === "polaris" && parsedDate && localText === null) {
      // Switch to editable YYYY-MM-DD and highlight day segment on focus (Polaris UX)
      const iso = toIsoDateLocal(parsedDate);
      setLocalText(iso);
      requestAnimationFrame(() => {
        try {
          e.target.setSelectionRange(8, 10);
        } catch {
          // ignore
        }
      });
    }
    onFocus?.(e);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocused(false);
    if (localText !== null) {
      const d = parseCalendarDate(localText);
      if (d) {
        const iso = toIsoDateLocal(d);
        if (isDisallowed(iso)) {
          onInvalid?.(`Date ${iso} is outside allowed dates`);
        } else {
          commitIso(iso);
          onBlur?.(e);
          return;
        }
      } else if (localText.trim() !== "") {
        onInvalid?.(`Invalid date format: "${localText}"`);
      }
      setLocalText(null);
    }
    onBlur?.(e);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (readOnly || disabled) return;
    if (e.key === "ArrowDown" && e.altKey) {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const base = parsedDate ?? new Date();
      const delta = e.key === "ArrowUp" ? 1 : -1;
      const cursor = e.currentTarget.selectionStart ?? 10;
      const next = new Date(
        base.getFullYear(),
        base.getMonth(),
        base.getDate(),
        12,
      );
      if (displayFormat === "iso" || displayFormat === "polaris") {
        if (cursor <= 4) next.setFullYear(next.getFullYear() + delta);
        else if (cursor <= 7) next.setMonth(next.getMonth() + delta);
        else next.setDate(next.getDate() + delta);
      } else {
        if (cursor <= 2) next.setDate(next.getDate() + delta);
        else if (cursor <= 5) next.setMonth(next.getMonth() + delta);
        else next.setFullYear(next.getFullYear() + delta);
      }
      const nextIso = toIsoDateLocal(next);
      if (!isDisallowed(nextIso)) {
        e.preventDefault();
        commitIso(nextIso);
      }
    }
  };

  const handleSelectDate = (date: Date | undefined) => {
    if (!date) {
      if (parsedDate) setOpen(false);
      return;
    }
    const iso = toIsoDateLocal(date);
    if (isDisallowed(iso)) {
      onInvalid?.(`Date ${iso} is outside allowed dates`);
      return;
    }
    commitIso(iso);
    setOpen(false);
  };

  const handleSelectToday = () => {
    const todayIso = toIsoDateLocal(new Date());
    if (isDisallowed(todayIso)) {
      onInvalid?.("Today is outside allowed dates");
      return;
    }
    commitIso(todayIso);
    setOpen(false);
  };

  const handleClear = () => {
    if (required) return;
    commitIso("");
    setOpen(false);
  };

  const handlePopoverOpenChange: NonNullable<
    React.ComponentProps<typeof Popover>["onOpenChange"]
  > = (next, eventDetails) => {
    if (disabled || readOnly) return;
    if (!next && eventDetails?.reason === "outside-press") {
      const target = eventDetails.event?.target as Node | null;
      if (target && fieldWrapperRef.current?.contains(target)) {
        eventDetails.cancel();
        return;
      }
    }
    setOpen(next);
  };

  const todayIso = toIsoDateLocal(new Date());
  const todayDisabled = isDisallowed(todayIso);
  const isInvalid = Boolean(invalid || error);
  const monthCount = visibleMonths === "2" || visibleMonths === 2 ? 2 : 1;

  return (
    <div
      data-slot="date-field"
      className={cn("flex w-full flex-col gap-1.5", className)}
    >
      {label !== undefined && (
        <label
          htmlFor={fieldId}
          className={cn(
            "text-sm font-medium text-foreground",
            labelAccessibilityVisibility === "exclusive" && "sr-only",
          )}
        >
          <span>{label}</span>
          {required && (
            <span className="ms-0.5 text-destructive" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}

      <Popover open={open} onOpenChange={handlePopoverOpenChange}>
        <div
          ref={fieldWrapperRef}
          onClick={(e) => {
            if (disabled || readOnly) return;
            if (!e.currentTarget.contains(e.target as Node)) return;
            inputRef.current?.focus();
            setOpen(true);
          }}
          className="relative w-full"
        >
          {name && (
            <Input
              type="hidden"
              unstyled
              className="hidden"
              name={name}
              value={isoValue}
            />
          )}
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute start-2.5 top-1/2 z-10 -translate-y-1/2 text-muted-foreground",
              disabled && "opacity-50",
            )}
          >
            <CalendarIcon />
          </span>
          <Input
            ref={inputRef}
            id={fieldId}
            data-date=""
            role="combobox"
            aria-label={ariaLabel}
            aria-describedby={
              [detailsId, errorId].filter(Boolean).join(" ") || undefined
            }
            aria-haspopup="dialog"
            aria-expanded={!disabled && !readOnly ? open : undefined}
            autoComplete={autoComplete}
            ai={ai}
            invalid={isInvalid}
            inputMode="numeric"
            value={textValue}
            onChange={handleTextChange}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            placeholder={resolvedPlaceholder}
            disabled={disabled}
            readOnly={readOnly}
            required={required}
            size={size}
            variant={variant}
            className="ps-6 tabular-nums"
          />
        </div>
        <PopoverPopup
          anchor={fieldWrapperRef}
          initialFocus={false}
          finalFocus={(closeType) =>
            closeType === "keyboard" ? inputRef.current : false
          }
          align="start"
          side="bottom"
          sideOffset={6}
          className="w-auto max-w-none p-3"
        >
          {presets && presets.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1 border-b border-border pb-2">
              {presets.map((preset) => (
                <Button
                  key={preset.label}
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const nextIso = preset.getDate();
                    if (!isDisallowed(nextIso)) {
                      commitIso(nextIso);
                      setOpen(false);
                    }
                  }}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          )}
          <Calendar
            mode="single"
            required
            month={activeMonth}
            onMonthChange={handleMonthChange}
            numberOfMonths={monthCount}
            selected={parsedDate}
            onSelect={handleSelectDate}
            disabled={(d) => isDisallowed(toIsoDateLocal(d))}
          />
          <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              disabled={todayDisabled}
              onClick={handleSelectToday}
            >
              Today
            </Button>
            {!required && isoValue && (
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                onClick={handleClear}
              >
                Clear
              </Button>
            )}
          </div>
        </PopoverPopup>
      </Popover>

      {error ? (
        <p
          id={errorId}
          role="alert"
          className="flex items-center gap-1.5 text-xs font-medium text-destructive"
        >
          <WarningCircleIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : details ? (
        <p id={detailsId} className="text-xs text-muted-foreground">
          {details}
        </p>
      ) : null}
    </div>
  );
}
