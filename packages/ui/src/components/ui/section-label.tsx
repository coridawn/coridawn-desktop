import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import type * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export function SectionLabel({
  className,
  render,
  ...props
}: useRender.ComponentProps<"p">): React.ReactElement {
  const defaultProps = {
    className: cn(
      "font-semibold text-muted-foreground text-xs uppercase tracking-wide",
      className,
    ),
    "data-slot": "section-label",
  };
  return useRender({
    defaultTagName: "p",
    props: mergeProps<"p">(defaultProps, props),
    render,
  });
}
