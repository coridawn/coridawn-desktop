import { Loader2Icon } from "@indisoftpro/ui/components/ui/icons";
import type React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export function Spinner({
  className,
  ...props
}: React.ComponentProps<typeof Loader2Icon>): React.ReactElement {
  return (
    <Loader2Icon
      aria-label="Loading"
      className={cn("animate-spin", className)}
      role="status"
      {...props}
    />
  );
}
