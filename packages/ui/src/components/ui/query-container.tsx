"use client";

import type React from "react";
import { cn } from "@coridawn/ui/lib/utils";

export interface QueryContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  containerName?: string;
  children?: React.ReactNode;
}

/**
 * Coridawn UI QueryContainer establishing a CSS inline-size container-query boundary.
 */
export function QueryContainer({
  containerName,
  className,
  style,
  children,
  ...rest
}: QueryContainerProps): React.ReactElement {
  return (
    <div
      data-slot="query-container"
      className={cn("min-w-0", className)}
      style={{
        containerType: "inline-size",
        containerName: containerName || undefined,
        ...style,
      }}
      {...rest}
    >
      {children}
    </div>
  );
}
