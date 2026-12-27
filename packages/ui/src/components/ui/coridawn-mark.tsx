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
      {/* Clean geometric dawn-wing emblem — legible down to 16px */}
      <path
        d="M15 16.5C15 10.6 10.6 6 5.5 6C4.7 6 4 6.7 4 7.5C4 12.6 8.6 17 14.5 17H15V16.5Z"
        fill="currentColor"
        fillOpacity={monochrome ? 1 : 0.95}
      />
      <path
        d="M17 16.5C17 10.6 21.4 6 26.5 6C27.3 6 28 6.7 28 7.5C28 12.6 23.4 17 17.5 17H17V16.5Z"
        fill="currentColor"
        fillOpacity={monochrome ? 1 : 0.95}
      />
      <path
        d="M14.8 18.2H11.5C8.5 18.2 6.2 20.6 6.2 23.6C6.2 24.4 6.8 25 7.6 25C11.4 25 14.5 22 14.8 18.2Z"
        fill="currentColor"
        fillOpacity={monochrome ? 1 : 0.58}
      />
      <path
        d="M17.2 18.2H20.5C23.5 18.2 25.8 20.6 25.8 23.6C25.8 24.4 25.2 25 24.4 25C20.6 25 17.5 22 17.2 18.2Z"
        fill="currentColor"
        fillOpacity={monochrome ? 1 : 0.58}
      />
    </svg>
  );
}
