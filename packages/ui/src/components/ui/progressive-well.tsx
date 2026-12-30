"use client";

import * as React from "react";
import { PlusIcon, XIcon } from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";

/**
 * Tinted Grouping Well (Polaris v2 progressive-disclosure container).
 * Outer subtle surface shift wraps a crisp elevated white inner card.
 */
export function FormWell({
  id,
  header,
  title,
  description,
  action,
  children,
  className,
  cardClassName,
}: {
  id?: string;
  header?: React.ReactNode;
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  cardClassName?: string;
}): React.ReactElement {
  const hasMetaHeader = Boolean(title || description || action);

  return (
    <section
      id={id}
      data-slot="form-well"
      className={cn(
        "flex flex-col gap-3 rounded-2xl bg-surface-secondary p-3.5",
        className,
      )}
    >
      {header ? (
        <div className="px-1.5">{header}</div>
      ) : hasMetaHeader ? (
        <div className="flex items-start justify-between gap-3 px-1.5">
          <div className="flex min-w-0 flex-col gap-0.5">
            {title ? (
              <h2 className="font-heading text-heading-sm font-semibold text-foreground">
                {title}
              </h2>
            ) : null}
            {description ? (
              <p className="text-caption text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}
      <div
        className={cn(
          "flex flex-col gap-4 rounded-xl bg-card p-card-pad shadow-100",
          cardClassName,
        )}
      >
        {children}
      </div>
    </section>
  );
}

/**
 * Progressive disclosure `+ Chip` for collapsing optional secondary fields.
 */
export function ProgressiveChip({
  label,
  onClick,
  active = false,
  onRemove,
  disabled = false,
  className,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  onRemove?: () => void;
  disabled?: boolean;
  className?: string;
}): React.ReactElement {
  if (active) {
    return (
      <span
        data-slot="progressive-chip"
        data-active="true"
        className={cn(
          "inline-flex h-control-sm items-center gap-1.5 rounded-full bg-surface-selected px-2.5 text-label text-foreground",
          className,
        )}
      >
        <span>{label}</span>
        {onRemove ? (
          <button
            type="button"
            onClick={onRemove}
            disabled={disabled}
            aria-label={`Remove ${label}`}
            className="rounded-full p-0.5 text-muted-foreground transition-colors duration-fast hover:bg-surface-hover hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
          >
            <XIcon className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </span>
    );
  }

  return (
    <button
      type="button"
      data-slot="progressive-chip"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex h-control-sm cursor-pointer items-center gap-1.5 rounded-full bg-surface-secondary px-3 text-label text-muted-foreground transition-colors duration-fast hover:bg-surface-selected hover:text-foreground disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
    >
      <PlusIcon className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

/**
 * Visual Segmented Choice Card Group (e.g. Stock / Service / Non-stock or Import platforms).
 */
export function ChoiceCardGroup({
  columns = 3,
  children,
  className,
  "aria-label": ariaLabel,
}: {
  columns?: 2 | 3 | 4;
  children: React.ReactNode;
  className?: string;
  "aria-label"?: string;
}): React.ReactElement {
  const gridClass =
    columns === 2
      ? "grid-cols-1 sm:grid-cols-2"
      : columns === 4
        ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
        : "grid-cols-1 sm:grid-cols-3";

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      data-slot="choice-card-group"
      className={cn("grid gap-2.5", gridClass, className)}
    >
      {children}
    </div>
  );
}

export function ChoiceCard({
  selected,
  onSelect,
  title,
  description,
  icon,
  media,
  disabled = false,
  className,
}: {
  selected: boolean;
  onSelect: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  media?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}): React.ReactElement {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      data-slot="choice-card"
      data-selected={selected ? "true" : "false"}
      className={cn(
        "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors duration-fast outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
        selected
          ? "border-primary bg-badge-info/25 text-foreground shadow-input-focus"
          : "border-border bg-card text-foreground hover:bg-surface-hover",
        className,
      )}
    >
      {media ? (
        <span
          aria-hidden="true"
          className="flex h-11 w-14 shrink-0 items-center justify-center"
        >
          {media}
        </span>
      ) : icon ? (
        <span
          aria-hidden="true"
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-fast",
            selected
              ? "bg-badge-info text-badge-info-foreground"
              : "bg-surface-secondary text-muted-foreground",
          )}
        >
          {icon}
        </span>
      ) : null}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-label font-medium text-foreground">
          {title}
        </span>
        {description ? (
          <span className="line-clamp-2 text-caption text-muted-foreground">
            {description}
          </span>
        ) : null}
      </span>
    </button>
  );
}
