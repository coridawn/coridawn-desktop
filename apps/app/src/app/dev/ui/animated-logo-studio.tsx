"use client";

import * as React from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/ui/card";
<<<<<<< HEAD
import {
  CORIDAWN_MOTION_PALETTES,
  type CoridawnMotionPaletteId,
} from "@/components/brand/coridawn-logo-paths";
import {
  CoridawnMotionLogo,
  type CoridawnMotionMode,
  type CoridawnMotionTile,
} from "@/components/brand/CoridawnMotionLogo";

const PALETTE_OPTIONS = Object.values(CORIDAWN_MOTION_PALETTES);
const TILE_OPTIONS: Array<{ id: CoridawnMotionTile; label: string }> = [
  { id: "light", label: "Light" },
  { id: "mist", label: "Mist" },
  { id: "plum", label: "Plum" },
  { id: "none", label: "None" },
];

export function AnimatedLogoStudio() {
  const [palette, setPalette] =
    React.useState<CoridawnMotionPaletteId>("soft-dawn");
  const [tile, setTile] = React.useState<CoridawnMotionTile>("light");
  const [mode, setMode] = React.useState<CoridawnMotionMode>("continuous");
  const [replayKey, setReplayKey] = React.useState(0);
=======
import { Label } from "@coridawn/ui/components/ui/label";
import { Slider } from "@coridawn/ui/components/ui/slider";
import { AnimatedCLogo } from "@/components/brand/AnimatedCLogo";

const DEFAULTS = {
  size: 280,
  rotationDuration: 14,
  scaleDuration: 3,
  arcStartDeg: 114,
  arcEndDeg: 246,
  maskBlur: 16,
};

export function AnimatedLogoStudio() {
  const [size, setSize] = React.useState(DEFAULTS.size);
  const [rotationDuration, setRotationDuration] = React.useState(
    DEFAULTS.rotationDuration,
  );
  const [scaleDuration, setScaleDuration] = React.useState(
    DEFAULTS.scaleDuration,
  );
  const [arcStartDeg, setArcStartDeg] = React.useState(DEFAULTS.arcStartDeg);
  const [arcEndDeg, setArcEndDeg] = React.useState(DEFAULTS.arcEndDeg);
  const [maskBlur, setMaskBlur] = React.useState(DEFAULTS.maskBlur);

  const reset = () => {
    setSize(DEFAULTS.size);
    setRotationDuration(DEFAULTS.rotationDuration);
    setScaleDuration(DEFAULTS.scaleDuration);
    setArcStartDeg(DEFAULTS.arcStartDeg);
    setArcEndDeg(DEFAULTS.arcEndDeg);
    setMaskBlur(DEFAULTS.maskBlur);
  };
>>>>>>> origin/main

  return (
    <Card className="bg-card shadow-container">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
<<<<<<< HEAD
            <CardTitle>Coridawn logo in motion</CardTitle>
            <Badge variant="info-light">Soft dawn · WebGL</Badge>
          </div>
          <CardDescription>
            Left-to-right fluid sunrise inside the plum C with orbiting blurred
            rays. Plays once in the header and runs continuously while Scout is
            working.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => {
              setMode("continuous");
              setReplayKey((k) => k + 1);
            }}
          >
            Replay sunrise
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mode === "still" ? "primary" : "secondary"}
            onClick={() =>
              setMode((prev) => (prev === "still" ? "continuous" : "still"))
            }
          >
            {mode === "still" ? "Resume motion" : "Show resting frame"}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-6">
        {/* Icon size strip */}
        <div className="flex flex-wrap items-center justify-center gap-6 rounded-xl bg-surface-secondary p-8">
          <CoridawnMotionLogo
            variant="icon"
            size={180}
            palette={palette}
            tile={tile}
            mode={mode}
            replayKey={replayKey}
          />
          <CoridawnMotionLogo
            variant="icon"
            size={84}
            palette={palette}
            tile={tile}
            mode={mode}
            replayKey={replayKey}
          />
          <CoridawnMotionLogo
            variant="icon"
            size={40}
            palette={palette}
            tile={tile}
            mode={mode}
            replayKey={replayKey}
          />
        </div>

        {/* Full wordmark preview */}
        <div className="flex items-center justify-center rounded-xl bg-surface-secondary p-6">
          <CoridawnMotionLogo
            variant="full"
            width={420}
            palette={palette}
            tile={tile === "plum" ? "none" : "none"}
            mode={mode}
            replayKey={replayKey}
          />
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Colours
            </span>
            {PALETTE_OPTIONS.map((opt) => (
              <Button
                key={opt.id}
                type="button"
                size="sm"
                variant={palette === opt.id ? "primary" : "secondary"}
                aria-pressed={palette === opt.id}
                onClick={() => setPalette(opt.id)}
              >
                {opt.label}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Icon tile
            </span>
            {TILE_OPTIONS.map((opt) => (
              <Button
                key={opt.id}
                type="button"
                size="sm"
                variant={tile === opt.id ? "primary" : "secondary"}
                aria-pressed={tile === opt.id}
                onClick={() => setTile(opt.id)}
              >
                {opt.label}
              </Button>
            ))}
=======
            <CardTitle>Animated Coridawn C Logo</CardTitle>
            <Badge variant="info-light">Experimental · Dev only</Badge>
          </div>
          <CardDescription>
            12-ray clockwise orbit with radial base scaling and a static blurred
            axial mask clipped to a crisp outer circle.
          </CardDescription>
        </div>
        <Button type="button" size="sm" variant="secondary" onClick={reset}>
          Reset defaults
        </Button>
      </CardHeader>

      <CardContent className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Live Preview Stage */}
        <div className="flex flex-col items-center justify-center gap-6 rounded-xl bg-surface-secondary p-8 lg:col-span-7">
          <AnimatedCLogo
            size={size}
            rotationDuration={rotationDuration}
            scaleDuration={scaleDuration}
            arcStartDeg={arcStartDeg}
            arcEndDeg={arcEndDeg}
            maskBlur={maskBlur}
          />
          <div className="flex flex-wrap items-end justify-center gap-4">
            {[32, 64, 112].map((previewSize) => (
              <div
                key={previewSize}
                className="flex flex-col items-center gap-1.5"
              >
                <AnimatedCLogo
                  size={previewSize}
                  rotationDuration={rotationDuration}
                  scaleDuration={scaleDuration}
                  arcStartDeg={arcStartDeg}
                  arcEndDeg={arcEndDeg}
                  maskBlur={maskBlur}
                />
                <span className="text-xs tabular-nums text-muted-foreground">
                  {previewSize}px
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Live Tuning Controls */}
        <div className="flex flex-col justify-center gap-4 lg:col-span-5">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="logo-size">Size</Label>
              <span className="tabular-nums text-muted-foreground">
                {size}px
              </span>
            </div>
            <Slider
              id="logo-size"
              min={80}
              max={360}
              step={4}
              value={size}
              getAriaLabel={() => "Logo size"}
              onValueChange={(val) =>
                setSize(Array.isArray(val) ? (val[0] ?? size) : val)
              }
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="logo-rotation">Rotation duration</Label>
              <span className="tabular-nums text-muted-foreground">
                {rotationDuration}s
              </span>
            </div>
            <Slider
              id="logo-rotation"
              min={4}
              max={40}
              step={1}
              value={rotationDuration}
              getAriaLabel={() => "Rotation duration"}
              onValueChange={(val) =>
                setRotationDuration(
                  Array.isArray(val) ? (val[0] ?? rotationDuration) : val,
                )
              }
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="logo-scale">Ray pulse duration</Label>
              <span className="tabular-nums text-muted-foreground">
                {scaleDuration}s
              </span>
            </div>
            <Slider
              id="logo-scale"
              min={1}
              max={8}
              step={0.2}
              value={scaleDuration}
              getAriaLabel={() => "Ray pulse duration"}
              onValueChange={(val) =>
                setScaleDuration(
                  Array.isArray(val) ? (val[0] ?? scaleDuration) : val,
                )
              }
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="logo-arc-start">Arc start angle</Label>
              <span className="tabular-nums text-muted-foreground">
                {arcStartDeg}°
              </span>
            </div>
            <Slider
              id="logo-arc-start"
              min={60}
              max={175}
              step={1}
              value={arcStartDeg}
              getAriaLabel={() => "Arc start angle"}
              onValueChange={(val) =>
                setArcStartDeg(
                  Array.isArray(val) ? (val[0] ?? arcStartDeg) : val,
                )
              }
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="logo-arc-end">Arc end angle</Label>
              <span className="tabular-nums text-muted-foreground">
                {arcEndDeg}°
              </span>
            </div>
            <Slider
              id="logo-arc-end"
              min={185}
              max={300}
              step={1}
              value={arcEndDeg}
              getAriaLabel={() => "Arc end angle"}
              onValueChange={(val) =>
                setArcEndDeg(Array.isArray(val) ? (val[0] ?? arcEndDeg) : val)
              }
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="logo-blur">Mask blur</Label>
              <span className="tabular-nums text-muted-foreground">
                {maskBlur}px
              </span>
            </div>
            <Slider
              id="logo-blur"
              min={0}
              max={32}
              step={1}
              value={maskBlur}
              getAriaLabel={() => "Mask blur"}
              onValueChange={(val) =>
                setMaskBlur(Array.isArray(val) ? (val[0] ?? maskBlur) : val)
              }
            />
>>>>>>> origin/main
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
