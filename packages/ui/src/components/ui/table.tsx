"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import type React from "react";
import { cn } from "@coridawn/ui/lib/utils";

export type TableVariant = "default" | "card";
export type TableDensity = "compact" | "comfortable" | "spacious";

export type TableProps = React.ComponentProps<"table"> & {
  variant?: TableVariant;
  fixedLayout?: boolean;
  borderless?: boolean;
  density?: TableDensity;
  stickyHeader?: boolean;
  render?: useRender.ComponentProps<"div">["render"];
};

export function Table({
  className,
  variant = "default",
  fixedLayout = false,
  borderless = false,
  density = "comfortable",
  stickyHeader = false,
  render,
  ...props
}: TableProps): React.ReactElement {
  const defaultProps = {
    children: (
      <table
        className={cn(
          "w-full caption-bottom in-data-[variant=card]:border-separate in-data-[variant=card]:border-spacing-0 text-table",
          fixedLayout && "table-fixed",
          className,
        )}
        data-density={density}
        data-slot="table"
        {...props}
      />
    ),
    className: cn(
      "relative w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring print:overflow-visible print:shadow-none",
      stickyHeader ? "overflow-auto" : "overflow-x-auto",
      borderless
        ? "bg-transparent shadow-none"
        : "rounded-card border-0 bg-card shadow-container has-[.remove-shadow]:shadow-none",
    ),
    "data-slot": "table-container",
    "data-variant": variant,
    tabIndex: 0,
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, {}),
    render,
  });
}

export function TableHeader({
  className,
  ...props
}: React.ComponentProps<"thead">): React.ReactElement {
  return (
    <thead
      className={cn(
        "bg-grid-header-bg border-b border-grid-border [&_tr]:border-b [&_tr]:border-grid-border",
        className,
      )}
      data-slot="table-header"
      {...props}
    />
  );
}

export function TableBody({
  className,
  ...props
}: React.ComponentProps<"tbody">): React.ReactElement {
  return (
    <tbody
      className={cn(
        "relative in-data-[variant=card]:*:[tr]:*:[td]:bg-card in-data-[variant=card]:*:[tr]:hover:*:[td]:bg-grid-row-hover in-data-[variant=card]:*:[tr]:data-[state=selected]:*:[td]:bg-grid-row-selected",
        className,
      )}
      data-slot="table-body"
      {...props}
    />
  );
}

export function TableFooter({
  className,
  ...props
}: React.ComponentProps<"tfoot">): React.ReactElement {
  return (
    <tfoot
      className={cn(
        "border-t border-grid-border bg-grid-header-bg font-medium [&>tr]:last:border-b-0",
        className,
      )}
      data-slot="table-footer"
      {...props}
    />
  );
}

export function TableRow({
  className,
  ...props
}: React.ComponentProps<"tr">): React.ReactElement {
  return (
    <tr
      className={cn(
        "relative border-b border-grid-border last:border-b-0 transition-colors hover:bg-grid-row-hover data-[selected=true]:bg-grid-row-selected data-[state=selected]:bg-grid-row-selected",
        className,
      )}
      data-slot="table-row"
      {...props}
    />
  );
}

export function TableHead({
  className,
  ...props
}: React.ComponentProps<"th">): React.ReactElement {
  return (
    <th
      className={cn(
        "h-9 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap bg-grid-header-bg px-3 text-left align-middle font-medium text-th has-[[role=checkbox]]:w-px last:has-[[role=checkbox]]:ps-0 first:has-[[role=checkbox]]:pe-0",
        className,
      )}
      data-slot="table-head"
      {...props}
    />
  );
}

export function TableCell({
  className,
  ...props
}: React.ComponentProps<"td">): React.ReactElement {
  return (
    <td
      className={cn(
        "min-w-0 overflow-hidden text-ellipsis whitespace-nowrap bg-clip-padding px-3 py-2 text-table in-data-[slot=table-footer]:py-3 align-middle has-[[role=checkbox]]:w-px has-[[role=checkbox]]:overflow-visible last:has-[[role=checkbox]]:ps-0 first:has-[[role=checkbox]]:pe-0 print:overflow-visible print:whitespace-normal",
        className,
      )}
      data-slot="table-cell"
      {...props}
    />
  );
}

export function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">): React.ReactElement {
  return (
    <caption
      className={cn(
        "in-data-[variant=card]:my-4 mt-4 text-muted-foreground text-sm",
        className,
      )}
      data-slot="table-caption"
      {...props}
    />
  );
}
