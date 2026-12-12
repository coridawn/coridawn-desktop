"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { UploadIcon, XIcon } from "@coridawn/ui/components/ui/icons";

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
  const [dragging, setDragging] = React.useState(false);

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
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        onKeyDown={(e) => {
          if (!disabled && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onClick={() => !disabled && inputRef.current?.click()}
        onDragEnter={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!disabled) handleSelect(e.dataTransfer.files);
        }}
        className={cn(
          "w-full min-h-36 flex flex-col items-center justify-center gap-2 rounded-card border border-dashed border-border bg-card px-4 py-5 text-center text-sm cursor-pointer transition-colors",
          dragging ? "bg-muted/70 border-primary" : "hover:bg-muted/40",
          disabled && "pointer-events-none opacity-50",
        )}
      >
        <div className="flex size-11 items-center justify-center rounded-full bg-surface-secondary text-foreground">
          <UploadIcon className="size-5" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="font-semibold text-foreground">
            {dragging ? "Drop file to upload" : label}
          </span>
          {helperText ? (
            <span className="text-xs text-muted-foreground">{helperText}</span>
          ) : null}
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
          className="mt-1"
        >
          Choose file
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
              className="flex items-center justify-between rounded-control border border-border bg-card px-3 py-2 text-xs"
            >
              <span className="truncate font-medium text-foreground">
                {file.name}
              </span>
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
