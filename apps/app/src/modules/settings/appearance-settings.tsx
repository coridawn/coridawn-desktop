"use client";

import * as React from "react";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Label } from "@coridawn/ui/components/ui/label";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { SlidersIcon } from "@coridawn/ui/components/ui/icons";
import { FormWell } from "@coridawn/ui/components/ui/progressive-well";
import { useIspContext } from "@coridawn/ui/components/patterns";

const STORAGE_CONTRAST = "indisoftpro_contrast";
const STORAGE_MOTION = "indisoftpro_reduced_motion";
const STORAGE_DENSITY = "indisoftpro_density";

export function AppearanceSettingsPanel() {
  const { density, setDensity } = useIspContext();
  const [highContrast, setHighContrast] = React.useState(false);
  const [reducedMotion, setReducedMotion] = React.useState(false);
  const [savedNotice, setSavedNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    try {
      setHighContrast(localStorage.getItem(STORAGE_CONTRAST) === "high");
      setReducedMotion(localStorage.getItem(STORAGE_MOTION) === "reduce");
      const savedDensity = localStorage.getItem(STORAGE_DENSITY);
      if (savedDensity === "compact" || savedDensity === "comfortable") {
        setDensity(savedDensity);
      }
    } catch {
      // Ignore storage failures
    }
  }, [setDensity]);

  function applyPreference(
    kind: "contrast" | "motion" | "density",
    enabled: boolean,
  ) {
    if (kind === "contrast") {
      setHighContrast(enabled);
      try {
        localStorage.setItem(STORAGE_CONTRAST, enabled ? "high" : "standard");
      } catch {
        // ignore
      }
      document.documentElement.dataset.contrast = enabled ? "high" : "standard";
      setSavedNotice("High contrast preference updated.");
    } else if (kind === "motion") {
      setReducedMotion(enabled);
      try {
        localStorage.setItem(STORAGE_MOTION, enabled ? "reduce" : "system");
      } catch {
        // ignore
      }
      document.documentElement.dataset.reducedMotion = enabled
        ? "reduce"
        : "system";
      setSavedNotice("Reduced motion preference updated.");
    } else {
      const next = enabled ? "compact" : "comfortable";
      setDensity(next);
      try {
        localStorage.setItem(STORAGE_DENSITY, next);
      } catch {
        // ignore
      }
      document.documentElement.dataset.density = next;
      setSavedNotice(`Table & control density switched to ${next}.`);
    }
  }

  return (
    <FormWell
      header={
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-section text-foreground">
              Display &amp; Accessibility
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Customize row density, border contrast, and animation reduction
              across all registers and forms.
            </p>
          </div>
          <SlidersIcon
            aria-hidden="true"
            className="size-4 text-muted-foreground shrink-0"
          />
        </div>
      }
    >
      {savedNotice && (
        <Alert variant="info">
          <AlertDescription>{savedNotice}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col divide-y divide-border-subdued">
        <div className="flex items-center justify-between gap-4 py-3.5 first:pt-0">
          <div className="flex flex-col gap-0.5">
            <Label
              htmlFor="pref-compact-density"
              className="text-sm font-medium"
            >
              Compact table density
            </Label>
            <p className="text-xs text-muted-foreground">
              Tightens row padding on ledgers, registers, and stock tables for
              high-volume entry work.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge
              variant={density === "compact" ? "info-light" : "outline"}
              size="xs"
            >
              {density === "compact" ? "Compact" : "Comfortable"}
            </Badge>
            <Switch
              id="pref-compact-density"
              checked={density === "compact"}
              onCheckedChange={(checked) =>
                applyPreference("density", Boolean(checked))
              }
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 py-3.5">
          <div className="flex flex-col gap-0.5">
            <Label htmlFor="pref-high-contrast" className="text-sm font-medium">
              High contrast borders &amp; focus rings
            </Label>
            <p className="text-xs text-muted-foreground">
              Deepens cell dividers, muted labels, and keyboard focus outlines
              for bright-office readability.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge
              variant={highContrast ? "success-light" : "outline"}
              size="xs"
            >
              {highContrast ? "High contrast" : "Standard"}
            </Badge>
            <Switch
              id="pref-high-contrast"
              checked={highContrast}
              onCheckedChange={(checked) =>
                applyPreference("contrast", Boolean(checked))
              }
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 py-3.5 last:pb-0">
          <div className="flex flex-col gap-0.5">
            <Label
              htmlFor="pref-reduced-motion"
              className="text-sm font-medium"
            >
              Reduce animations &amp; transitions
            </Label>
            <p className="text-xs text-muted-foreground">
              Overrides micro-transitions and drawer slides regardless of OS
              motion settings.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={reducedMotion ? "info-light" : "outline"} size="xs">
              {reducedMotion ? "Reduced" : "Follow OS"}
            </Badge>
            <Switch
              id="pref-reduced-motion"
              checked={reducedMotion}
              onCheckedChange={(checked) =>
                applyPreference("motion", Boolean(checked))
              }
            />
          </div>
        </div>
      </div>
    </FormWell>
  );
}
