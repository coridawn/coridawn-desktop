"use client";

import * as React from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@indisoftpro/ui/components/ui/sheet";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { SlidersIcon, CheckIcon } from "@indisoftpro/ui/components/ui/icons";
import type { TemplateDefinition } from "./schema";

export interface TemplateEditorSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  template: TemplateDefinition;
  onTemplateUpdated: (updated: TemplateDefinition) => void;
}

export function TemplateEditorSheet({
  open,
  onOpenChange,
  template,
  onTemplateUpdated,
}: TemplateEditorSheetProps) {
  const [current, setCurrent] = React.useState<TemplateDefinition>(template);

  React.useEffect(() => {
    setCurrent(template);
  }, [template]);

  const handleUpdate = (patch: Partial<TemplateDefinition>) => {
    const next = { ...current, ...patch };
    setCurrent(next);
    onTemplateUpdated(next);
  };

  const handleToggleColumn = (colId: string) => {
    const updatedCols = current.columns.map((c) =>
      c.id === colId ? { ...c, visible: !c.visible } : c,
    );
    handleUpdate({ columns: updatedCols });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-[360px] sm:w-[420px] overflow-y-auto p-5 space-y-5"
      >
        <SheetHeader className="pb-2 border-b border-border/70">
          <div className="flex items-center gap-2">
            <SlidersIcon className="size-4.5 text-primary" />
            <SheetTitle className="text-base font-semibold">
              Customize Template Style
            </SheetTitle>
          </div>
          <p className="text-xs text-muted-foreground">
            Shopify-style live document layout and section settings.
          </p>
        </SheetHeader>

        {/* 1. Layout Density & Table Style */}
        <div className="space-y-3.5">
          <span className="text-caption font-semibold uppercase tracking-wider text-muted-foreground">
            Typography & Spacing
          </span>

          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Density</Label>
            <Select
              items={[
                { value: "compact", label: "Compact (Maximum rows per page)" },
                {
                  value: "comfortable",
                  label: "Comfortable (Balanced standard)",
                },
                { value: "spacious", label: "Spacious (Generous whitespace)" },
              ]}
              value={current.density}
              onValueChange={(val) => {
                if (val)
                  handleUpdate({
                    density: val as "compact" | "comfortable" | "spacious",
                  });
              }}
            >
              <SelectTrigger className="h-8.5 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="compact" className="text-xs">
                  Compact (Maximum rows per page)
                </SelectItem>
                <SelectItem value="comfortable" className="text-xs">
                  Comfortable (Balanced standard)
                </SelectItem>
                <SelectItem value="spacious" className="text-xs">
                  Spacious (Generous whitespace)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Table Grid Style</Label>
            <Select
              items={[
                { value: "lines", label: "Horizontal Lines Only (FreshBooks)" },
                { value: "grid", label: "Full Grid Borders (Statutory GST)" },
                { value: "zebra", label: "Zebra Striped Rows (High Contrast)" },
              ]}
              value={current.tableStyle}
              onValueChange={(val) => {
                if (val)
                  handleUpdate({
                    tableStyle: val as "grid" | "lines" | "zebra",
                  });
              }}
            >
              <SelectTrigger className="h-8.5 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="lines" className="text-xs">
                  Horizontal Lines Only (FreshBooks)
                </SelectItem>
                <SelectItem value="grid" className="text-xs">
                  Full Grid Borders (Statutory GST)
                </SelectItem>
                <SelectItem value="zebra" className="text-xs">
                  Zebra Striped Rows (High Contrast)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* 2. Document Sections Visibility */}
        <div className="space-y-3 pt-3 border-t border-border/70">
          <span className="text-caption font-semibold uppercase tracking-wider text-muted-foreground">
            Document Sections
          </span>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="s-hsn" className="text-xs font-medium">
                HSN Tax Breakdown Table
              </Label>
              <Switch
                id="s-hsn"
                checked={current.showHsnSummary}
                onCheckedChange={(checked) =>
                  handleUpdate({ showHsnSummary: checked })
                }
              />
            </div>

            <div className="flex items-center justify-between">
              <Label htmlFor="s-bank" className="text-xs font-medium">
                Bank & Account Details
              </Label>
              <Switch
                id="s-bank"
                checked={current.showBankDetails}
                onCheckedChange={(checked) =>
                  handleUpdate({ showBankDetails: checked })
                }
              />
            </div>

            <div className="flex items-center justify-between">
              <Label htmlFor="s-upi" className="text-xs font-medium">
                UPI Payment QR Code
              </Label>
              <Switch
                id="s-upi"
                checked={current.showUpiQr}
                onCheckedChange={(checked) =>
                  handleUpdate({ showUpiQr: checked })
                }
              />
            </div>

            <div className="flex items-center justify-between">
              <Label htmlFor="s-sig" className="text-xs font-medium">
                Authorised Signatory Block
              </Label>
              <Switch
                id="s-sig"
                checked={current.showSignature}
                onCheckedChange={(checked) =>
                  handleUpdate({ showSignature: checked })
                }
              />
            </div>

            <div className="flex items-center justify-between">
              <Label htmlFor="s-terms" className="text-xs font-medium">
                Terms & Conditions
              </Label>
              <Switch
                id="s-terms"
                checked={current.showTerms}
                onCheckedChange={(checked) =>
                  handleUpdate({ showTerms: checked })
                }
              />
            </div>
          </div>
        </div>

        {/* 3. Columns Selection */}
        <div className="space-y-3 pt-3 border-t border-border/70">
          <span className="text-caption font-semibold uppercase tracking-wider text-muted-foreground">
            Visible Line Columns
          </span>

          <div className="space-y-2">
            {current.columns.map((col) => (
              <div
                key={col.id}
                className="flex items-center justify-between text-xs"
              >
                <span className="text-foreground">{col.label}</span>
                <Switch
                  checked={col.visible}
                  onCheckedChange={() => handleToggleColumn(col.id)}
                  disabled={col.id === "description" || col.id === "amount"}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="pt-4 border-t border-border/70 flex items-center justify-end">
          <Button
            type="button"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="gap-1.5"
          >
            <CheckIcon className="size-3.5" />
            <span>Done</span>
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
