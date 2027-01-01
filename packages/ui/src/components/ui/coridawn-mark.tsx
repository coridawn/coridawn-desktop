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
 * Primary brand mark rendered from the official Coridawn PNG logo asset.
 */
export function CoridawnMark({
  className,
  monochrome = false,
  width = 28,
  height = 28,
  ...props
}: CoridawnMarkProps) {
  return (
    <img
      src="/coridawn-logo.png"
      alt=""
      aria-hidden="true"
      width={width}
      height={height}
      decoding="async"
      className={cn(
        "size-5 shrink-0 object-contain select-none",
        monochrome && "brightness-0 dark:invert",
        className,
      )}
      {...props}
    />
  );
}
