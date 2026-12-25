"use client";

import * as React from "react";
import type { VoiceCallState } from "./use-voice-turn-controller";

const SPOKE_COUNT = 56;
const PIXELS_PER_SPOKE = 6;

const BOTTOM_COLS = 44;
const BOTTOM_ROWS = 8;

function readToken(
  style: CSSStyleDeclaration,
  name: string,
  fallbackVar: string,
): string {
  return (
    style.getPropertyValue(name).trim() ||
    style.getPropertyValue(fallbackVar).trim()
  );
}

export interface ScoutVoiceWaveformHaloProps {
  state: VoiceCallState;
  /** Live Web Audio AnalyserNode for Scout's voice output while speaking. */
  analyser?: AnalyserNode | null;
  /** Normalized energy 0..1 fallback when no AnalyserNode is attached. */
  energyRef?: React.RefObject<number>;
  size?: number;
}

/**
 * Center radial pixelated waveform halo around the Scout orb icon.
 * - `speaking`: blossoms dynamically around the icon from Scout's live TTS audio FFT.
 * - `thinking`: gentle orbiting harmonic pixel wave.
 * - `listening`: calm whisper-quiet breathing inner ring (user speech animates from bottom!).
 * - `muted` / `error`: muted single-row ring.
 * ZERO hardcoded colors — reads resolved Chalkhill OKLCH tokens from CSS variables.
 */
