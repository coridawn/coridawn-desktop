import type * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";

export interface SpinnerProps extends React.ComponentProps<"svg"> {
  weight?: string;
}

function Spinner({
  className,
  weight: _weight,
  "aria-hidden": ariaHidden,
  "aria-label": ariaLabel,
  ...props
}: SpinnerProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      role={ariaHidden ? undefined : "img"}
      aria-label={ariaHidden ? undefined : (ariaLabel ?? "Loading")}
      aria-hidden={ariaHidden}
      data-slot="coridawn-spinner"
      className={cn("size-4.5 shrink-0 text-current", className)}
      {...props}
    >
      {/* Subtle orbital halo track */}
      <circle
        cx="12"
        cy="12"
        r="9.75"
        stroke="currentColor"
        strokeOpacity="0.16"
        strokeWidth="1.65"
      />
      {/* Elastic kinetic orbital sweep */}
      <g className="cd-spinner-orbit">
        <circle
          cx="12"
          cy="12"
          r="9.75"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          className="cd-spinner-arc"
        />
      </g>
    </svg>
  );
}

export { Spinner };
