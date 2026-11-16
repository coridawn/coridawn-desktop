"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { ChevronDownIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface RailCardProps {
  id?: string;
  icon?: React.ReactNode | React.ComponentType<{ className?: string }>;
  title: string;
  statusText?: string;
  status?: React.ReactNode;
  defaultOpen?: boolean;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onToggle?: () => void;
  children: React.ReactNode;
  className?: string;
}

export function RailCard({
  id,
  icon,
  title,
  statusText,
  status,
  defaultOpen = true,
  isOpen: controlledIsOpen,
  onOpenChange,
  onToggle,
  children,
  className,
}: RailCardProps) {
  const [internalOpen, setInternalOpen] = React.useState(defaultOpen);
  const isControlled = controlledIsOpen !== undefined;
  const open = isControlled ? controlledIsOpen : internalOpen;

  const toggle = () => {
    if (onToggle) {
      onToggle();
    } else {
      const next = !open;
      if (!isControlled) setInternalOpen(next);
      onOpenChange?.(next);
    }
  };

  const renderIcon = () => {
    if (!icon) return null;
    if (React.isValidElement(icon)) return icon;
    const IconComp = icon as React.ComponentType<{ className?: string }>;
    return <IconComp className="size-4" />;
  };

  return (
    <section
      id={id}
      aria-label={title}
      className={cn(
        "rounded-card border-0 bg-card shadow-container transition-colors",
        className,
      )}
    >
      {/* 48px Card Header */}
      <Button
        type="button"
        variant="ghost"
        onClick={toggle}
        aria-expanded={open}
        className="flex h-12 w-full items-center justify-between px-4 text-left font-normal hover:bg-surface-hover rounded-none rounded-t-[var(--radius-card)]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {icon && (
            <span className="size-4 shrink-0 text-muted-foreground">
              {renderIcon()}
            </span>
          )}
          <span className="truncate text-xs font-semibold text-foreground">
            {title}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {status ? (
            status
          ) : statusText ? (
            <span className="text-caption font-medium text-muted-foreground">
              {statusText}
            </span>
          ) : null}
          <ChevronDownIcon
            className={cn(
              "size-3.5 text-muted-foreground transition-transform duration-200",
              open ? "rotate-0" : "-rotate-90",
            )}
          />
        </div>
      </Button>

      {/* Card Content with 56px Setting Rows */}
      {open && (
        <div className="border-t border-border p-4">
          {children}
        </div>
      )}
    </section>
  );
}

export interface SettingRowProps {
  label: string;
  helper?: string;
  description?: string;
  action?: React.ReactNode;
  control?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

export function SettingRow({
  label,
  helper,
  description,
  action,
  control,
  children,
  className,
}: SettingRowProps) {
  const subtext = helper || description;

  return (
    <div
      className={cn(
        "flex min-h-[56px] items-center justify-between gap-3 border-b border-border py-2.5 last:border-b-0",
        className,
      )}
    >
      <div className="flex flex-col gap-0.5 min-w-0 pr-2">
        <span className="text-xs font-medium text-foreground">
          {label}
        </span>
        {subtext && (
          <span className="text-caption text-muted-foreground">
            {subtext}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {control}
        {children}
        {action}
      </div>
    </div>
  );
}
