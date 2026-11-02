import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface CodeProps extends React.ComponentProps<"code"> {
  block?: boolean;
}

/**
 * The ONLY component in Indisoftpro allowed to render monospace text (`U2` / `M1` / `M2`).
 * Used strictly for technical identifiers (e-invoice IRN, Ack No, API keys, webhook secrets, JSON payloads).
 * Never use `<Code>` for invoice numbers, HSN codes, GSTINs, dates, quantities, or money.
 */
export function Code({
  block = false,
  className,
  children,
  ...props
}: CodeProps): React.ReactElement {
  if (block) {
    return (
      <pre
        data-code=""
        data-slot="code-block"
        className={cn(
          "overflow-x-auto rounded-md border border-border bg-tint p-3 font-mono text-xs leading-relaxed text-foreground",
          className,
        )}
      >
        <code data-code="" {...props}>
          {children}
        </code>
      </pre>
    );
  }

  return (
    <code
      data-code=""
      data-slot="code"
      className={cn(
        "inline-flex items-center rounded-[4px] border border-border/70 bg-tint px-1.5 py-0.5 font-mono text-xs text-foreground",
        className,
      )}
      {...props}
    >
      {children}
    </code>
  );
}
