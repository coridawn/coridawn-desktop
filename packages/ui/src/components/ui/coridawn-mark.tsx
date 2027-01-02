import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";

export interface CoridawnMarkProps extends Omit<
  React.ImgHTMLAttributes<HTMLImageElement>,
  "src" | "alt"
> {
  /** Render monochrome mark for subtle surfaces or full-color mark. */
  monochrome?: boolean;
}

/**
 * Primary brand icon mark rendered from the Coridawn SVG logo asset.
 */
export function CoridawnMark({
  className,
  monochrome = false,
  width = 40,
  height = 40,
  ...props
}: CoridawnMarkProps) {
  return (
    <img
      src="/coridawn-logo.svg"
      alt=""
      aria-hidden="true"
      width={width}
      height={height}
      decoding="async"
      className={cn(
        "size-10 shrink-0 object-contain select-none",
        monochrome && "brightness-0 dark:invert",
        className,
      )}
      {...props}
    />
  );
}

export interface CoridawnLogoProps extends Omit<
  React.ImgHTMLAttributes<HTMLImageElement>,
  "src" | "alt"
> {
  /** Accessible alt text for the full brand wordmark. */
  alt?: string;
}

/**
 * Full horizontal Coridawn v3 wordmark rendered from the trimmed transparent PNG asset.
 */
export function CoridawnLogo({
  className,
  alt = "Coridawn",
  width = 208,
  height = 36,
  ...props
}: CoridawnLogoProps) {
  return (
    <img
      src="/coridawn-wordmark.png"
      alt={alt}
      width={width}
      height={height}
      decoding="async"
      className={cn(
        "h-9 w-auto shrink-0 object-contain select-none",
        className,
      )}
      {...props}
    />
  );
}
