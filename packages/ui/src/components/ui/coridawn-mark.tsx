import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";

export interface CoridawnMarkProps extends React.SVGProps<SVGSVGElement> {
  /** Render monochrome currentColor mark or subtle layered wing opacity. */
  monochrome?: boolean;
}

/**
 * Coridawn brand insignia — stylized aberrant male chalkhill blue butterfly.
 * Uses currentColor and semantic opacity strictly (no hex/rgb literals).
 */
export function CoridawnMark({
  className,
  monochrome = false,
  ...props
}: CoridawnMarkProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn("size-5 shrink-0", className)}
      {...props}
    >
      {/* Upper forewings */}
      <path
        d="M15.4 15.2C13.6 10.6 8.2 6.8 4.4 8.2C2.2 9 2.4 12.6 4.8 14.8C7.6 17.4 12 16.8 15.4 15.2Z"
        fill="currentColor"
        fillOpacity={monochrome ? 1 : 0.92}
      />
      <path
        d="M16.6 15.2C18.4 10.6 23.8 6.8 27.6 8.2C29.8 9 29.6 12.6 27.2 14.8C24.4 17.4 20 16.8 16.6 15.2Z"
        fill="currentColor"
        fillOpacity={monochrome ? 1 : 0.92}
      />
      {/* Lower hindwings (aberrant streaked symmetry) */}
      <path
        d="M15.2 16.4C12.4 16.9 7.8 18 6.4 21.2C5.4 23.5 7.4 25.4 9.8 24.4C12.6 23.2 14.4 20 15.2 16.4Z"
        fill="currentColor"
        fillOpacity={monochrome ? 0.9 : 0.65}
      />
      <path
        d="M16.8 16.4C19.6 16.9 24.2 18 25.6 21.2C26.6 23.5 24.6 25.4 22.2 24.4C19.4 23.2 17.6 20 16.8 16.4Z"
        fill="currentColor"
        fillOpacity={monochrome ? 0.9 : 0.65}
      />
      {/* Central thorax & delicate antennae */}
      <rect x="15.1" y="10.8" width="1.8" height="12.4" rx="0.9" fill="currentColor" />
      <path
        d="M15.5 11.2L13 7.6M16.5 11.2L19 7.6"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
