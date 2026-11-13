/* eslint-disable indisoftpro/no-raw-design-tokens */
"use client";

import * as React from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@indisoftpro/ui/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { Calendar } from "@indisoftpro/ui/components/ui/calendar";
import { CalendarIcon, ChevronDownIcon, PlusIcon, XIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { formatInr } from "../../indian-states";
import { dueDateFrom } from "@indisoftpro/services/transactions/flows";

export interface DetailsGridProps {
  issueDate: string; // YYYY-MM-DD
  onIssueDateChange: (date: string) => void;
  dueDate: string; // YYYY-MM-DD
  onDueDateChange: (date: string) => void;
  creditDays: number;
  onCreditDaysChange: (days: number) => void;
  amountDue: string;
  reference: string;
  onReferenceChange: (ref: string) => void;
  poNumber: string;
  onPoNumberChange: (po: string) => void;
  transportDetails: {
    transporterId?: string;
    vehicleNo?: string;
    distanceKm?: string;
  };
  onTransportDetailsChange: (t: {
    transporterId?: string;
    vehicleNo?: string;
    distanceKm?: string;
  }) => void;
  className?: string;
}

export function DetailsGrid({
  issueDate,
  onIssueDateChange,
  dueDate,
  onDueDateChange,
  creditDays,
  onCreditDaysChange,
  amountDue,
  reference,
  onReferenceChange,
  poNumber,
  onPoNumberChange,
  transportDetails,
  onTransportDetailsChange,
  className,
}: DetailsGridProps) {
  const [_showRefChip, _setShowRefChip] = React.useState(Boolean(reference));
  const [showPoChip, setShowPoChip] = React.useState(Boolean(poNumber));
  const [showTransportChip, setShowTransportChip] = React.useState(
    Boolean(transportDetails.vehicleNo || transportDetails.transporterId),
  );

  const [issueCalendarOpen, setIssueCalendarOpen] = React.useState(false);
  const [dueCalendarOpen, setDueCalendarOpen] = React.useState(false);

  // Parse YYYY-MM-DD to DD/MM/YYYY for Indian display
  const formatDisplayDate = (isoStr: string) => {
    if (!isoStr) return "";
    const parts = isoStr.split("-");
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return isoStr;
  };

  // Quick date shortcuts: t (today), y (yesterday), +7, +30, eom
  const handleDateShortcut = (inputVal: string, isIssue: boolean) => {
    const trimmed = inputVal.trim().toLowerCase();
    const today = new Date();
    let target = new Date();

    if (trimmed === "t") {
      target = today;
    } else if (trimmed === "y") {
      target.setDate(today.getDate() - 1);
    } else if (trimmed === "+7") {
      target.setDate(today.getDate() + 7);
    } else if (trimmed === "+15") {
      target.setDate(today.getDate() + 15);
    } else if (trimmed === "+30") {
      target.setDate(today.getDate() + 30);
    } else if (trimmed === "eom") {
      target = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    } else {
      // Direct DD/MM/YYYY parse
      const match = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (match && match[1] && match[2] && match[3]) {
        const d = match[1].padStart(2, "0");
        const m = match[2].padStart(2, "0");
        const y = match[3];
        const iso = `${y}-${m}-${d}`;
        if (isIssue) onIssueDateChange(iso);
        else onDueDateChange(iso);
        return;
      }
      return;
    }

    const iso = target.toISOString().slice(0, 10);
    if (isIssue) {
      onIssueDateChange(iso);
      if (creditDays > 0) {
        const nextDue = dueDateFrom(iso, creditDays);
        if (nextDue) onDueDateChange(nextDue);
      }
    } else {
      onDueDateChange(iso);
    }
  };

  const handlePresetSelect = (days: number) => {
    onCreditDaysChange(days);
    const computedDue = dueDateFrom(issueDate, days);
    if (computedDue) {
      onDueDateChange(computedDue);
    }
  };

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 items-start">
        {/* Date of Issue */}
        <div className="flex flex-col gap-1 min-w-[130px]">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Date of Issue
          </span>
          <div className="flex h-9 min-w-[9.5em] items-center rounded-lg border border-slate-200 bg-white px-2 shadow-2xs hover:border-slate-300 focus-within:ring-1 focus-within:ring-blue-500">
            <input
              id="date-issue-input"
              type="text"
              defaultValue={formatDisplayDate(issueDate)}
              key={issueDate}
              onBlur={(e) => handleDateShortcut(e.target.value, true)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  handleDateShortcut((e.target as HTMLInputElement).value, true);
                }
              }}
              placeholder="DD/MM/YYYY"
              className="w-full bg-transparent tabular-nums text-xs text-zinc-900 outline-hidden"
            />
            <Popover open={issueCalendarOpen} onOpenChange={setIssueCalendarOpen}>
              <PopoverTrigger
                render={
                  <button
                    type="button"
                    className="p-1 text-zinc-400 hover:text-zinc-700 voucher-no-print"
                    aria-label="Pick issue date"
                  />
                }
              >
                <CalendarIcon className="size-3.5" />
              </PopoverTrigger>
              <PopoverContent align="start" className="w-auto p-0">
                <Calendar
                  mode="single"
                  selected={issueDate ? new Date(`${issueDate}T00:00:00`) : undefined}
                  onSelect={(d) => {
                    if (d) {
                      const iso = d.toISOString().slice(0, 10);
                      onIssueDateChange(iso);
                      if (creditDays > 0) {
                        const nextDue = dueDateFrom(iso, creditDays);
                        if (nextDue) onDueDateChange(nextDue);
                      }
                      setIssueCalendarOpen(false);
                    }
                  }}
                />
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {/* Due Date with Preset Chip strictly below/beside without wrapping */}
        <div className="flex flex-col gap-1 min-w-[140px]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Due Date
            </span>
          </div>

          <div className="flex h-9 min-w-[9.5em] items-center rounded-lg border border-slate-200 bg-white px-2 shadow-2xs hover:border-slate-300 focus-within:ring-1 focus-within:ring-blue-500">
            <input
              id="date-due-input"
              type="text"
              defaultValue={formatDisplayDate(dueDate)}
              key={dueDate}
              onBlur={(e) => handleDateShortcut(e.target.value, false)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  handleDateShortcut((e.target as HTMLInputElement).value, false);
                }
              }}
              placeholder="DD/MM/YYYY"
              className="w-full bg-transparent tabular-nums text-xs text-zinc-900 outline-hidden"
            />
            <Popover open={dueCalendarOpen} onOpenChange={setDueCalendarOpen}>
              <PopoverTrigger
                render={
                  <button
                    type="button"
                    className="p-1 text-zinc-400 hover:text-zinc-700 voucher-no-print"
                    aria-label="Pick due date"
                  />
                }
              >
                <CalendarIcon className="size-3.5" />
              </PopoverTrigger>
              <PopoverContent align="start" className="w-auto p-0">
                <Calendar
                  mode="single"
                  selected={dueDate ? new Date(`${dueDate}T00:00:00`) : undefined}
                  onSelect={(d) => {
                    if (d) {
                      onDueDateChange(d.toISOString().slice(0, 10));
                      setDueCalendarOpen(false);
                    }
                  }}
                />
              </PopoverContent>
            </Popover>
          </div>

          {/* Preset chip below the field without wrapping */}
          <div className="mt-0.5 flex items-center gap-1.5 voucher-no-print">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 hover:bg-slate-200"
                  />
                }
              >
                <span>
                  {creditDays === 0
                    ? "Due on receipt"
                    : creditDays === 15
                      ? "Net 15"
                      : creditDays === 30
                        ? "Net 30"
                        : creditDays === 45
                          ? "Net 45 (MSME)"
                          : creditDays === 60
                            ? "Net 60"
                            : `${creditDays} days`}
                </span>
                <ChevronDownIcon className="size-3 text-zinc-400" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem onClick={() => handlePresetSelect(0)}>
                  <span>Due on receipt</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handlePresetSelect(15)}>
                  <span>Net 15 days</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handlePresetSelect(30)}>
                  <span>Net 30 days</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handlePresetSelect(45)}>
                  <span>Net 45 days (MSME default)</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handlePresetSelect(60)}>
                  <span>Net 60 days</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* PO Number / Reference slots when active */}
        <div className="flex flex-col gap-1 min-w-0">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 whitespace-nowrap">
            Reference / PO
          </span>
          <input
            type="text"
            value={reference}
            onChange={(e) => onReferenceChange(e.target.value)}
            placeholder="e.g. PO-8492"
            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 tabular-nums text-xs text-zinc-900 shadow-2xs hover:border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
        </div>

        {/* Large Amount Due Stack */}
        <div className="flex flex-col items-start sm:items-end justify-start min-w-0">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 whitespace-nowrap">
            Amount Due
          </span>
          <span className="tabular-nums text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 truncate max-w-full">
            {formatInr(amountDue)}
          </span>
        </div>
      </div>

      {/* Progressive Disclosure Chips */}
      <div className="flex flex-wrap items-center gap-2 pt-1 voucher-no-print">
        {!showPoChip && (
          <button
            type="button"
            onClick={() => setShowPoChip(true)}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-[11px] font-medium text-zinc-600 hover:border-slate-400 hover:text-zinc-900 transition-colors"
          >
            <PlusIcon className="size-3" />
            <span>PO Number</span>
          </button>
        )}

        {showPoChip && (
          <div className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-zinc-800">
            <span className="text-[10px] font-semibold text-zinc-500">PO:</span>
            <input
              type="text"
              value={poNumber}
              onChange={(e) => onPoNumberChange(e.target.value)}
              placeholder="PO-0000"
              className="h-5 w-24 bg-transparent p-0 tabular-nums text-xs outline-hidden"
            />
            <button
              type="button"
              onClick={() => {
                onPoNumberChange("");
                setShowPoChip(false);
              }}
              className="text-zinc-400 hover:text-zinc-600"
            >
              <XIcon className="size-3" />
            </button>
          </div>
        )}

        {!showTransportChip && (
          <button
            type="button"
            onClick={() => setShowTransportChip(true)}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-[11px] font-medium text-zinc-600 hover:border-slate-400 hover:text-zinc-900 transition-colors"
          >
            <PlusIcon className="size-3" />
            <span>Transport / e-Way details</span>
          </button>
        )}

        {showTransportChip && (
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
            <input
              type="text"
              value={transportDetails.vehicleNo || ""}
              onChange={(e) =>
                onTransportDetailsChange({
                  ...transportDetails,
                  vehicleNo: e.target.value,
                })
              }
              placeholder="Vehicle No (e.g. MH12AB1234)"
              className="h-6 rounded border border-slate-200 bg-white px-1.5 tabular-nums text-xs"
            />
            <input
              type="text"
              value={transportDetails.distanceKm || ""}
              onChange={(e) =>
                onTransportDetailsChange({
                  ...transportDetails,
                  distanceKm: e.target.value,
                })
              }
              placeholder="Distance (km)"
              className="h-6 w-24 rounded border border-slate-200 bg-white px-1.5 tabular-nums text-xs"
            />
            <button
              type="button"
              onClick={() => {
                onTransportDetailsChange({});
                setShowTransportChip(false);
              }}
              className="text-zinc-400 hover:text-zinc-600"
            >
              <XIcon className="size-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
