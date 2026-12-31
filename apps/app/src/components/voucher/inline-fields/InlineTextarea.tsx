"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { EditIcon, SparklesIcon } from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";

export interface InlineTextareaProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  textClassName?: string;
  valueClassName?: string;
  rows?: number;
  minRows?: number;
  maxRows?: number;
  aiFilled?: boolean;
  readOnly?: boolean;
  ariaLabel?: string;
  dataTestId?: string;
}

export function InlineTextarea({
  id,
  value,
  onChange,
  placeholder = "Click to add details…",
  className,
  textClassName = "text-body",
  valueClassName,
  rows,
  minRows,
  maxRows: _maxRows,
  aiFilled = false,
  readOnly = false,
  ariaLabel,
  dataTestId,
}: InlineTextareaProps) {
  const effectiveRows = rows ?? minRows ?? 2;
  const effectiveTextClass = cn(textClassName, valueClassName);
  const [isEditing, setIsEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);

  React.useEffect(() => {
    if (!isEditing) {
      setDraft(value);
    }
  }, [value, isEditing]);

  React.useEffect(() => {
    if (isEditing && textareaRef.current) {
      const el = textareaRef.current;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, [isEditing]);

  if (isEditing && !readOnly) {
    return (
      <div className={cn("relative w-full", className)}>
        <Textarea
          ref={textareaRef}
          id={id}
          data-testid={dataTestId}
          aria-label={
            value.trim()
              ? `${ariaLabel || placeholder}: ${value.trim()}`
              : ariaLabel || placeholder
          }
          rows={effectiveRows}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            onChange(e.target.value);
          }}
          onBlur={() => setIsEditing(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setDraft(value);
              setIsEditing(false);
            } else if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              setIsEditing(false);
            }
          }}
          placeholder={placeholder}
          className={cn(
            "w-full rounded-control bg-surface text-foreground -mx-2 -my-1",
            "[&_textarea]:min-h-0 [&_textarea]:resize-none [&_textarea]:bg-transparent [&_textarea]:text-inherit [&_textarea]:font-[inherit] [&_textarea]:leading-[inherit]",
            effectiveTextClass,
          )}
        />
      </div>
    );
  }

  return (
    <div className={cn("group/inline relative max-w-full", className)}>
      <Button
        id={id}
        type="button"
        variant="tertiary"
        data-testid={dataTestId}
        aria-label={
          value.trim()
            ? `${ariaLabel || placeholder}: ${value.trim()}`
            : ariaLabel || placeholder
        }
        disabled={readOnly}
        onClick={() => {
          if (!readOnly) setIsEditing(true);
        }}
        className={cn(
          "h-auto min-h-0 w-full items-start justify-start whitespace-pre-wrap text-left rounded-control border-0 bg-transparent px-2 py-1 -mx-2 -my-1 font-normal shadow-none transition-colors duration-150 motion-reduce:transition-none",
          "hover:bg-paper-accent/70 hover:ring-1 hover:ring-dashed hover:ring-border-strong",
          "focus-visible:bg-surface focus-visible:ring-1 focus-visible:ring-focus",
          effectiveTextClass,
          aiFilled && "bg-badge-ai/25 ring-1 ring-badge-ai-border/80",
        )}
      >
        <span className="flex w-full items-start justify-between gap-2 text-left">
          <span
            data-print-empty={!value ? "true" : undefined}
            className={cn(
              "min-w-0 flex-1 whitespace-pre-wrap wrap-break-word",
              value ? "text-paper-foreground" : "text-paper-muted",
            )}
          >
            {value || placeholder}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 pt-0.5 voucher-no-print">
            {aiFilled && (
              <Badge variant="ai-light" radius="full">
                <SparklesIcon className="size-3" />
                <span>AI</span>
              </Badge>
            )}
            {!readOnly && (
              <EditIcon
                aria-hidden="true"
                className="size-3.5 text-paper-muted opacity-0 transition-opacity duration-150 group-hover/inline:opacity-80"
              />
            )}
          </span>
        </span>
      </Button>
    </div>
  );
}
