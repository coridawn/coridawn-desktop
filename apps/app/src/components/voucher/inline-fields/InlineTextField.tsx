"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { EditIcon, SparklesIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface InlineTextFieldProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onCommit?: (value: string) => void;
  placeholder?: string;
  className?: string;
  textClassName?: string;
  valueClassName?: string;
  inputClassName?: string;
  align?: "left" | "right" | "center";
  mono?: boolean;
  showEditIcon?: boolean;
  aiFilled?: boolean;
  readOnly?: boolean;
  ariaLabel?: string;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  dataTestId?: string;
  error?: string;
  invalid?: boolean;
  noWrap?: boolean;
  fullWidth?: boolean;
}

export function InlineTextField({
  id,
  value,
  onChange,
  onCommit,
  placeholder = "Click to edit",
  className,
  textClassName = "text-body",
  valueClassName,
  inputClassName,
  align = "left",
  mono = false,
  showEditIcon = true,
  aiFilled = false,
  readOnly = false,
  ariaLabel,
  prefix,
  suffix,
  onKeyDown,
  dataTestId,
  error,
  invalid = false,
  noWrap = false,
  fullWidth = true,
}: InlineTextFieldProps) {
  const effectiveTextClass = cn(textClassName, valueClassName);
  const hasError = invalid || Boolean(error);
  const [isEditing, setIsEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (!isEditing) {
      setDraft(value);
    }
  }, [value, isEditing]);

  React.useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const commit = React.useCallback(
    (nextVal: string) => {
      setIsEditing(false);
      if (nextVal !== value) {
        onChange(nextVal);
      }
      onCommit?.(nextVal);
    },
    [onChange, onCommit, value],
  );

  const cancel = React.useCallback(() => {
    setDraft(value);
    setIsEditing(false);
  }, [value]);

  const alignClass =
    align === "right"
      ? "text-right justify-end"
      : align === "center"
        ? "text-center justify-center"
        : "text-left justify-start";

  if (isEditing && !readOnly) {
    return (
      <div className={cn("relative inline-flex items-center", fullWidth && "w-full", className)}>
        <Input
          ref={inputRef}
          id={id}
          data-testid={dataTestId}
          aria-label={ariaLabel || placeholder}
          aria-invalid={hasError}
          type="text"
          unstyled
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            onChange(e.target.value);
          }}
          onBlur={() => commit(draft)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit(draft);
            } else if (e.key === "Escape") {
              e.preventDefault();
              cancel();
            }
            onKeyDown?.(e);
          }}
          placeholder={placeholder}
          className={cn(
            "flex w-full items-center gap-1.5 rounded-control bg-surface px-2 py-1 text-foreground ring-1 ring-focus shadow-(--p-shadow-input-focus) transition-colors duration-150 motion-reduce:transition-none",
            "[&_[data-slot=input]]:p-0 [&_[data-slot=input]]:h-auto [&_[data-slot=input]]:bg-transparent [&_[data-slot=input]]:text-inherit [&_[data-slot=input]]:font-[inherit] [&_[data-slot=input]]:leading-[inherit]",
            align === "right" && "[&_[data-slot=input]]:text-right",
            align === "center" && "[&_[data-slot=input]]:text-center",
            mono && "font-mono tabular-nums",
            effectiveTextClass,
            inputClassName,
            hasError && "ring-destructive",
          )}
        />
      </div>
    );
  }

  return (
    <div className={cn("group/inline relative flex flex-col max-w-full", className)}>
      <Button
        id={id}
        type="button"
        variant="ghost"
        data-testid={dataTestId}
        aria-label={ariaLabel || placeholder}
        disabled={readOnly}
        onClick={() => {
          if (!readOnly) setIsEditing(true);
        }}
        className={cn(
          "h-auto min-h-0 rounded-control border-0 bg-transparent px-2 py-0.5 font-normal shadow-none transition-colors duration-150 motion-reduce:transition-none",
          fullWidth && "w-full",
          noWrap ? "whitespace-nowrap" : "whitespace-normal",
          "hover:bg-paper-accent/70 hover:ring-1 hover:ring-dashed hover:ring-border-strong",
          "focus-visible:bg-surface focus-visible:ring-1 focus-visible:ring-focus",
          alignClass,
          mono && "font-mono tabular-nums",
          effectiveTextClass,
          aiFilled && "bg-badge-ai/25 ring-1 ring-badge-ai-border/80",
          hasError && "ring-1 ring-destructive bg-badge-critical/20",
        )}
      >
        <span className={cn("inline-flex min-w-0 items-center gap-1.5", alignClass)}>
          {prefix}
          <span
            className={cn(
              "min-w-0",
              noWrap ? "whitespace-nowrap" : "wrap-break-word",
              value ? "text-paper-foreground" : "text-paper-muted italic font-normal",
            )}
          >
            {value || placeholder}
          </span>
          {suffix}
          {aiFilled && (
            <Badge
              variant="ai-light"
              radius="full"
              className="voucher-no-print shrink-0"
            >
              <SparklesIcon className="size-3" />
              <span>AI</span>
            </Badge>
          )}
          {showEditIcon && !readOnly && (
            <EditIcon
              aria-hidden="true"
              className="voucher-no-print size-3.5 shrink-0 text-paper-muted opacity-0 transition-opacity duration-150 group-hover/inline:opacity-80"
            />
          )}
        </span>
      </Button>
      {error && (
        <span className="mt-0.5 text-caption font-medium text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}
