"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import {
  ILLUSTRATION_META,
  ILLUSTRATION_NAMES,
  ILLUSTRATION_SRC,
  type IllustrationAccentRamp,
  type IllustrationMeta,
  type IllustrationName,
  type IllustrationStatus,
} from "./illustration-registry";

export {
  ILLUSTRATION_META,
  ILLUSTRATION_NAMES,
  ILLUSTRATION_SRC,
  type IllustrationAccentRamp,
  type IllustrationMeta,
  type IllustrationName,
  type IllustrationStatus,
};

export type IllustrationSize = "xs" | "sm" | "md" | "lg";

const ILLUSTRATION_SIZE_PX: Record<
  IllustrationSize,
  { width: number; height: number }
> = {
  xs: { width: 96, height: 72 },
  sm: { width: 120, height: 90 },
  md: { width: 184, height: 138 },
  lg: { width: 240, height: 180 },
};

export interface IllustrationProps {
  name: IllustrationName;
  size?: IllustrationSize;
  /** Decorative by default (alt="", aria-hidden). Provide alt only when the image adds meaning not in adjacent text. */
  alt?: string;
  className?: string;
  /** Optional fallback rendered if the WebP asset has not been generated yet. */
  fallback?: React.ReactNode;
}

export function Illustration({
  name,
  size = "md",
  alt,
  className,
  fallback = null,
}: IllustrationProps): React.ReactElement | null {
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    setFailed(false);
  }, [name]);

  if (failed) {
    return fallback ? <>{fallback}</> : null;
  }

  const dims = ILLUSTRATION_SIZE_PX[size];
  const isDecorative = !alt;

  return (
    <img
      src={ILLUSTRATION_SRC[name]}
      width={dims.width}
      height={dims.height}
      alt={alt ?? ""}
      aria-hidden={isDecorative ? true : undefined}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
      data-slot="illustration"
      data-illustration={name}
      data-illustration-kind="webp"
      className={cn(
        "select-none object-contain cd-motion-scale-fade shrink-0",
        className,
      )}
    />
  );
}
