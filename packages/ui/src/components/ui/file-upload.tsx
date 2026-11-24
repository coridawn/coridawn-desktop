"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { PaperclipIcon, XIcon } from "@indisoftpro/ui/components/ui/icons";

export interface FileUploadProps {
  accept?: string;
  maxSizeBytes?: number;
  multiple?: boolean;
  disabled?: boolean;
  onFilesChange?: (files: File[]) => void;
  label?: string;
  helperText?: string;
  className?: string;
}

export function FileUpload({
  accept,
  maxSizeBytes = 10 * 1024 * 1024,
  multiple = false,
  disabled = false,
  onFilesChange,
  label = "Choose a file or drag it here",
  helperText,
  className,
}: FileUploadProps) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [files, setFiles] = React.useState<File[]>([]);
  const [error, setError] = React.useState<string | null>(null);

  const handleSelect = (incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return;
    setError(null);
    const list = Array.from(incoming);
    const oversized = list.find((f) => f.size > maxSizeBytes);
    if (oversized) {
      setError(`File "${oversized.name}" exceeds maximum allowed size.`);
      return;
    }
    const next = multiple ? [...files, ...list] : [list[0]!];
    setFiles(next);
    onFilesChange?.(next);
  };

  const removeFile = (index: number) => {
    const next = files.filter((_, i) => i !== index);
    setFiles(next);
    onFilesChange?.(next);
  };

  return (
    <div
      data-slot="file-upload"
      className={cn("w-full flex flex-col gap-2", className)}
    >
      <div
        onClick={() => !disabled && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (!disabled) handleSelect(e.dataTransfer.files);
        }}
        className={cn(
          "w-full flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2.5 text-sm transition-colors hover:bg-muted/40 cursor-pointer",
          disabled && "pointer-events-none opacity-50",
        )}
      >
        <div className="flex items-center gap-2">
          <PaperclipIcon
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="flex flex-col">
            <span className="font-medium text-foreground">{label}</span>
            {helperText ? (
              <span className="text-xs text-muted-foreground">
                {helperText}
              </span>
            ) : null}
          </div>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={disabled}
          aria-label={`Browse: ${label}`}
          onClick={(e) => {
            e.stopPropagation();
            if (!disabled) inputRef.current?.click();
          }}
        >
          Browse
        </Button>
        <Input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only absolute left-0"
          onChange={(e) => handleSelect(e.target.files)}
        />
      </div>

      {error ? (
        <p role="alert" className="text-xs text-destructive-foreground">
          {error}
        </p>
      ) : null}

      {files.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {files.map((file, idx) => (
            <li
              key={`${file.name}-${idx}`}
              className="flex items-center justify-between rounded-md border border-border bg-card px-2.5 py-1 text-xs"
            >
              <span className="truncate text-foreground">{file.name}</span>
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                aria-label={`Remove ${file.name}`}
                onClick={() => removeFile(idx)}
              >
                <XIcon className="size-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
