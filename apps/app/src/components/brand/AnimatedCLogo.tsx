"use client";

import * as React from "react";
import { useId } from "react";
import styles from "./AnimatedCLogo.module.css";

export interface AnimatedCLogoProps {
  /** Rendered width & height in px */
  size?: number;
  /** Seconds for one full 360° clockwise rotation */
  rotationDuration?: number;
  /** Seconds for one ray scale pulse cycle */
  scaleDuration?: number;
  /** Bottom axial mask angle in degrees (SVG coords: 180 = 9 o'clock) */
  arcStartDeg?: number;
  /** Top axial mask angle in degrees */
  arcEndDeg?: number;
  /** Gaussian blur strength at the axial mask edges */
  maskBlur?: number;
  className?: string;
}

const CX = 200;
const CY = 200;
const OUTER_RADIUS = 190;
const RAY_INNER_RADIUS = 116;
const RAY_COUNT = 12; // 30° spacing -> matches the 5 visible rays at 120°..240°

const round = (n: number) => Number(n.toFixed(2));

/** Builds a pie-sector path centered at (cx, cy) for the blurred axial mask */
function describeSectorPath(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number,
) {
  const startRad = (startDeg * Math.PI) / 180;
  const endRad = (endDeg * Math.PI) / 180;
  const x1 = round(cx + radius * Math.cos(startRad));
  const y1 = round(cy + radius * Math.sin(startRad));
  const x2 = round(cx + radius * Math.cos(endRad));
  const y2 = round(cy + radius * Math.sin(endRad));
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;

  return `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`;
}

/** Builds a single concentric trapezoid ray pointing at 0° (3 o'clock) */
function describeRayPath(
  cx: number,
  cy: number,
  rIn: number,
  rOut: number,
  halfAngleDeg: number,
) {
  const rad = (halfAngleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const ix1 = round(cx + rIn * cos);
  const iy1 = round(cy - rIn * sin);
  const ox1 = round(cx + rOut * cos);
  const oy1 = round(cy - rOut * sin);
  const ox2 = round(cx + rOut * cos);
  const oy2 = round(cy + rOut * sin);
  const ix2 = round(cx + rIn * cos);
  const iy2 = round(cy + rIn * sin);

  return [
    `M ${ix1} ${iy1}`,
    `L ${ox1} ${oy1}`,
    `A ${rOut} ${rOut} 0 0 1 ${ox2} ${oy2}`,
    `L ${ix2} ${iy2}`,
    `A ${rIn} ${rIn} 0 0 0 ${ix1} ${iy1}`,
    "Z",
  ].join(" ");
}

const YELLOW_RAY_PATH = describeRayPath(CX, CY, RAY_INNER_RADIUS, 194, 7.2);
const PURPLE_RAY_PATH = describeRayPath(CX, CY, RAY_INNER_RADIUS, 166, 6.8);

export function AnimatedCLogo({
  size = 240,
  rotationDuration = 16,
  scaleDuration = 3.2,
  arcStartDeg = 114,
  arcEndDeg = 246,
  maskBlur = 15,
  className,
}: AnimatedCLogoProps) {
  const rawId = useId();
  const uid = rawId.replace(/:/g, "");

  const ids = {
    clip: `circle-clip-${uid}`,
    mask: `axial-mask-${uid}`,
    blur: `axial-blur-${uid}`,
    grad: `c-gradient-${uid}`,
  };

  // Radius exceeds OUTER_RADIUS so the outer edge stays sharp when clipped,
  // while the straight axial boundaries at arcStartDeg / arcEndDeg blur softly.
  const maskSectorPath = describeSectorPath(
    CX,
    CY,
    OUTER_RADIUS + 90,
    arcStartDeg,
    arcEndDeg,
  );

  const rays = Array.from({ length: RAY_COUNT }, (_, i) => ({
    index: i,
    angle: i * (360 / RAY_COUNT),
    isYellow: i % 2 === 0,
  }));

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 400 400"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Animated C logo"
      className={className}
      style={
        {
          "--orbit-duration": `${rotationDuration}s`,
          "--scale-duration": `${scaleDuration}s`,
        } as React.CSSProperties
      }
    >
      <defs>
        {/* Sharp circular perimeter matching the white badge */}
        <clipPath id={ids.clip}>
          <circle cx={CX} cy={CY} r={OUTER_RADIUS} />
        </clipPath>

        {/* Static blur filter applied only to the mask sector (GPU-friendly) */}
        <filter
          id={ids.blur}
          filterUnits="userSpaceOnUse"
          x="-100"
          y="-100"
          width="600"
          height="600"
        >
          <feGaussianBlur stdDeviation={maskBlur} />
        </filter>

        {/* Axial visibility mask: white = visible along C, black = faded into white bg */}
        <mask
          id={ids.mask}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="400"
          height="400"
        >
          <rect x="0" y="0" width="400" height="400" fill="black" />
          <path d={maskSectorPath} fill="white" filter={`url(#${ids.blur})`} />
        </mask>

        {/* Blue gradient for the letter C */}
        <linearGradient
          id={ids.grad}
          x1="96"
          y1="200"
          x2="296"
          y2="200"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="oklch(75.63% 0.1263 244.05)" />
          <stop offset="55%" stopColor="oklch(68.21% 0.1388 241.12)" />
          <stop offset="100%" stopColor="oklch(63.59% 0.1406 242.03)" />
        </linearGradient>
      </defs>

      {/* White circular background */}
      <circle cx={CX} cy={CY} r={OUTER_RADIUS} fill="oklch(100% 0 0)" />

      {/* Clipped to outer circle + masked/blurred to the axial arc along C */}
      <g clipPath={`url(#${ids.clip})`}>
        <g mask={`url(#${ids.mask})`}>
          <g className={styles.raysOrbit}>
            {rays.map(({ index, angle, isYellow }) => (
              <g key={index} transform={`rotate(${angle} ${CX} ${CY})`}>
                <path
                  d={isYellow ? YELLOW_RAY_PATH : PURPLE_RAY_PATH}
                  fill={
                    isYellow
                      ? "oklch(80.45% 0.1591 87.07)"
                      : "oklch(73.24% 0.1622 323.62)"
                  }
                  className={styles.rayPulse}
                  style={{
                    animationDelay: `${round(-index * (scaleDuration / 6))}s`,
                  }}
                />
              </g>
            ))}
          </g>
        </g>
      </g>

      {/*
        Letter "C" foreground.
        Tip: Replace this <path> directly with the exact "C" path
        from your original SVG for 1:1 typography.
      */}
      <path
        d="M 286 92 L 286 164 L 272 164 C 268 130 244 110 210 110 C 160 110 132 146 132 200 C 132 254 162 290 212 290 C 246 290 268 274 284 252 L 296 262 C 276 292 246 310 208 310 C 140 310 96 264 96 200 C 96 136 138 90 204 90 C 234 90 254 98 268 108 L 270 92 Z"
        fill={`url(#${ids.grad})`}
      />
    </svg>
  );
}
