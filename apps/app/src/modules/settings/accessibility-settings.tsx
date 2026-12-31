"use client";

import * as React from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  KeyboardIcon,
  SettingsIcon,
  SparklesIcon,
} from "@coridawn/ui/components/ui/icons";
import { Label } from "@coridawn/ui/components/ui/label";
import { useLiveAnnouncer } from "@coridawn/ui/components/ui/live-announcer";
import { FormWell } from "@coridawn/ui/components/ui/progressive-well";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { Toggle } from "@coridawn/ui/components/ui/toggle";
import { useIspContext } from "@coridawn/ui/components/patterns";
import { cn } from "@coridawn/ui/lib/utils";
import {
  A11Y_CHANGE_EVENT,
  DEFAULT_A11Y_PREFERENCES,
  applyA11yPreferencesToDocument,
  readA11yPreferencesClient,
  type A11yPreferences,
  type ColorVisionMode,
  type ContrastMode,
  type FontScale,
  type MotionMode,
} from "@/lib/a11y-preferences";
import { useFavorites } from "@/components/shell/favorites-context";
import { useShell } from "@/components/shell/shell-context";

const CONTRAST_OPTIONS: ReadonlyArray<{
  value: ContrastMode;
  label: string;
  detail: string;
}> = [
  { value: "default", label: "Default", detail: "Chalkhill Daylight palette" },
  {
    value: "high",
    label: "High Contrast",
    detail: "WCAG AAA text & solid borders",
  },
  {
    value: "system",
    label: "Follow System",
    detail: "Matches OS contrast setting",
  },
];

const MOTION_OPTIONS: ReadonlyArray<{
  value: MotionMode;
  label: string;
  detail: string;
}> = [
  { value: "full", label: "Full", detail: "Fluid aurora & transitions" },
  {
    value: "balanced",
    label: "Balanced (GPU Saver)",
    detail: "Crisp transitions, calm blurs",
  },
  {
    value: "reduce",
    label: "Reduced Motion",
    detail: "Disables decorative movement",
  },
  {
    value: "system",
    label: "Follow System",
    detail: "Matches OS motion setting",
  },
];

const FONT_SCALE_OPTIONS: ReadonlyArray<{
  value: FontScale;
  label: string;
  detail: string;
}> = [
  { value: "95", label: "95% Compact", detail: "High-density ledgers" },
  { value: "100", label: "100% Default", detail: "Standard reading size" },
  { value: "110", label: "110% Large", detail: "Easier long-form scanning" },
  { value: "120", label: "120% Extra Large", detail: "Maximum readability" },
];

const COLOR_VISION_OPTIONS: ReadonlyArray<{
  value: ColorVisionMode;
  label: string;
  detail: string;
}> = [
  { value: "standard", label: "Standard", detail: "Default semantic colors" },
  {
    value: "accessible",
    label: "Colorblind-Safe Badges & Charts",
    detail: "Stronger borders, bold labels, icon cues",
  },
];