export function ScoutVoiceWaveformHalo({
  state,
  analyser = null,
  energyRef,
  size = 232,
}: ScoutVoiceWaveformHaloProps): React.ReactElement {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const smoothedRef = React.useRef<Float32Array>(new Float32Array(SPOKE_COUNT));

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const rootEl = document.documentElement;
    const computed = getComputedStyle(canvas);
    const palette = {
      sky: readToken(computed, "--color-sky-300", "--brand"),
      cerulean: readToken(computed, "--color-cerulean-300", "--brand"),
      azure: readToken(computed, "--color-azure-400", "--primary"),
      iris: readToken(computed, "--color-iris-400", "--ai-field-accent"),
      amethyst: readToken(
        computed,
        "--color-amethyst-300",
        "--ai-field-accent",
      ),
      orchid: readToken(computed, "--color-orchid-300", "--ai-field-accent"),
      stone: readToken(computed, "--color-stone-300", "--border-strong"),
      red: readToken(computed, "--color-red-300", "--destructive"),
    };

    const bins = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const smoothed = smoothedRef.current;

    const getStateColors = (currentState: VoiceCallState): string[] => {
      switch (currentState) {
        case "thinking":
          return [palette.iris, palette.amethyst, palette.azure, palette.iris];
        case "speaking":
          return [palette.iris, palette.orchid, palette.sky, palette.azure];
        case "muted":
          return [palette.stone, palette.stone, palette.stone, palette.stone];
        case "error":
          return [palette.red, palette.orchid, palette.red, palette.stone];
        default:
          return [palette.sky, palette.cerulean, palette.azure, palette.iris];
      }
    };

    const drawFrame = (nowMs: number, staticOnly: boolean) => {
      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const innerRadius = 46;
      const stepRadius = 7.2;
      const pixelSize = 2.8;
      const t = staticOnly ? 0 : nowMs * 0.001;
      const colors = getStateColors(state);

      if (analyser && bins && state === "speaking") {
        analyser.getByteFrequencyData(bins);
      }

      const fallbackEnergy = energyRef?.current ?? 0;
      const targets = new Float32Array(SPOKE_COUNT);

      for (let i = 0; i < SPOKE_COUNT; i++) {
        const angle = (i / SPOKE_COUNT) * Math.PI * 2;
        const symIdx = i <= SPOKE_COUNT / 2 ? i : SPOKE_COUNT - i;

        if (state === "muted" || staticOnly) {
          targets[i] = 0.2 + 0.04 * Math.sin(angle * 3 + t * 0.8);
        } else if (state === "listening" || state === "connecting") {
          // Calm, whisper-quiet inner ring while USER speaks (user waveform rises from bottom!)
          const breath =
            0.18 +
            0.06 * Math.sin(angle * 2 + t * 1.4) +
            0.04 * Math.cos(angle * 4 - t * 0.9);
          targets[i] = breath + fallbackEnergy * 0.08;
        } else if (state === "thinking") {
          const orbit = (Math.sin(angle - t * 2.8) + 1) * 0.5;
          const harmonic = (Math.sin(angle * 3 + t * 1.9) + 1) * 0.5;
          targets[i] = 0.24 + orbit * 0.42 + harmonic * 0.16;
        } else if (state === "speaking") {
          let audioSample: number;
          if (bins && bins.length > 0) {
            const binIndex = Math.min(
              bins.length - 1,
              2 +
                Math.floor(
                  (symIdx / (SPOKE_COUNT / 2)) *
                    Math.min(36, bins.length - 3),
                ),
            );
            audioSample = (bins[binIndex] ?? 0) / 255;
            audioSample = Math.pow(audioSample, 0.78);
          } else {
            const cadence =
              0.38 +
              0.24 * Math.sin(t * 5.2 + symIdx * 0.35) +
              0.18 * Math.cos(t * 3.1 - symIdx * 0.22);
            audioSample = Math.max(
              0.14,
              cadence * Math.max(0.55, fallbackEnergy),
            );
          }
          const idleBreath = 0.22 + 0.07 * Math.sin(angle * 2 + t * 1.8);
          targets[i] = Math.min(1, idleBreath + audioSample * 0.8);
        } else {
          targets[i] = 0.22;
        }
      }

      const lerp = state === "muted" ? 0.08 : 0.22;
      for (let i = 0; i < SPOKE_COUNT; i++) {
        const prev = targets[(i - 1 + SPOKE_COUNT) % SPOKE_COUNT] ?? 0;
        const curr = targets[i] ?? 0;
        const next = targets[(i + 1) % SPOKE_COUNT] ?? 0;
        const spatiallySmoothed = prev * 0.22 + curr * 0.56 + next * 0.22;
        smoothed[i] = staticOnly
          ? spatiallySmoothed
          : smoothed[i]! + (spatiallySmoothed - smoothed[i]!) * lerp;
      }

      const baseOpacity =
        state === "muted"
          ? 0.28
          : state === "listening" || state === "connecting"
            ? 0.36
            : 0.78;

      for (let i = 0; i < SPOKE_COUNT; i++) {
        const level = smoothed[i] ?? 0;
        const angle = (i / SPOKE_COUNT) * Math.PI * 2 - Math.PI / 2 + t * 0.14;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);

        const colorIdx = Math.floor(
          ((i / SPOKE_COUNT) * colors.length + t * 0.25) % colors.length,
        );
        const fill = colors[(colorIdx + colors.length) % colors.length]!;
        const activeDepth = level * PIXELS_PER_SPOKE;

        for (let p = 0; p < PIXELS_PER_SPOKE; p++) {
          const fillRatio = Math.max(0, Math.min(1, activeDepth - p));
          if (fillRatio <= 0.04) continue;

          const radialFalloff = 1 - p / (PIXELS_PER_SPOKE + 1.2);
          const alpha =
            baseOpacity * fillRatio * (0.45 + 0.55 * radialFalloff);
          const r = innerRadius + p * stepRadius;
          const s =
            pixelSize * (0.72 + 0.38 * fillRatio) * (0.85 + 0.15 * radialFalloff);
          const x = cx + cos * r;
          const y = cy + sin * r;

          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = fill;
          ctx.translate(x, y);
          ctx.rotate(angle + Math.PI / 2);
          ctx.beginPath();
          ctx.roundRect(-s / 2, -s / 2, s, s, 0.9);
          ctx.fill();
          ctx.restore();
        }
      }
    };

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const effectsMode = rootEl.getAttribute("data-effects-mode");

    if (reducedMotion || effectsMode === "low") {
      drawFrame(0, true);
      return;
    }

    let rafId = 0;
    let lastPaint = 0;
    const minIntervalMs = effectsMode === "balanced" ? 42 : 0;

    const loop = (now: number) => {
      if (now - lastPaint >= minIntervalMs) {
        drawFrame(now, false);
        lastPaint = now;
      }
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [analyser, energyRef, size, state]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full"
    />
  );
}

export interface ScoutVoiceBottomWaveProps {
  state: VoiceCallState;
  /** Live Web Audio AnalyserNode for the USER'S microphone while listening. */
  analyser?: AnalyserNode | null;
  energyRef?: React.RefObject<number>;
}

/**
 * Bottom-anchored fluid pixelated waveform matrix reacting to the USER'S voice.
 * Rises smoothly from the bottom edge of the panel while `listening`, and settles
 * gracefully down to rest when Scout is `thinking`, `speaking`, or `muted`.
 * ZERO hardcoded colors — reads resolved Chalkhill OKLCH tokens from CSS variables.
 */
