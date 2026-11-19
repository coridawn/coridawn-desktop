"use client";

import * as React from "react";
import { formatIsoToDdMmYyyy, parseNaturalDate } from "./indian-states";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Calendar } from "@indisoftpro/ui/components/ui/calendar";
import { CalendarIcon } from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface DatePreset {
  label: string;
  daysOffset?: number;
  endOfMonth?: boolean;
}

export interface DatePickerProps {
  value: string; // ISO date YYYY-MM-DD
  onChange: (isoDate: string) => void;
  placeholder?: string;
  disabled?: boolean;
  presets?: DatePreset[];
  className?: string;
  id?: string;
  "aria-label"?: string;
}

function getPresetDate(baseIso: string, preset: DatePreset): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(baseIso)
    ? new Date(baseIso + "T00:00:00Z")
    : new Date();

  if (preset.endOfMonth) {
    const end = new Date(
      Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0),
    );
    return end.toISOString().split("T")[0]!;
  }

  const offsetDays = preset.daysOffset ?? 0;
  base.setUTCDate(base.getUTCDate() + offsetDays);
  return base.toISOString().split("T")[0]!;
}

export function DatePicker({
  value,
  onChange,
  placeholder = "dd/mm/yyyy",
  disabled = false,
  presets = [
    { label: "Today", daysOffset: 0 },
    { label: "Net 15", daysOffset: 15 },
    { label: "Net 30", daysOffset: 30 },
    { label: "Month end", endOfMonth: true },
  ],
  className,
  id,
  "aria-label": ariaLabel,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState(() => formatIsoToDdMmYyyy(value));
  const [prevValue, setPrevValue] = React.useState(value);

  if (value !== prevValue) {
    setPrevValue(value);
    setText(formatIsoToDdMmYyyy(value));
  }

  const selectedDate = React.useMemo(() => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
    const [y, m, d] = value.split("-").map(Number);
    return new Date(y!, m! - 1, d!);
  }, [value]);

  const handleInputChange = (raw: string) => {
    setText(raw);
    const parsed = parseNaturalDate(raw);
    if (parsed) {
      onChange(parsed);
    }
  };

  const handleSelectCalendar = (d: Date | undefined) => {
    if (!d) return;
    const yyyy = String(d.getFullYear()).padStart(4, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const iso = `${yyyy}-${mm}-${dd}`;
    setText(formatIsoToDdMmYyyy(iso));
    onChange(iso);
    setOpen(false);
  };

  const handlePresetClick = (preset: DatePreset) => {
    const targetIso = getPresetDate(value, preset);
    setText(formatIsoToDdMmYyyy(targetIso));
    onChange(targetIso);
    setOpen(false);
  };

  return (
    <div
      data-slot="date-picker"
      className={cn("inline-flex items-center gap-1", className)}
    >
      <Input
        size="sm"
        id={id}
        type="text"
        value={text}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={ariaLabel}
        onChange={(e) => handleInputChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            const parsed = parseNaturalDate(text);
            if (parsed) {
              setText(formatIsoToDdMmYyyy(parsed));
              onChange(parsed);
              setOpen(false);
            }
          }
        }}
        className="w-28 tabular-nums border-border/80 bg-background"
      />

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              disabled={disabled}
              className="size-8 shrink-0 text-muted-foreground hover:text-foreground"
              aria-label="Choose date from calendar"
            >
              <CalendarIcon className="size-3.5" />
            </Button>
          }
        />
        <PopoverPopup align="start" className="w-auto p-3 shadow-md z-50">
          {presets.length > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-1 border-b border-border/50 pb-2">
              {presets.map((preset) => (
                <Button
                  key={preset.label}
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => handlePresetClick(preset)}
                  className="h-6 px-2 text-caption"
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          )}

          <Calendar
            mode="single"
            selected={selectedDate}
            onSelect={handleSelectCalendar}
            className="rounded-md"
          />
        </PopoverPopup>
      </Popover>
    </div>
  );
}
