"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import {
  CORIDAWN_MOTION_PALETTES,
  CORIDAWN_PATHS,
  FULL_VIEWBOX,
  type CoridawnMotionPaletteId,
} from "./coridawn-logo-paths";

export type CoridawnMotionTile = "none" | "light" | "mist" | "plum";
export type CoridawnMotionMode = "sunrise-once" | "continuous" | "still";

export interface CoridawnMotionLogoProps {
  /** Square icon size in px (when `variant="icon"`). */
  size?: number;
  /** Explicit width in px (used for `variant="full"`). */
  width?: number;
  /** Explicit height in px (used for `variant="full"`). */
  height?: number;
  /** Icon mark (C + sun + rays) or full Coridawn wordmark. */
  variant?: "icon" | "full";
  /** Colour palette preset (defaults to Soft dawn). */
  palette?: CoridawnMotionPaletteId;
  /** Optional rounded tile backdrop. */
  tile?: CoridawnMotionTile;
  /**
   * - `sunrise-once`: Plays sunrise once on mount, then rests calmly until `active` is true.
   * - `continuous`: Loops fluid sun and orbiting rays continuously.
   * - `still`: Renders the static resting frame.
   */
  mode?: CoridawnMotionMode;
  /** When true (e.g. Scout is working/open), runs continuous motion in `sunrise-once` mode. */
  active?: boolean;
  /** Increment to replay the left-to-right sunrise animation. */
  replayKey?: number;
  /** Accessible label for the rendered canvas. */
  ariaLabel?: string;
  className?: string;
}

const VERTEX_SHADER =
  "attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x,-p.y)*.5+.5;gl_Position=vec4(p,0.,1.);}";

const FRAGMENT_SHADER = `precision mediump float;
varying vec2 v;
uniform float t;
uniform vec3 a,b,c;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float m(vec2 p){return .62*n(p)+.28*n(p*2.03+3.1)+.1*n(p*4.01+7.7);}
void main(){
  vec2 p=v*1.7;
  vec2 q=vec2(m(p+vec2(t*.09,-t*.05)),m(p+vec2(5.2,1.3)+vec2(-t*.06,t*.08)));
  vec2 r=vec2(m(p+1.6*q+vec2(1.7,9.2)+t*.07),m(p+1.6*q+vec2(8.3,2.8)-t*.05));
  float f=m(p+1.8*r);
  vec3 col=mix(a,b,smoothstep(.34,.72,f));
  col=mix(col,c,smoothstep(.42,.8,r.x)*.45);
  col=mix(col,c,(1.-smoothstep(0.,.7,distance(v,vec2(.08,.52))))*.65);
  col=mix(col,b,(1.-smoothstep(0.,.55,distance(v,vec2(.9,.25))))*.45);
  gl_FragColor=vec4(col,1.);
}`;

const TILE_CLASSES: Record<CoridawnMotionTile, string> = {
  none: "",
  light: "rounded-xl bg-paper shadow-100",
  mist: "rounded-xl bg-surface-secondary shadow-100",
  plum: "rounded-xl shadow-100",
};

const ease = (k: number) => (k < 0 ? 0 : k > 1 ? 1 : 1 - Math.pow(1 - k, 3));
const smooth = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

function toCanvasColor([r, g, b]: readonly [number, number, number]): string {
  const hex = [r, g, b]
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
  return String.fromCharCode(35) + hex;
}

interface LogoGeometry {
  sunBox: DOMRect;
  sx: number;
  sy: number;
  iconViewBox: readonly [number, number, number, number];
  step: number;
  sunPath: Path2D;
  cPath: Path2D;
  rayPath: Path2D;
  wordPaths: Path2D[];
}