export function AccessibilitySettingsPanel(): React.ReactElement {
  const { setDensity } = useIspContext();
  const { setEffectsMode } = useShell();
  const { setShortcutsModalOpen } = useFavorites();
  const { announcePolite } = useLiveAnnouncer();

  const [prefs, setPrefs] = React.useState<A11yPreferences>(
    DEFAULT_A11Y_PREFERENCES,
  );

  React.useEffect(() => {
    setPrefs(readA11yPreferencesClient());
    const onExternal = (ev: Event) => {
      const detail = (ev as CustomEvent<A11yPreferences>).detail;
      if (detail) setPrefs(detail);
    };
    window.addEventListener(A11Y_CHANGE_EVENT, onExternal);
    return () => window.removeEventListener(A11Y_CHANGE_EVENT, onExternal);
  }, []);

  const update = React.useCallback(
    <K extends keyof A11yPreferences>(
      key: K,
      value: A11yPreferences[K],
      announcement: string,
    ) => {
      setPrefs((prev) => {
        const next: A11yPreferences = { ...prev, [key]: value };
        applyA11yPreferencesToDocument(next);
        if (key === "density") {
          setDensity(value as A11yPreferences["density"]);
        }
        if (key === "motion") {
          if (value === "reduce") setEffectsMode("low");
          else if (value === "balanced") setEffectsMode("balanced");
          else if (value === "full") setEffectsMode("full");
        }
        return next;
      });
      announcePolite(announcement);
    },
    [announcePolite, setDensity, setEffectsMode],
  );

  return (
    <div className="flex flex-col gap-6">
      <FormWell
        header={
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-section text-foreground">
                Contrast &amp; Display
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Tune text contrast, borders, motion, and text scale. Settings
                apply immediately across every page and persist across reloads.
              </p>
            </div>
            <SettingsIcon
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
          </div>
        }
      >
        <div className="flex flex-col divide-y divide-border-subdued">
          <div className="flex flex-col gap-2.5 py-3.5 first:pt-0">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-foreground">
                  Contrast mode
                </p>
                <p className="text-xs text-muted-foreground">
                  Strengthens hairlines, focus rings, and muted labels to WCAG
                  AAA contrast.
                </p>
              </div>
              <Badge
                variant={
                  prefs.contrast === "high" ? "success-light" : "outline"
                }
              >
                {prefs.contrast === "high"
                  ? "High Contrast"
                  : prefs.contrast === "system"
                    ? "System"
                    : "Default"}
              </Badge>
            </div>
            <div
              role="group"
              aria-label="Contrast mode"
              className="grid grid-cols-1 gap-2 sm:grid-cols-3"
            >
              {CONTRAST_OPTIONS.map((opt) => {
                const pressed = prefs.contrast === opt.value;
                return (
                  <Toggle
                    key={opt.value}
                    pressed={pressed}
                    onPressedChange={() =>
                      update(
                        "contrast",
                        opt.value,
                        `Contrast mode set to ${opt.label}.`,
                      )
                    }
                    className={cn(
                      "flex h-auto min-h-14 flex-col items-start justify-center gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors",
                      pressed
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-card text-foreground hover:bg-surface-hover",
                    )}
                  >
                    <span className="text-xs font-semibold">{opt.label}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {opt.detail}
                    </span>
                  </Toggle>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-foreground">
                  Motion &amp; visual effects
                </p>
                <p className="text-xs text-muted-foreground">
                  Controls fluid sidebar gradients, Scout AI motion, view
                  transitions, and GPU blur layers.
                </p>
              </div>
              <Badge
                variant={prefs.motion === "reduce" ? "info-light" : "outline"}
              >
                {prefs.motion === "reduce"
                  ? "Reduced"
                  : prefs.motion === "balanced"
                    ? "Balanced"
                    : prefs.motion === "system"
                      ? "System"
                      : "Full"}
              </Badge>
            </div>
            <div
              role="group"
              aria-label="Motion and visual effects"
              className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4"
            >
              {MOTION_OPTIONS.map((opt) => {
                const pressed = prefs.motion === opt.value;
                return (
                  <Toggle
                    key={opt.value}
                    pressed={pressed}
                    onPressedChange={() =>
                      update(
                        "motion",
                        opt.value,
                        `Motion and visual effects set to ${opt.label}.`,
                      )
                    }
                    className={cn(
                      "flex h-auto min-h-14 flex-col items-start justify-center gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors",
                      pressed
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-card text-foreground hover:bg-surface-hover",
                    )}
                  >
                    <span className="text-xs font-semibold">{opt.label}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {opt.detail}
                    </span>
                  </Toggle>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-foreground">
                  Text scale
                </p>
                <p className="text-xs text-muted-foreground">
                  Scales root typography across forms, tables, and sidebars.
                </p>
              </div>
              <Badge variant="outline">{prefs.fontScale}%</Badge>
            </div>
            <div
              role="group"
              aria-label="Text scale"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {FONT_SCALE_OPTIONS.map((opt) => {
                const pressed = prefs.fontScale === opt.value;
                return (
                  <Toggle
                    key={opt.value}
                    pressed={pressed}
                    onPressedChange={() =>
                      update(
                        "fontScale",
                        opt.value,
                        `Text scale set to ${opt.label}.`,
                      )
                    }
                    className={cn(
                      "flex h-auto min-h-14 flex-col items-start justify-center gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors",
                      pressed
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-card text-foreground hover:bg-surface-hover",
                    )}
                  >
                    <span className="text-xs font-semibold">{opt.label}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {opt.detail}
                    </span>
                  </Toggle>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 py-3.5 last:pb-0">
            <div>
              <p className="text-sm font-medium text-foreground">
                Color-vision support
              </p>
              <p className="text-xs text-muted-foreground">
                Adds crisp borders, bolder labels, and distinct shape/icon cues
                so states never rely on color alone.
              </p>
            </div>
            <div
              role="group"
              aria-label="Color-vision support"
              className="grid grid-cols-1 gap-2 sm:grid-cols-2"
            >
              {COLOR_VISION_OPTIONS.map((opt) => {
                const pressed = prefs.colorVision === opt.value;
                return (
                  <Toggle
                    key={opt.value}
                    pressed={pressed}
                    onPressedChange={() =>
                      update(
                        "colorVision",
                        opt.value,
                        `Color-vision mode set to ${opt.label}.`,
                      )
                    }
                    className={cn(
                      "flex h-auto min-h-14 flex-col items-start justify-center gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors",
                      pressed
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-card text-foreground hover:bg-surface-hover",
                    )}
                  >
                    <span className="text-xs font-semibold">{opt.label}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {opt.detail}
                    </span>
                  </Toggle>
                );
              })}
            </div>
          </div>
        </div>
      </FormWell>

      <FormWell
        header={
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-section text-foreground">
                Focus &amp; Keyboard Assistance
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Enhance keyboard visibility and link legibility across dense
                accounting workflows.
              </p>
            </div>
            <KeyboardIcon
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
          </div>
        }
      >
        <div className="flex flex-col divide-y divide-border-subdued">
          <div className="flex items-center justify-between gap-4 py-3.5 first:pt-0">
            <div className="flex flex-col gap-0.5">
              <Label
                htmlFor="a11y-enhanced-focus"
                className="text-sm font-medium"
              >
                Enhanced focus rings
              </Label>
              <p className="text-xs text-muted-foreground">
                Shows a thick dual-tone inner white and outer high-contrast ring
                on the focused control.
              </p>
            </div>
            <Switch
              id="a11y-enhanced-focus"
              checked={prefs.enhancedFocusRing}
              onCheckedChange={(checked) =>
                update(
                  "enhancedFocusRing",
                  Boolean(checked),
                  `Enhanced focus rings ${checked ? "enabled" : "disabled"}.`,
                )
              }
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="flex flex-col gap-0.5">
              <Label
                htmlFor="a11y-underline-links"
                className="text-sm font-medium"
              >
                Underline links
              </Label>
              <p className="text-xs text-muted-foreground">
                Always underlines inline navigation links so links remain
                distinguishable without relying on hue.
              </p>
            </div>
            <Switch
              id="a11y-underline-links"
              checked={prefs.underlineLinks}
              onCheckedChange={(checked) =>
                update(
                  "underlineLinks",
                  Boolean(checked),
                  `Underline links ${checked ? "enabled" : "disabled"}.`,
                )
              }
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5 last:pb-0">
            <div className="flex flex-col gap-0.5">
              <p className="text-sm font-medium text-foreground">
                Keyboard shortcuts guide
              </p>
              <p className="text-xs text-muted-foreground">
                Press ? anywhere outside an input to open global, DataGrid,
                voucher, and Voice Call shortcuts.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShortcutsModalOpen(true)}
            >
              <KeyboardIcon className="size-4" aria-hidden="true" />
              Open shortcuts guide
            </Button>
          </div>
        </div>
      </FormWell>

      <FormWell
        header={
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-section text-foreground">
                Scout AI &amp; Voice Accessibility
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Control live captions, screen-reader announcements, and
                push-to-talk behavior in Scout AI.
              </p>
            </div>
            <SparklesIcon
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
          </div>
        }
      >
        <div className="flex flex-col divide-y divide-border-subdued">
          <div className="flex items-center justify-between gap-4 py-3.5 first:pt-0">
            <div className="flex flex-col gap-0.5">
              <Label
                htmlFor="a11y-voice-captions"
                className="text-sm font-medium"
              >
                Always show live captions &amp; transcripts
              </Label>
              <p className="text-xs text-muted-foreground">
                Keeps real-time spoken captions visible and announced during
                Scout Voice Co-Pilot calls.
              </p>
            </div>
            <Switch
              id="a11y-voice-captions"
              checked={prefs.voiceAlwaysCaptions}
              onCheckedChange={(checked) =>
                update(
                  "voiceAlwaysCaptions",
                  Boolean(checked),
                  `Voice live captions ${checked ? "enabled" : "set to follow call settings"}.`,
                )
              }
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="flex flex-col gap-0.5">
              <Label
                htmlFor="a11y-scout-announce"
                className="text-sm font-medium"
              >
                Auto-announce Scout responses
              </Label>
              <p className="text-xs text-muted-foreground">
                Announces a concise summary when Scout finishes replying or
                stages a draft action.
              </p>
            </div>
            <Switch
              id="a11y-scout-announce"
              checked={prefs.scoutAutoAnnounce}
              onCheckedChange={(checked) =>
                update(
                  "scoutAutoAnnounce",
                  Boolean(checked),
                  `Scout screen-reader announcements ${checked ? "enabled" : "disabled"}.`,
                )
              }
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5 last:pb-0">
            <div className="flex flex-col gap-0.5">
              <Label htmlFor="a11y-voice-ptt" className="text-sm font-medium">
                Keyboard Push-to-Talk (Space)
              </Label>
              <p className="text-xs text-muted-foreground">
                Hold or press Space during a Voice Call to unmute and speak
                without relying on continuous open mic.
              </p>
            </div>
            <Switch
              id="a11y-voice-ptt"
              checked={prefs.voicePushToTalk}
              onCheckedChange={(checked) =>
                update(
                  "voicePushToTalk",
                  Boolean(checked),
                  `Keyboard Push-to-Talk ${checked ? "enabled" : "disabled"}.`,
                )
              }
            />
          </div>
        </div>
      </FormWell>
    </div>
  );
}