export function ScoutVoiceBottomWave({
  state,
  analyser = null,
  energyRef,
}: ScoutVoiceBottomWaveProps): React.ReactElement {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const smoothedRef = React.useRef<Float32Array>(new Float32Array(BOTTOM_COLS));

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(120, Math.floor(rect.width));
      const height = Math.max(64, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { width, height };
    };

    let dims = resize();
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            dims = resize();
          })
        : null;
    ro?.observe(canvas);

    const rootEl = document.documentElement;
    const computed = getComputedStyle(canvas);
    const colors = [
      readToken(computed, "--color-sky-300", "--brand"),
      readToken(computed, "--color-cerulean-300", "--brand"),
      readToken(computed, "--color-azure-400", "--primary"),
      readToken(computed, "--color-iris-300", "--ai-field-accent"),
    ];
    const bins = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const smoothed = smoothedRef.current;

    const draw = (nowMs: number, staticOnly: boolean) => {
      const { width, height } = dims;
      ctx.clearRect(0, 0, width, height);
      const t = staticOnly ? 0 : nowMs * 0.001;
      const isListening = state === "listening";

      if (analyser && bins && isListening) {
        analyser.getByteFrequencyData(bins);
      }

      const fallbackEnergy = energyRef?.current ?? 0;
      const targets = new Float32Array(BOTTOM_COLS);
      const center = (BOTTOM_COLS - 1) / 2;

      for (let col = 0; col < BOTTOM_COLS; col++) {
        // Gentle bell envelope peaking in the center of the bottom edge
        const normDist = Math.abs(col - center) / center;
        const bell = Math.max(0.15, Math.cos(normDist * Math.PI * 0.48));

        if (!isListening || staticOnly) {
          targets[col] = isListening ? 0.14 * bell : 0;
        } else {
          let sample: number;
          if (bins && bins.length > 0) {
            const binIdx = Math.min(
              bins.length - 1,
              2 + Math.floor(normDist * Math.min(34, bins.length - 3)),
            );
            sample = Math.pow((bins[binIdx] ?? 0) / 255, 0.78);
          } else {
            sample = fallbackEnergy;
          }
          const ambient =
            0.12 +
            0.05 * Math.sin(col * 0.42 + t * 2.2) +
            0.04 * Math.cos(col * 0.25 - t * 1.4);
          targets[col] = Math.min(1, (ambient + sample * 0.92) * bell);
        }
      }

      const lerp = isListening ? 0.24 : 0.1;
      for (let col = 0; col < BOTTOM_COLS; col++) {
        const prev = targets[Math.max(0, col - 1)] ?? 0;
        const curr = targets[col] ?? 0;
        const next = targets[Math.min(BOTTOM_COLS - 1, col + 1)] ?? 0;
        const spatial = prev * 0.2 + curr * 0.6 + next * 0.2;
        smoothed[col] = staticOnly
          ? spatial
          : smoothed[col]! + (spatial - smoothed[col]!) * lerp;
      }

      const colStep = width / BOTTOM_COLS;
      const rowStep = 8.2;
      const pixelSize = 3.1;

      for (let col = 0; col < BOTTOM_COLS; col++) {
        const level = smoothed[col] ?? 0;
        const activeRows = level * BOTTOM_ROWS;
        if (activeRows <= 0.08) continue;

        const colorIdx = Math.floor(
          ((col / BOTTOM_COLS) * colors.length + t * 0.2) % colors.length,
        );
        const fill = colors[(colorIdx + colors.length) % colors.length]!;
        const x = col * colStep + colStep / 2;

        for (let row = 0; row < BOTTOM_ROWS; row++) {
          const fillRatio = Math.max(0, Math.min(1, activeRows - row));
          if (fillRatio <= 0.04) continue;
          const heightFalloff = 1 - row / (BOTTOM_ROWS + 1.1);
          const alpha = 0.72 * fillRatio * (0.4 + 0.6 * heightFalloff);
          const s = pixelSize * (0.72 + 0.36 * fillRatio);
          const y = height - 8 - row * rowStep;

          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.roundRect(x - s / 2, y - s / 2, s, s, 0.9);
          ctx.fill();
          ctx.restore();
        }
      }
    };

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const effectsMode = rootEl.getAttribute("data-effects-mode");

    if (reducedMotion || effectsMode === "low") {
      draw(0, true);
      return () => ro?.disconnect();
    }

    let rafId = 0;
    let lastPaint = 0;
    const minIntervalMs = effectsMode === "balanced" ? 42 : 0;

    const loop = (now: number) => {
      if (now - lastPaint >= minIntervalMs) {
        draw(now, false);
        lastPaint = now;
      }
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [analyser, energyRef, state]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-28 w-full"
    />
  );
}