function buildGeometry(): LogoGeometry | null {
  if (typeof document === "undefined" || typeof Path2D === "undefined") {
    return null;
  }
  const ns = "http://www.w3.org/2000/svg";
  const tmp = document.createElementNS(ns, "svg");
  tmp.style.cssText =
    "position:absolute;width:0;height:0;visibility:hidden;pointer-events:none";
  document.body.appendChild(tmp);

  const measure = (d: string) => {
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", d);
    tmp.appendChild(p);
    const b = p.getBBox();
    p.remove();
    return b;
  };

  try {
    const sunBox = measure(CORIDAWN_PATHS[0]!);
    const sx = sunBox.x + sunBox.width / 2;
    const sy = sunBox.y + sunBox.height / 2;
    const cBox = measure(CORIDAWN_PATHS[1]!);

    const rays = CORIDAWN_PATHS.slice(2, 5)
      .map((d) => {
        const b = measure(d);
        const x = b.x + b.width / 2 - sx;
        const y = b.y + b.height / 2 - sy;
        return {
          d,
          a: Math.atan2(y, x),
          right: b.x + b.width,
        };
      })
      .sort((a, b) => a.a - b.a);

    const mid = rays[1]!;
    const step = (rays[2]!.a - rays[0]!.a) / 2;
    const right = Math.max(...rays.map((r) => r.right));
    const side = Math.max(right - cBox.x, cBox.height) * 1.24;
    const iconViewBox = [
      (cBox.x + right) / 2 - side / 2,
      sy - side / 2,
      side,
      side,
    ] as const;

    return {
      sunBox,
      sx,
      sy,
      iconViewBox,
      step,
      sunPath: new Path2D(CORIDAWN_PATHS[0]!),
      cPath: new Path2D(CORIDAWN_PATHS[1]!),
      rayPath: new Path2D(mid.d),
      wordPaths: CORIDAWN_PATHS.slice(5).map((d) => new Path2D(d)),
    };
  } finally {
    tmp.remove();
  }
}

/**
 * Animated Coridawn v3 brand logo with a WebGL fluid-shader sun,
 * left-to-right sunrise arrival, and slowly orbiting blurred rays.
 */
