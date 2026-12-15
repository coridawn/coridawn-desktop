"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { DownloadIcon } from "@coridawn/ui/components/ui/icons";

export type ExportScope = "all" | "current" | "selected";
export type ExportFormat = "xlsx" | "csv";

export interface ExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  scopeOptions?: Array<{ value: ExportScope; label: string }>;
  defaultScope?: ExportScope;
  defaultFormat?: ExportFormat;
  onExport: (options: { scope: ExportScope; format: ExportFormat }) => void;
  disabled?: boolean;
}

export function ExportDialog({
  open,
  onOpenChange,
  title,
  description,
  scopeOptions = [{ value: "all", label: "All records" }],
  defaultScope = "all",
  defaultFormat = "xlsx",
  onExport,
  disabled = false,
}: ExportDialogProps) {
  const [scope, setScope] = React.useState<ExportScope>(defaultScope);
  const [format, setFormat] = React.useState<ExportFormat>(defaultFormat);

  React.useEffect(() => {
    if (open) {
      setScope(defaultScope);
      setFormat(defaultFormat);
    }
  }, [open, defaultScope, defaultFormat]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? (
            <DialogDescription>{description}</DialogDescription>
          ) : null}
        </DialogHeader>

        <DialogPanel className="flex flex-col gap-5">
          <div
            className="flex flex-col gap-2"
            role="radiogroup"
            aria-label="Export scope"
          >
            <span className="text-xs font-semibold text-foreground">
              Export scope
            </span>
            <div className="flex flex-col gap-1">
              {scopeOptions.map((option) => (
                <Button
                  key={option.value}
                  type="button"
                  size="sm"
                  variant={scope === option.value ? "secondary" : "tertiary"}
                  aria-pressed={scope === option.value}
                  onClick={() => setScope(option.value)}
                  className="justify-start"
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>

          <div
            className="flex flex-col gap-2"
            role="radiogroup"
            aria-label="File format"
          >
            <span className="text-xs font-semibold text-foreground">
              File format
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(["xlsx", "csv"] as const).map((value) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={format === value ? "secondary" : "tertiary"}
                  aria-pressed={format === value}
                  onClick={() => setFormat(value)}
                  className="justify-center"
                >
                  {value === "xlsx" ? "Excel workbook" : "CSV spreadsheet"}
                </Button>
              ))}
            </div>
          </div>
        </DialogPanel>

        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={disabled}
            onClick={() => {
              onExport({ scope, format });
              onOpenChange(false);
            }}
          >
            <DownloadIcon aria-hidden="true" />
            Export
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
