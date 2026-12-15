"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Box, type BoxProps } from "@coridawn/ui/components/ui/box";
import {
  buildContainerQueryCss,
  parseResponsiveValue,
  resolveSpaceToken,
  type GapKeyword,
  type MaybeResponsive,
} from "@coridawn/ui/lib/coridawn-layout";

export interface GridProps extends BoxProps {
  gridTemplateColumns?: MaybeResponsive<string>;
  gridTemplateRows?: MaybeResponsive<string>;
  gap?: MaybeResponsive<GapKeyword>;
  rowGap?: MaybeResponsive<GapKeyword>;
  columnGap?: MaybeResponsive<GapKeyword>;
  alignItems?: React.CSSProperties["alignItems"];
  justifyItems?: React.CSSProperties["justifyItems"];
  alignContent?: React.CSSProperties["alignContent"];
  justifyContent?: React.CSSProperties["justifyContent"];
}

/**
 * Coridawn UI CSS Grid layout primitive with `@container` responsive tracks and gaps.
 */
export function Grid({
  gridTemplateColumns,
  gridTemplateRows,
  gap,
  rowGap,
  columnGap,
  alignItems,
  justifyItems,
  alignContent,
  justifyContent,
  className,
  style,
  children,
  ...boxProps
}: GridProps): React.ReactElement {
  const reactId = React.useId().replace(/:/g, "");

  const respCols = parseResponsiveValue(gridTemplateColumns);
  const respRows = parseResponsiveValue(gridTemplateRows);
  const respGap = parseResponsiveValue(gap, resolveSpaceToken);
  const respRowGap = parseResponsiveValue(rowGap, resolveSpaceToken);
  const respColGap = parseResponsiveValue(columnGap, resolveSpaceToken);

  const containerCss = buildContainerQueryCss(reactId, [
    { cssProp: "grid-template-columns", parsed: respCols },
    { cssProp: "grid-template-rows", parsed: respRows },
    { cssProp: "gap", parsed: respGap },
    { cssProp: "row-gap", parsed: respRowGap },
    { cssProp: "column-gap", parsed: respColGap },
  ]);

  return (
    <>
      {containerCss ? <style>{containerCss}</style> : null}
      <Box
        data-slot="grid"
        data-p-id={containerCss ? reactId : undefined}
        className={cn("grid", className)}
        style={{
          gridTemplateColumns: respCols
            ? respCols.fallback
            : gridTemplateColumns,
          gridTemplateRows: respRows ? respRows.fallback : gridTemplateRows,
          gap: respGap ? respGap.fallback : resolveSpaceToken(gap),
          rowGap: respRowGap ? respRowGap.fallback : resolveSpaceToken(rowGap),
          columnGap: respColGap
            ? respColGap.fallback
            : resolveSpaceToken(columnGap),
          alignItems,
          justifyItems,
          alignContent,
          justifyContent,
          ...style,
        }}
        {...boxProps}
      >
        {children}
      </Box>
    </>
  );
}

export interface GridItemProps extends BoxProps {
  gridColumn?: MaybeResponsive<string>;
  gridRow?: MaybeResponsive<string>;
}

/**
 * Coridawn UI GridItem placement wrapper supporting responsive `@container` column/row spans.
 */
export function GridItem({
  gridColumn,
  gridRow,
  style,
  children,
  ...boxProps
}: GridItemProps): React.ReactElement {
  const reactId = React.useId().replace(/:/g, "");
  const respCol = parseResponsiveValue(gridColumn);
  const respRow = parseResponsiveValue(gridRow);

  const containerCss = buildContainerQueryCss(reactId, [
    { cssProp: "grid-column", parsed: respCol },
    { cssProp: "grid-row", parsed: respRow },
  ]);

  return (
    <>
      {containerCss ? <style>{containerCss}</style> : null}
      <Box
        data-slot="grid-item"
        data-p-id={containerCss ? reactId : undefined}
        style={{
          gridColumn: respCol ? respCol.fallback : gridColumn,
          gridRow: respRow ? respRow.fallback : gridRow,
          ...style,
        }}
        {...boxProps}
      >
        {children}
      </Box>
    </>
  );
}
