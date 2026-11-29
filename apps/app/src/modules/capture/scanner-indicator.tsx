"use client";

import * as React from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { QrCodeIcon, PhoneIcon } from "@indisoftpro/ui/components/ui/icons";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { clampInterKeyMs } from "./burst-detector";
import { useOptionalCaptureContext } from "./capture-provider";
import { CompanionModal } from "./companion-modal";

const INTER_KEY_PRESETS = [
  { label: "Fast USB (25 ms)", value: 25 },
  { label: "Standard (35 ms)", value: 35 },
  { label: "Bluetooth (80 ms)", value: 80 },
  { label: "Slow (120 ms)", value: 120 },
] as const;

export function ScannerIndicator() {
  const capture = useOptionalCaptureContext();
  const [pulseActive, setPulseActive] = React.useState(false);
  const [companionOpen, setCompanionOpen] = React.useState(false);

  React.useEffect(() => {
    if (!capture?.lastCapturedAt) return;
    setPulseActive(true);
    const timer = window.setTimeout(() => setPulseActive(false), 900);
    return () => window.clearTimeout(timer);
  }, [capture?.lastCapturedAt]);

  if (!capture) return null;

  const { settings, updateSettings, activeConsumerCount } = capture;

  return (
    <>
    <Popover>
      <PopoverTrigger
        render={
          <Button
            aria-label="Hardware scanner settings"
            data-testid="scanner-indicator"
            size="sm"
            variant="tertiary"
            className="gap-1.5"
          >
            <QrCodeIcon aria-hidden="true" className="size-3.5" />
            <Badge
              variant={
                !settings.enabled
                  ? "neutral"
                  : pulseActive
                    ? "info-light"
                    : "success-light"
              }
            >
              {settings.enabled
                ? activeConsumerCount > 0
                  ? "Scanner ready"
                  : "Scanner idle"
                : "Scanner off"}
            </Badge>
          </Button>
        }
      />
      <PopoverContent align="end" className="w-72 gap-3 p-3">
        <PopoverHeader>
          <PopoverTitle>Hardware barcode &amp; QR scanner</PopoverTitle>
          <PopoverDescription>
            USB &amp; Bluetooth guns work globally without clicking an input.
          </PopoverDescription>
        </PopoverHeader>

        <div className="flex flex-col gap-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="scanner-enabled-switch">Enable scanner</Label>
            <Switch
              id="scanner-enabled-switch"
              checked={settings.enabled}
              onCheckedChange={(checked) => updateSettings({ enabled: checked })}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="scanner-mute-switch">Mute scan chime</Label>
            <Switch
              id="scanner-mute-switch"
              checked={settings.muted}
              onCheckedChange={(checked) => updateSettings({ muted: checked })}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="scanner-cooldown-switch">
              Repeat same barcode (qty mode)
            </Label>
            <Switch
              id="scanner-cooldown-switch"
              checked={settings.bypassCooldown}
              onCheckedChange={(checked) =>
                updateSettings({ bypassCooldown: checked })
              }
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Burst timing ({settings.maxInterKeyMs} ms max between keys)
            </span>
            <div className="flex flex-wrap gap-1">
              {INTER_KEY_PRESETS.map((preset) => (
                <Button
                  key={preset.value}
                  size="sm"
                  variant={
                    settings.maxInterKeyMs === preset.value
                      ? "primary"
                      : "secondary"
                  }
                  onClick={() =>
                    updateSettings({
                      maxInterKeyMs: clampInterKeyMs(preset.value),
                    })
                  }
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="border-t border-border pt-2">
            <Button
              size="sm"
              variant="secondary"
              className="w-full justify-center gap-1.5"
              onClick={() => setCompanionOpen(true)}
            >
              <PhoneIcon aria-hidden="true" className="size-3.5" />
              <span>Pair phone camera</span>
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
    <CompanionModal
      open={companionOpen}
      onOpenChange={setCompanionOpen}
    />
    </>
  );
}
