"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import type React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { ColumnTypeIcon } from "@coridawn/ui/components/ui/column-type-icon";
import type { ColumnDataType } from "@coridawn/ui/components/data-grid/types";

export type TableVariant = "default" | "card";
export type TableDensity = "compact" | "comfortable" | "spacious";

export type TableProps = React.ComponentProps<"table"> & {
  variant?: TableVariant;
  fixedLayout?: boolean;
  borderless?: boolean;
  borderedCells?: boolean;
  density?: TableDensity;
  stickyHeader?: boolean;
  render?: useRender.ComponentProps<"div">["render"];
};

export function Table({
  className,
  variant = "default",
  fixedLayout = false,
  borderless = false,
  borderedCells = false,
  density = "comfortable",
  stickyHeader = false,
  render,
  ...props
}: TableProps): React.ReactElement {
  const explicitLabel =
    typeof props["aria-label"] === "string" && props["aria-label"].trim()
      ? props["aria-label"].trim()
      : undefined;
  const hasRegionLabel = Boolean(explicitLabel || props["aria-labelledby"]);

  const defaultProps = {
    children: (
      <table
        className={cn(
          "w-full caption-bottom in-data-[variant=card]:border-separate in-data-[variant=card]:border-spacing-0 text-table",
          fixedLayout && "table-fixed",
          borderedCells &&
            "[&_th:not(:last-child)]:border-e [&_th:not(:last-child)]:border-grid-cell-divider [&_td:not(:last-child)]:border-e [&_td:not(:last-child)]:border-grid-cell-divider",
          className,
        )}
        data-bordered-cells={borderedCells ? "true" : undefined}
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
        : "rounded-frame bg-card shadow-container",
    ),
    "data-slot": "table-container",
    "data-variant": variant,
    ...(hasRegionLabel
      ? {
          role: "region",
          "aria-label": explicitLabel,
          "aria-labelledby": props["aria-labelledby"],
          tabIndex: 0,
        }
      : {}),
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
        "bg-grid-header-bg border-b border-grid-border-strong [&_tr]:border-b [&_tr]:border-grid-border-strong",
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
        "border-t border-grid-border-strong bg-grid-header-bg font-medium [&>tr]:last:border-b-0",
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

export type TableHeadProps = React.ComponentProps<"th"> & {
  /** Renders the shared Airtable-style typed column icon to the left of the header label. */
  dataType?: ColumnDataType | string;
};

export function TableHead({
  className,
  dataType,
  children,
  scope = "col",
  ...props
}: TableHeadProps): React.ReactElement {
  const isRight =
    typeof className === "string" && /\btext-right\b/.test(className);
  return (
    <th
      scope={scope}
      className={cn(
        "h-8 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap bg-grid-header-bg border-b border-grid-border-strong px-2.5 text-left align-middle font-medium text-xs text-foreground/85 has-[[role=checkbox]]:w-px has-[[role=checkbox]]:overflow-visible has-[[role=checkbox]]:leading-none last:has-[[role=checkbox]]:ps-0 first:has-[[role=checkbox]]:pe-0",
        className,
      )}
      data-slot="table-head"
      {...props}
    >
      {dataType ? (
        <span
          className={cn(
            "inline-flex min-w-0 items-center gap-1.5",
            isRight && "justify-end",
          )}
        >
          <ColumnTypeIcon dataType={dataType} />
          <span className="truncate">{children}</span>
        </span>
      ) : (
        children
      )}
    </th>
  );
}

export function TableCell({
  className,
  ...props
}: React.ComponentProps<"td">): React.ReactElement {
  return (
    <td
      className={cn(
        "min-w-0 overflow-hidden text-ellipsis whitespace-nowrap bg-clip-padding px-2.5 py-1 text-label in-data-[slot=table-footer]:py-1.5 align-middle has-[[role=checkbox]]:w-px has-[[role=checkbox]]:overflow-visible has-[[role=checkbox]]:leading-none last:has-[[role=checkbox]]:ps-0 first:has-[[role=checkbox]]:pe-0 print:overflow-visible print:whitespace-normal",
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
