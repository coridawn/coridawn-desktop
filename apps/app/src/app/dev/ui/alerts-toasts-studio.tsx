"use client";

import * as React from "react";
import {
  ALERT_TOAST_PRESET_KEYS,
  DEFAULT_ALERT_TOAST_CONFIG,
  getAlertToastCssVars,
  type AlertEmphasisStyle,
  type AlertToastConfig,
  type StudioToastPosition,
  type ToastMotionPreset,
} from "@indisoftpro/ui/lib/alerts-toasts-tokens";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@indisoftpro/ui/components/ui/frame";
import {
  BellIcon,
  CheckCircle2Icon,
  InfoIcon,
  RefreshCwIcon,
  SlidersIcon,
  TriangleAlertIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  ToastProvider,
  createToastManager,
} from "@indisoftpro/ui/components/ui/toast";

const POSITION_OPTIONS: Array<{ value: StudioToastPosition; label: string }> = [
  { value: "bottom-right", label: "Bottom Right (Default)" },
  { value: "bottom-center", label: "Bottom Center" },
  { value: "bottom-left", label: "Bottom Left" },
  { value: "top-right", label: "Top Right" },
  { value: "top-center", label: "Top Center" },
  { value: "top-left", label: "Top Left" },
];

export function AlertsToastsStudio() {
  const studioManager = React.useMemo(() => createToastManager(), []);
  const [config, setConfig] = React.useState<AlertToastConfig>(
    DEFAULT_ALERT_TOAST_CONFIG,
  );
  const [saving, setSaving] = React.useState(false);
  const [saveMessage, setSaveMessage] = React.useState<string | null>(null);
  const [dismissedBanner, setDismissedBanner] = React.useState(false);

  const cssVars = React.useMemo(() => getAlertToastCssVars(config), [config]);
  const activePreset = config.presets[config.motionPreset];

  const handleTrigger = (
    kind: "default" | "success" | "info" | "warning" | "error" | "action",
  ) => {
    if (kind === "action") {
      studioManager.add({
        type: "info",
        title: "GST e-Invoice generated",
        description: "IRN synced cleanly. Download or inspect the signed JSON.",
        actionProps: {
          children: "View",
          onClick: () => {
            studioManager.add({
              type: "success",
              title: "Action clicked",
              description: "Opened IRN breakdown from toast action button.",
            });
          },
        },
      });
      return;
    }

    const payloads = {
      default: {
        title: "Draft autosaved",
        description: "All line items saved locally in workspace.",
      },
      success: {
        type: "success",
        title: "Voucher posted cleanly",
        description: "Sales invoice SI-0412 recorded in Sales & GST ledger.",
      },
      info: {
        type: "info",
        title: "HSN validation ready",
        description: "12 line items checked against CBIC rate schedule.",
      },
      warning: {
        type: "warning",
        title: "Budget utilization near 85%",
        description: "Bengaluru Warehouse is approaching its Q3 cap.",
      },
      error: {
        type: "error",
        title: "Could not reconcile GSTIN",
        description: "Verify the 15-character GSTIN checksum and retry.",
      },
    } as const;

    studioManager.add(payloads[kind]);
  };

  const handleLoadingToast = () => {
    const id = studioManager.add({
      type: "loading",
      title: "Posting GSTR-2B match...",
      description: "Comparing 48 supplier invoices against books.",
    });
    window.setTimeout(() => {
      studioManager.update(id, {
        type: "success",
        title: "GSTR-2B matched (46/48)",
        description: "2 supplier mismatches flagged for review.",
      });
    }, 1400);
  };

  const handleSaveToDisk = async () => {
    setSaving(true);
    setSaveMessage(null);
    try {
      const res = await fetch("/api/dev/ui-tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setSaveMessage(err.error ?? `Save blocked (${res.status})`);
        return;
      }
      setSaveMessage("Saved alerts-toasts.json in packages/ui/src/styles.");
      studioManager.add({
        type: "success",
        title: "Studio tokens persisted",
        description: "Updated alerts-toasts.json on disk.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setConfig(DEFAULT_ALERT_TOAST_CONFIG);
    setSaveMessage("Reset to repository defaults.");
  };

  return (
    <ToastProvider
      manager={studioManager}
      motionPreset={config.motionPreset}
      position={config.toastPosition}
      timeout={config.toastDurationMs}
      limit={config.toastMaxStack}
      viewportStyle={cssVars as React.CSSProperties}
    >
      <div
        className="flex flex-col gap-6"
        style={cssVars as React.CSSProperties}
      >
        <Frame>
          <FrameHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <FrameTitle>Alerts &amp; Toasts Studio</FrameTitle>
                <FrameDescription>
                  Interactive token &amp; motion playground backed by{" "}
                  <code>alerts-toasts.json</code> and CSS custom properties.
                </FrameDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleReset}
                >
                  <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                  Reset defaults
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={saving}
                  onClick={handleSaveToDisk}
                  loading={saving}
                >
                  <SlidersIcon className="size-3.5" aria-hidden="true" />
                  Save tokens (dev)
                </Button>
              </div>
            </div>
          </FrameHeader>
          <FramePanel className="flex flex-col gap-6">
            {saveMessage && (
              <Alert variant="info">
                <AlertDescription>{saveMessage}</AlertDescription>
              </Alert>
            )}

            {/* Motion preset picker */}
            <div className="flex flex-col gap-2">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Motion preset
              </Label>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {ALERT_TOAST_PRESET_KEYS.map((key: ToastMotionPreset) => {
                  const spec = config.presets[key];
                  const selected = config.motionPreset === key;
                  return (
                    <div
                      key={key}
                      role="button"
                      tabIndex={0}
                      aria-pressed={selected}
                      onClick={() =>
                        setConfig((prev) => ({ ...prev, motionPreset: key }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setConfig((prev) => ({ ...prev, motionPreset: key }));
                        }
                      }}
                      className={
                        selected
                          ? "flex cursor-pointer flex-col items-start justify-start gap-1 rounded-xl border border-primary bg-primary p-3 text-left text-primary-foreground shadow-button-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                          : "flex cursor-pointer flex-col items-start justify-start gap-1 rounded-xl border border-border bg-card p-3 text-left text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                      }
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-sm font-semibold">
                          {spec.label}
                        </span>
                        <Badge variant={selected ? "info-light" : "secondary"}>
                          {spec.durationMs}ms
                        </Badge>
                      </div>
                      <span
                        className={
                          selected
                            ? "text-xs text-primary-foreground/85"
                            : "text-xs text-muted-foreground"
                        }
                      >
                        {spec.description}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Position & numeric sizing controls */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="studio-toast-pos">Viewport position</Label>
                <Select
                  value={config.toastPosition}
                  onValueChange={(val) => {
                    if (val) {
                      setConfig((prev) => ({
                        ...prev,
                        toastPosition: val as StudioToastPosition,
                      }));
                    }
                  }}
                >
                  <SelectTrigger id="studio-toast-pos" size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {POSITION_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="studio-toast-dur">Auto-dismiss (ms)</Label>
                <Input
                  id="studio-toast-dur"
                  type="number"
                  min={1000}
                  max={30000}
                  step={250}
                  value={config.toastDurationMs}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      toastDurationMs: Math.max(
                        1000,
                        Number(e.target.value) || 4500,
                      ),
                    }))
                  }
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="studio-toast-stack">Max stack size</Label>
                <Input
                  id="studio-toast-stack"
                  type="number"
                  min={1}
                  max={8}
                  value={config.toastMaxStack}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      toastMaxStack: Math.max(
                        1,
                        Math.min(8, Number(e.target.value) || 3),
                      ),
                    }))
                  }
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="studio-alert-style">Alert accent style</Label>
                <Select
                  value={config.alertEmphasis}
                  onValueChange={(val) => {
                    if (val) {
                      setConfig((prev) => ({
                        ...prev,
                        alertEmphasis: val as AlertEmphasisStyle,
                      }));
                    }
                  }}
                >
                  <SelectTrigger id="studio-alert-style" size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="soft">Soft surface fill</SelectItem>
                    <SelectItem value="left-accent">
                      Soft + left severity accent
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Live Toast Triggers */}
            <div className="flex flex-col gap-2">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Trigger live toasts ({activePreset.label} preset)
              </Label>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => handleTrigger("default")}
                >
                  <BellIcon className="size-3.5" aria-hidden="true" />
                  Default toast
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => handleTrigger("success")}
                >
                  <CheckCircle2Icon
                    className="size-3.5 text-success"
                    aria-hidden="true"
                  />
                  Success
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => handleTrigger("info")}
                >
                  <InfoIcon className="size-3.5 text-info" aria-hidden="true" />
                  Info
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => handleTrigger("warning")}
                >
                  <TriangleAlertIcon
                    className="size-3.5 text-warning"
                    aria-hidden="true"
                  />
                  Warning
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => handleTrigger("error")}
                >
                  <TriangleAlertIcon
                    className="size-3.5 text-destructive"
                    aria-hidden="true"
                  />
                  Error
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleLoadingToast}
                >
                  Loading → Success
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => handleTrigger("action")}
                >
                  With CTA action
                </Button>
              </div>
            </div>

            {/* Inline Alert Variants Preview */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Inline Alerts ({config.alertEmphasis})
                </Label>
                {dismissedBanner && (
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() => setDismissedBanner(false)}
                  >
                    Restore dismissed alert
                  </Button>
                )}
              </div>

              <div className="grid gap-3 lg:grid-cols-2">
                <Alert variant="info" emphasis={config.alertEmphasis}>
                  <AlertTitle>GSTR-1 deadline approaching</AlertTitle>
                  <AlertDescription>
                    Upload B2B sales invoices before the 11th to stay ITC-ready.
                  </AlertDescription>
                </Alert>

                <Alert variant="success" emphasis={config.alertEmphasis}>
                  <AlertTitle>Books reconciled with bank feed</AlertTitle>
                  <AlertDescription>
                    HDFC Current A/c closing balance matches statement to the
                    paisa.
                  </AlertDescription>
                </Alert>

                <Alert variant="warning" emphasis={config.alertEmphasis}>
                  <AlertTitle>MSME 43B(h) 45-day threshold</AlertTitle>
                  <AlertDescription>
                    2 micro-supplier bills fall due within 5 days.
                  </AlertDescription>
                  <AlertAction>
                    <Button type="button" size="sm" variant="secondary">
                      Review bills
                    </Button>
                  </AlertAction>
                </Alert>

                {!dismissedBanner && (
                  <Alert
                    variant="error"
                    emphasis={config.alertEmphasis}
                    dismissible
                    onDismiss={() => setDismissedBanner(true)}
                  >
                    <AlertTitle>Subscription grace period active</AlertTitle>
                    <AlertDescription>
                      Update your UPI mandate within 7 days to keep posting.
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            </div>

            {/* Live CSS token output */}
            <div className="rounded-lg border border-border bg-muted/40 p-3">
              <div className="mb-1.5 text-xs font-semibold text-foreground">
                Active CSS Custom Properties
              </div>
              <pre className="overflow-x-auto text-xs tabular-nums text-muted-foreground">
                {Object.entries(cssVars)
                  .map(([k, v]) => `${k}: ${v};`)
                  .join("\n")}
              </pre>
            </div>
          </FramePanel>
        </Frame>
      </div>
    </ToastProvider>
  );
}
