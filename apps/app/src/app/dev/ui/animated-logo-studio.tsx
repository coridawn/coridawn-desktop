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

  return (
    <Card className="bg-card shadow-container">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <CardTitle>Coridawn logo in motion</CardTitle>
            <Badge variant="info-light">Soft dawn · WebGL</Badge>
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
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
