"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  UploadIcon,
  PaperclipIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";

export interface FileDropProps {
  files?: File[];
  onFilesChange?: (files: File[]) => void;
  maxFiles?: number;
  accept?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * FileDrop per U15:
 * Clean drag-and-drop attachment slot for invoices, receipts, and e-way bills.
 */
export function FileDrop({
  files = [],
  onFilesChange,
  maxFiles = 5,
  accept = "image/*,.pdf",
  disabled,
  className,
}: FileDropProps): React.ReactElement {
  const [isDragOver, setIsDragOver] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (disabled || !onFilesChange) return;

    const droppedFiles = Array.from(e.dataTransfer.files);
    const combined = [...files, ...droppedFiles].slice(0, maxFiles);
    onFilesChange(combined);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || !onFilesChange) return;
    const selected = Array.from(e.target.files);
    const combined = [...files, ...selected].slice(0, maxFiles);
    onFilesChange(combined);
  };

  const handleRemove = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onFilesChange) return;
    onFilesChange(files.filter((_, i) => i !== idx));
  };

  return (
    <div
      data-slot="file-drop"
      className={cn("flex flex-col gap-2 w-full", className)}
    >
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={cn(
          "flex flex-col items-center justify-center p-6 rounded-lg border-2 border-dashed bg-card transition-colors cursor-pointer",
          isDragOver && "border-primary bg-primary/5",
          disabled && "opacity-60 cursor-not-allowed pointer-events-none",
        )}
      >
        <Input
          ref={fileInputRef}
          type="file"
          accept={accept}
          multiple={maxFiles > 1}
          onChange={handleFileSelect}
          className="hidden"
          disabled={disabled}
          unstyled
        />
        <div className="flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground mb-2">
          <UploadIcon className="size-4" />
        </div>
        <p className="text-sm font-medium text-foreground">
          Click to upload or drag and drop
        </p>
        <p className="text-xs text-muted-foreground mt-0.5">
          PDF, PNG, JPG up to 10MB
        </p>
      </div>

      {files.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {files.map((file, idx) => (
            <div
              key={idx}
              className="flex items-center gap-2 rounded-lg border border-2 border-dashed bg-tint/60 px-2.5 py-1 text-xs"
            >
              <PaperclipIcon className="size-3.5 text-muted-foreground" />
              <span className="font-medium truncate max-w-[140px]">
                {file.name}
              </span>
              <Button
                size="icon"
                variant="tertiary"
                onClick={(e) => handleRemove(idx, e)}
                aria-label={`Remove file ${file.name}`}
              >
                <XIcon className="size-3" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
