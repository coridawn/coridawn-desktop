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

export interface StackProps extends BoxProps {
  direction?: MaybeResponsive<"block" | "inline">;
  gap?: MaybeResponsive<GapKeyword>;
  rowGap?: MaybeResponsive<GapKeyword>;
  columnGap?: MaybeResponsive<GapKeyword>;
  alignItems?: React.CSSProperties["alignItems"];
  justifyContent?: React.CSSProperties["justifyContent"];
  alignContent?: React.CSSProperties["alignContent"];
}

function mapDirectionToFlex(dir: string): string {
  return dir === "inline" ? "row" : "column";
}

/**
 * Coridawn UI Stack flex container (`block` vertical or `inline` wrapping row).
 */
export function Stack({
  direction = "block",
  gap,
  rowGap,
  columnGap,
  alignItems,
  justifyContent,
  alignContent,
  className,
  style,
  children,
  ...boxProps
}: StackProps): React.ReactElement {
  const reactId = React.useId().replace(/:/g, "");

  const respDir = parseResponsiveValue(direction, mapDirectionToFlex);
  const respGap = parseResponsiveValue(gap, resolveSpaceToken);
  const respRowGap = parseResponsiveValue(rowGap, resolveSpaceToken);
  const respColGap = parseResponsiveValue(columnGap, resolveSpaceToken);

  const containerCss = buildContainerQueryCss(reactId, [
    { cssProp: "flex-direction", parsed: respDir },
    { cssProp: "gap", parsed: respGap },
    { cssProp: "row-gap", parsed: respRowGap },
    { cssProp: "column-gap", parsed: respColGap },
  ]);

  const flexDirection = (
    respDir ? (respDir.fallback ?? "column") : mapDirectionToFlex(direction)
  ) as React.CSSProperties["flexDirection"];

  return (
    <>
      {containerCss ? <style>{containerCss}</style> : null}
      <Box
        data-slot="stack"
        data-p-id={containerCss ? reactId : undefined}
        className={cn(
          "flex",
          flexDirection === "row" && "flex-wrap",
          className,
        )}
        style={{
          flexDirection,
          flexWrap: flexDirection === "row" ? "wrap" : undefined,
          gap: respGap ? respGap.fallback : resolveSpaceToken(gap),
          rowGap: respRowGap ? respRowGap.fallback : resolveSpaceToken(rowGap),
          columnGap: respColGap
            ? respColGap.fallback
            : resolveSpaceToken(columnGap),
          alignItems,
          justifyContent,
          alignContent,
          ...style,
        }}
        {...boxProps}
      >
        {children}
      </Box>
    </>
  );
}
