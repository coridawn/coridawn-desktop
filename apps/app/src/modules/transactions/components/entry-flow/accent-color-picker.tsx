"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ColorPicker,
  ColorPickerContent,
  ColorPickerPanel,
  ColorPickerTrigger,
} from "@indisoftpro/ui/components/reui/color-picker";
import { PaletteIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  getAccessibleCustomAccentColor,
  isHexAccentColor,
  toHexColor,
  type BuiltInAccentColor,
  type InvoiceAccentColor,
} from "./accent-color";

const ACCENT_SWATCHES: readonly {
  id: BuiltInAccentColor;
  name: string;
  swatchClass: string;
  pickerColor: string;
}[] = [
  {
    id: "slate",
    name: "Slate",
    swatchClass: "bg-foreground",
    pickerColor: toHexColor({ red: 26, green: 26, blue: 26 }),
  },
  {
    id: "blue",
    name: "Blue",
    swatchClass: "bg-info",
    pickerColor: toHexColor({ red: 25, green: 90, blue: 232 }),
  },
  {
    id: "emerald",
    name: "Emerald",
    swatchClass: "bg-success",
    pickerColor: toHexColor({ red: 0, green: 102, blue: 76 }),
  },
  {
    id: "indigo",
    name: "Indigo",
    swatchClass: "bg-ai",
    pickerColor: toHexColor({ red: 67, green: 8, blue: 167 }),
  },
  {
    id: "amber",
    name: "Amber",
    swatchClass: "bg-warning",
    pickerColor: toHexColor({ red: 145, green: 106, blue: 0 }),
  },
];

export interface AccentColorPickerProps {
  value: InvoiceAccentColor;
  onChange: (value: InvoiceAccentColor) => void;
  showLabels?: boolean;
  className?: string;
}

export function AccentColorPicker({
  value,
  onChange,
  showLabels = false,
  className,
}: AccentColorPickerProps) {
  const [open, setOpen] = React.useState(false);
  const [draftColor, setDraftColor] = React.useState<string | null>(null);
  const currentCustomColor = isHexAccentColor(value)
    ? getAccessibleCustomAccentColor(value)
    : null;
  const accessibleDraftColor = getAccessibleCustomAccentColor(draftColor ?? "");

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      const selectedSwatch = ACCENT_SWATCHES.find(
        (swatch) => swatch.id === value,
      );
      setDraftColor(
        currentCustomColor?.color ?? selectedSwatch?.pickerColor ?? null,
      );
    }
    setOpen(nextOpen);
  };

  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      {ACCENT_SWATCHES.map((swatch) => (
        <Button
          key={swatch.id}
          type="button"
          variant="ghost"
          size={showLabels ? "sm" : "icon-sm"}
          aria-label={`Select ${swatch.name} accent`}
          aria-pressed={value === swatch.id}
          title={swatch.name}
          onClick={() => onChange(swatch.id)}
          className="aria-pressed:ring-2 aria-pressed:ring-ring aria-pressed:ring-offset-2"
        >
          <span
            aria-hidden="true"
            className={cn("size-4 rounded-full", swatch.swatchClass)}
          />
          {showLabels && <span>{swatch.name}</span>}
        </Button>
      ))}

      <ColorPicker
        value={draftColor}
        onValueChange={setDraftColor}
        open={open}
        onOpenChange={handleOpenChange}
        aria-label="Choose a custom accent color"
      >
        <ColorPickerTrigger
          type="button"
          variant="ghost"
          size={showLabels ? "sm" : "icon-sm"}
          aria-label="Choose a custom accent color"
          aria-pressed={Boolean(currentCustomColor)}
          title="Custom accent color"
          className="aria-pressed:ring-2 aria-pressed:ring-ring aria-pressed:ring-offset-2"
        >
          {currentCustomColor ? (
            <span
              aria-hidden="true"
              className="size-4 rounded-full border border-border"
              style={{ backgroundColor: currentCustomColor.color }}
            />
          ) : (
            <PaletteIcon aria-hidden="true" className="size-4" />
          )}
          {showLabels && <span>Custom</span>}
        </ColorPickerTrigger>
        <ColorPickerContent align="start">
          <ColorPickerPanel />
          <div className="flex flex-col gap-2">
            {accessibleDraftColor ? (
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-4 shrink-0 rounded-full border border-border"
                  style={{ backgroundColor: accessibleDraftColor.color }}
                />
                <span className="text-caption text-muted-foreground">
                  {accessibleDraftColor.color.toUpperCase()} ·{" "}
                  {accessibleDraftColor.contrastRatio.toFixed(2)}:1 contrast
                </span>
              </div>
            ) : (
              <p className="text-caption text-destructive" role="status">
                Enter a valid 6-digit hex color.
              </p>
            )}
            <p
              className="text-caption text-muted-foreground"
              role="status"
              aria-live="polite"
            >
              {accessibleDraftColor?.adjusted
                ? `Low-contrast colors are darkened to meet the 3:1 minimum. Use ${accessibleDraftColor.color.toUpperCase()}.`
                : "Custom accents need at least 3:1 contrast against the invoice paper."}
            </p>
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={!accessibleDraftColor}
              onClick={() => {
                if (
                  !accessibleDraftColor ||
                  !isHexAccentColor(accessibleDraftColor.color)
                )
                  return;
                onChange(accessibleDraftColor.color);
                setOpen(false);
              }}
            >
              {accessibleDraftColor?.adjusted
                ? "Use adjusted color"
                : "Use custom color"}
            </Button>
          </div>
        </ColorPickerContent>
      </ColorPicker>
    </div>
  );
}
