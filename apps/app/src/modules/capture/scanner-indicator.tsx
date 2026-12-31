"use client";

import * as React from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ActivityIcon,
  PhoneIcon,
  QrCodeIcon,
} from "@coridawn/ui/components/ui/icons";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import { Switch } from "@coridawn/ui/components/ui/switch";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { clampInterKeyMs } from "./burst-detector";
import { useOptionalCaptureContext } from "./capture-provider";

const INTER_KEY_PRESETS = [
  { label: "Fast USB (25 ms)", value: 25 },
  { label: "Standard (35 ms)", value: 35 },
  { label: "Bluetooth (80 ms)", value: 80 },
  { label: "Slow (120 ms)", value: 120 },
] as const;

export function ScannerIndicator({ className }: { className?: string } = {}) {
  const capture = useOptionalCaptureContext();
  const [pulseActive, setPulseActive] = React.useState(false);
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!capture?.lastCapturedAt) return;
    setPulseActive(true);
    const timer = window.setTimeout(() => setPulseActive(false), 900);
    return () => window.clearTimeout(timer);
  }, [capture?.lastCapturedAt]);

  if (!capture) return null;

  const {
    settings,
    updateSettings,
    activeConsumerCount,
    companionStatus,
    companionDeviceLabel,
    companionReceived,
    openCompanion,
    disconnectCompanionSession,
  } = capture;

  const phoneLive = companionStatus === "claimed";
  const phoneWaiting = companionStatus === "waiting";

  const pillBadgeVariant = !settings.enabled
    ? "neutral"
    : phoneLive || pulseActive
      ? "success-light"
      : phoneWaiting
        ? "info-light"
        : activeConsumerCount > 0
          ? "success-light"
          : "neutral";

  const pillLabel = !settings.enabled
    ? "Scanner off"
    : phoneLive
      ? "Phone connected · Live"
      : phoneWaiting
        ? "Phone waiting"
        : pulseActive
          ? "Captured"
          : activeConsumerCount > 0
            ? "Scanner ready"
            : "Scanner idle";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip disabled={open}>
        <PopoverTrigger
          render={
            <TooltipTrigger
              render={
                <Button
                  aria-label={`${pillLabel}: hardware scanner settings`}
                  className={
                    className
                      ? `gap-1.5 whitespace-nowrap ${className}`
                      : "gap-1.5 whitespace-nowrap"
                  }
                  data-testid="scanner-indicator"
                  size="sm"
                  variant="tertiary"
                >
                  {phoneLive ? (
                    <PhoneIcon
                      aria-hidden="true"
                      className="size-3.5 text-primary"
                    />
                  ) : (
                    <QrCodeIcon aria-hidden="true" className="size-3.5" />
                  )}
                  <Badge size="xs" variant={pillBadgeVariant}>
                    {pillLabel}
                  </Badge>
                </Button>
              }
            />
          }
        />
        <TooltipPopup side="bottom" sideOffset={6}>
          {pillLabel}: Hardware &amp; phone scanner settings
        </TooltipPopup>
      </Tooltip>

      <PopoverContent align="end" className="w-80">
        <PopoverHeader>
          <PopoverTitle>Hardware barcode & QR scanner</PopoverTitle>
          <PopoverDescription>
            USB, Bluetooth, and paired phone camera scans stay active across
            screens.
          </PopoverDescription>
        </PopoverHeader>

        <div className="flex flex-col gap-3.5 pt-2">
          <div className="flex flex-col gap-2 rounded-control border border-border bg-muted/25 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                <ActivityIcon
                  aria-hidden="true"
                  className="size-3.5 text-primary"
                />
                <span>
                  {phoneLive
                    ? companionDeviceLabel || "Phone paired"
                    : phoneWaiting
                      ? "Waiting for phone QR scan"
                      : "Phone companion"}
                </span>
              </div>
              <Badge
                size="xs"
                variant={
                  phoneLive
                    ? "success-light"
                    : phoneWaiting
                      ? "info-light"
                      : "neutral"
                }
              >
                {phoneLive
                  ? `Live (${companionReceived.length})`
                  : phoneWaiting
                    ? "Waiting"
                    : "Not paired"}
              </Badge>
            </div>

            <div className="flex items-center gap-2">
              <Button
                className="flex-1 whitespace-nowrap"
                onClick={() => openCompanion("inbox")}
                size="sm"
                type="button"
                variant={phoneLive || phoneWaiting ? "secondary" : "primary"}
              >
                <PhoneIcon aria-hidden="true" className="size-3.5" />
                <span>
                  {phoneLive || phoneWaiting
                    ? "Open QR & scans"
                    : "Pair phone camera"}
                </span>
              </Button>
              {phoneLive || phoneWaiting ? (
                <Button
                  className="whitespace-nowrap"
                  onClick={() => void disconnectCompanionSession()}
                  size="sm"
                  type="button"
                  variant="tertiary"
                >
                  Disconnect
                </Button>
              ) : null}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <Label
              htmlFor="scanner-enabled-switch"
              className="text-xs font-medium"
            >
              Listen for USB/BT scans
            </Label>
            <Switch
              id="scanner-enabled-switch"
              checked={settings.enabled}
              onCheckedChange={(checked) =>
                updateSettings({ enabled: checked })
              }
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <Label
              htmlFor="scanner-muted-switch"
              className="text-xs font-medium"
            >
              Mute audio beep
            </Label>
            <Switch
              id="scanner-muted-switch"
              checked={settings.muted}
              onCheckedChange={(checked) => updateSettings({ muted: checked })}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <Label
              htmlFor="scanner-cooldown-switch"
              className="text-xs font-medium"
            >
              Bypass 1.5 s repeat guard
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
              Inter-key burst speed
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {INTER_KEY_PRESETS.map((preset) => (
                <Button
                  key={preset.value}
                  className="justify-start whitespace-nowrap"
                  onClick={() =>
                    updateSettings({
                      maxInterKeyMs: clampInterKeyMs(preset.value),
                    })
                  }
                  size="sm"
                  type="button"
                  variant={
                    settings.maxInterKeyMs === preset.value
                      ? "primary"
                      : "secondary"
                  }
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