export function CoridawnMotionLogo({
  size = 40,
  width,
  height,
  variant = "icon",
  palette = "soft-dawn",
  tile = "none",
  mode = "sunrise-once",
  active = false,
  replayKey = 0,
  ariaLabel = "Coridawn logo",
  className,
}: CoridawnMotionLogoProps) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const w = variant === "full" ? (width ?? 360) : size;
  const h =
    variant === "full"
      ? (height ?? Math.round((w * FULL_VIEWBOX[3]) / FULL_VIEWBOX[2]))
      : size;

  const stateRef = React.useRef({
    mode,
    active,
    palette,
    tile,
    variant,
    startTime: 0,
    elapsed: 0,
  });

  stateRef.current.mode = mode;
  stateRef.current.active = active;
  stateRef.current.palette = palette;
  stateRef.current.tile = tile;
  stateRef.current.variant = variant;

  React.useEffect(() => {
    stateRef.current.startTime = stateRef.current.elapsed;
  }, [replayKey]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const geom = buildGeometry();
    if (!geom) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));

    const glCanvas = document.createElement("canvas");
    glCanvas.width = 200;
    glCanvas.height = 200;
    const gl = glCanvas.getContext("webgl", { preserveDrawingBuffer: true });

    let program: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;
    let uniforms: {
      t: WebGLUniformLocation | null;
      a: WebGLUniformLocation | null;
      b: WebGLUniformLocation | null;
      c: WebGLUniformLocation | null;
    } | null = null;

    if (gl) {
      const compile = (type: number, src: string) => {
        const shader = gl.createShader(type);
        if (!shader) return null;
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        return shader;
      };
      const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      program = gl.createProgram();
      if (vs && fs && program) {
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        gl.useProgram(program);
        buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([-1, -1, 3, -1, -1, 3]),
          gl.STATIC_DRAW,
        );
        const loc = gl.getAttribLocation(program, "p");
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        uniforms = {
          t: gl.getUniformLocation(program, "t"),
          a: gl.getUniformLocation(program, "a"),
          b: gl.getUniformLocation(program, "b"),
          c: gl.getUniformLocation(program, "c"),
        };
      }
    }

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let lastNow: number | null = null;
    let cancelled = false;

    const renderFrame = (now: number) => {
      if (cancelled) return;
      const st = stateRef.current;
      const pal =
        CORIDAWN_MOTION_PALETTES[st.palette] ??
        CORIDAWN_MOTION_PALETTES["soft-dawn"];

      const shouldAnimate =
        !reducedMotion &&
        st.mode !== "still" &&
        (st.mode === "continuous" ||
          st.active ||
          st.elapsed - st.startTime < 2.9);

      if (lastNow !== null && shouldAnimate) {
        st.elapsed += Math.min(0.05, (now - lastNow) / 1000);
      }
      lastNow = now;

      const el =
        reducedMotion || st.mode === "still" ? 99 : st.elapsed - st.startTime;
      const rise = ease(el / 2);

      if (gl && uniforms) {
        gl.uniform1f(uniforms.t, st.elapsed + 1.4);
        gl.uniform3fv(uniforms.a, pal.sunRgb[0]);
        gl.uniform3fv(uniforms.b, pal.sunRgb[1]);
        gl.uniform3fv(uniforms.c, pal.sunRgb[2]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }

      const vb = st.variant === "full" ? FULL_VIEWBOX : geom.iconViewBox;
      const scale = canvas.width / vb[2];
      const darkTile = st.variant === "icon" && st.tile === "plum";
      const inkColor = toCanvasColor(darkTile ? pal.lightInkRgb : pal.inkRgb);
      const wordColor = toCanvasColor(pal.wordRgb);

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(scale, 0, 0, scale, -vb[0] * scale, -vb[1] * scale);

      // Sun clipped inside the C oval, sliding in left-to-right on sunrise
      ctx.save();
      ctx.clip(geom.sunPath);
      ctx.translate(-(1 - rise) * geom.sunBox.width * 1.15, 0);
      ctx.clip(geom.sunPath);
      if (gl && uniforms) {
        ctx.drawImage(
          glCanvas,
          geom.sunBox.x - 1,
          geom.sunBox.y - 1,
          geom.sunBox.width + 2,
          geom.sunBox.height + 2,
        );
      } else {
        const grad = ctx.createLinearGradient(
          geom.sunBox.x,
          geom.sunBox.y,
          geom.sunBox.x + geom.sunBox.width,
          geom.sunBox.y + geom.sunBox.height,
        );
        grad.addColorStop(0, toCanvasColor(pal.sunRgb[2]));
        grad.addColorStop(0.55, toCanvasColor(pal.sunRgb[0]));
        grad.addColorStop(1, toCanvasColor(pal.sunRgb[1]));
        ctx.fillStyle = grad;
        ctx.fill(geom.sunPath);
      }
      ctx.restore();

      // Orbiting rays blurring and fading softly beyond the C axial ends
      const turn =
        st.mode === "continuous" || st.active
          ? el > 2.6
            ? ((el - 2.6) * geom.step) / 3.2
            : 0
          : 0;
      const off = turn % geom.step;
      const dx = -(1 - rise) * geom.sunBox.width * 0.35;

      for (let k = -3; k <= 3; k++) {
        const rel = k * geom.step + off;
        const vis =
          1 - smooth((Math.abs(rel) - geom.step * 1.05) / (geom.step * 0.75));
        const born = smooth((el - 1.1 - (k + 1) * 0.22) / 0.6);
        const alpha = vis * (Math.abs(k) < 2 ? born : smooth((el - 2) / 0.6));
        if (alpha <= 0.01) continue;

        ctx.save();
        ctx.globalAlpha = alpha;
        if (alpha < 0.98 && "filter" in ctx) {
          ctx.filter = `blur(${(1 - alpha) * 2.2 * scale}px)`;
        }
        ctx.translate(geom.sx + dx, geom.sy);
        ctx.rotate(rel - (1 - born) * 0.5);
        ctx.translate(-geom.sx, -geom.sy);
        ctx.fillStyle = inkColor;
        ctx.fill(geom.rayPath);
        ctx.restore();
      }

      // Foreground C letterform
      ctx.fillStyle = inkColor;
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = 3.2;
      ctx.fill(geom.cPath);
      ctx.stroke(geom.cPath);

      // Full wordmark glyphs
      if (st.variant === "full") {
        ctx.fillStyle = wordColor;
        for (const p of geom.wordPaths) {
          ctx.fill(p);
        }
      }

      if (shouldAnimate || st.mode === "continuous" || st.active) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (gl) {
        if (buffer) gl.deleteBuffer(buffer);
        if (program) gl.deleteProgram(program);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    };
  }, [w, h, mode, active, palette, tile, variant, replayKey]);

  if (tile === "none") {
    return (
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={ariaLabel}
        style={{ width: w, height: h }}
        className={cn("block shrink-0", className)}
      />
    );
  }

  const activePal =
    CORIDAWN_MOTION_PALETTES[palette] ?? CORIDAWN_MOTION_PALETTES["soft-dawn"];
  return (
    <span
      className={cn(
        "inline-grid shrink-0 place-items-center",
        TILE_CLASSES[tile],
        className,
      )}
      style={{
        ...(variant === "icon"
          ? { width: w + 8, height: h + 8 }
          : { padding: "6px 12px" }),
        ...(tile === "plum"
          ? { backgroundColor: activePal.inkOklch }
          : undefined),
      }}
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={ariaLabel}
        style={{ width: w, height: h }}
        className="block"
      />
    </span>
  );
}
