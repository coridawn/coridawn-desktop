"use client";

import * as React from "react";
import { Calendar } from "@indisoftpro/ui/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { CalendarIcon } from "@indisoftpro/ui/components/ui/icons";

export interface DatePickerProps {
  value?: string; // ISO date string: YYYY-MM-DD
  onChange?: (date: string) => void;
  disabled?: boolean;
  placeholder?: string;
  id?: string;
}

function isoToDisplay(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function displayToIso(display: string): string | null {
  const parts = display.split(/[/.-]/);
  if (parts.length !== 3) return null;
  const d = parts[0]?.padStart(2, "0");
  const m = parts[1]?.padStart(2, "0");
  const y = parts[2];
  if (!d || !m || !y || y.length !== 4) return null;

  const numD = parseInt(d, 10);
  const numM = parseInt(m, 10);
  const numY = parseInt(y, 10);

  if (numM < 1 || numM > 12) return null;
  if (numD < 1 || numD > 31) return null;
  if (numY < 1900 || numY > 2100) return null;

  return `${y}-${m}-${d}`;
}

export function DatePicker({
  value,
  onChange,
  disabled,
  placeholder = "DD/MM/YYYY",
  id,
}: DatePickerProps) {
  const [userText, setUserText] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);

  const text = userText ?? isoToDisplay(value);

  const selectedDate = React.useMemo(() => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
    const [y, m, d] = value.split("-").map(Number);
    if (!y || !m || !d) return undefined;
    return new Date(y, m - 1, d);
  }, [value]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setUserText(raw);
    const parsed = displayToIso(raw);
    if (parsed && onChange) {
      onChange(parsed);
    }
  };

  const handleSelectDate = (date: Date | undefined) => {
    if (!date) return;
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    const iso = `${y}-${m}-${d}`;
    setUserText(null);
    if (onChange) {
      onChange(iso);
    }
    setOpen(false);
  };

  return (
    <div className="relative flex w-full items-center">
      <Input
        id={id}
        type="text"
        value={text}
        onChange={handleInputChange}
        placeholder={placeholder}
        disabled={disabled}
        maxLength={10}
        className="pe-10 tabular-nums text-sm"
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={disabled}
              className="absolute inset-e-1 size-6 text-muted-foreground hover:text-foreground"
              aria-label="Pick date from calendar"
            >
              <CalendarIcon className="size-4" />
            </Button>
          }
        />
        <PopoverContent align="end" className="p-3">
          <Calendar
            mode="single"
            selected={selectedDate}
            onSelect={handleSelectDate}
            defaultMonth={selectedDate || new Date(2026, 3, 1)}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
