"use client";

import * as React from "react";
import { ChevronDownIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface RailCardProps {
  id?: string;
  icon?: React.ReactNode;
  title: string;
  statusText?: string;
  defaultOpen?: boolean;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
  className?: string;
}

export function RailCard({
  id,
  icon,
  title,
  statusText,
  defaultOpen = true,
  isOpen: controlledIsOpen,
  onOpenChange,
  children,
  className,
}: RailCardProps) {
  const [internalOpen, setInternalOpen] = React.useState(defaultOpen);
  const isControlled = controlledIsOpen !== undefined;
  const open = isControlled ? controlledIsOpen : internalOpen;

  const toggle = () => {
    const next = !open;
    if (!isControlled) setInternalOpen(next);
    onOpenChange?.(next);
  };

  return (
    <section
      id={id}
      aria-label={title}
      className={cn(
        "rounded-xl border border-slate-200/90 bg-white shadow-2xs transition-all dark:border-zinc-800 dark:bg-zinc-900/90",
        className,
      )}
    >
      {/* 48px Card Header */}
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex h-12 w-full items-center justify-between px-4 text-left transition-colors hover:bg-slate-50/70 dark:hover:bg-zinc-800/50"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {icon && (
            <span className="size-4 shrink-0 text-zinc-500 dark:text-zinc-400">
              {icon}
            </span>
          )}
          <span className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            {title}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {statusText && (
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              {statusText}
            </span>
          )}
          <ChevronDownIcon
            className={cn(
              "size-3.5 text-zinc-400 transition-transform duration-200",
              open ? "rotate-0" : "-rotate-90",
            )}
          />
        </div>
      </button>

      {/* Card Content with 56px Setting Rows */}
      {open && (
        <div className="border-t border-slate-100 p-4 dark:border-zinc-800/80">
          {children}
        </div>
      )}
    </section>
  );
}

export interface SettingRowProps {
  label: string;
  helper?: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

export function SettingRow({
  label,
  helper,
  action,
  children,
  className,
}: SettingRowProps) {
  return (
    <div
      className={cn(
        "flex min-h-[56px] items-center justify-between gap-3 border-b border-slate-100 py-2.5 last:border-b-0 dark:border-zinc-800/60",
        className,
      )}
    >
      <div className="flex flex-col gap-0.5 min-w-0 pr-2">
        <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
          {label}
        </span>
        {helper && (
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {helper}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {children}
        {action}
      </div>
    </div>
  );
}
