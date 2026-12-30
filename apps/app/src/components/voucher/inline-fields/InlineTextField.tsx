"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { EditIcon, SparklesIcon } from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";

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
      <div
        className={cn(
          "relative inline-flex items-center",
          fullWidth && "w-full",
          className,
        )}
      >
        <Input
          ref={inputRef}
          id={id}
          data-testid={dataTestId}
          aria-label={
            (ariaLabel || placeholder) && (value || placeholder)
              ? `${ariaLabel || placeholder}: ${value || placeholder}`
              : ariaLabel || placeholder
          }
          aria-invalid={hasError}
          type="text"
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
            "flex w-full items-center gap-1.5 rounded-control bg-surface text-foreground",
            align === "right" && "[&_[data-slot=input]]:text-right",
            align === "center" && "[&_[data-slot=input]]:text-center",
            mono && "tabular-nums",
            effectiveTextClass,
            inputClassName,
            hasError && "ring-destructive",
          )}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "group/inline relative flex flex-col max-w-full",
        className,
      )}
    >
      <Button
        id={id}
        type="button"
        variant="tertiary"
        data-testid={dataTestId}
        aria-label={
          (ariaLabel || placeholder) && (value || placeholder)
            ? `${ariaLabel || placeholder}: ${value || placeholder}`
            : ariaLabel || placeholder
        }
        disabled={readOnly}
        onClick={() => {
          if (!readOnly) setIsEditing(true);
        }}
        className={cn(
          "h-auto min-h-0 rounded-control border-0 bg-transparent px-2 py-0.5 font-normal",
          fullWidth && "w-full",
          noWrap ? "whitespace-nowrap" : "whitespace-normal",
          alignClass,
          mono && "tabular-nums",
          effectiveTextClass,
          aiFilled && "bg-badge-ai/25 ring-1 ring-badge-ai-border/80",
          hasError && "ring-1 ring-destructive bg-badge-critical/20",
        )}
      >
        <span
          className={cn("inline-flex min-w-0 items-center gap-1.5", alignClass)}
        >
          {prefix}
          <span
            data-print-empty={!value ? "true" : undefined}
            className={cn(
              "min-w-0",
              noWrap ? "whitespace-nowrap" : "wrap-break-word",
              value ? "text-paper-foreground" : "text-paper-muted font-normal",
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
