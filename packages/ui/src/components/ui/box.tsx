"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import {
  BACKGROUND_MAP,
  BORDER_COLOR_MAP,
  buildContainerQueryCss,
  parseResponsiveValue,
  resolveAccessibilityAttributes,
  resolveBorderShorthand,
  resolveBorderStyleToken,
  resolveBorderWidthToken,
  resolveRadiusToken,
  resolveSpaceToken,
  type AccessibilityProps,
  type BackgroundColorKeyword,
  type BorderShorthand,
  type BoxBorderRadii,
  type BoxBorderStyles,
  type BoxBorderWidthKeyword,
  type ColorKeyword,
  type MaybeAllValuesShorthandProperty,
  type MaybeResponsive,
  type MaybeTwoValuesShorthandProperty,
  type PaddingKeyword,
  type SizeUnits,
  type SizeUnitsOrAuto,
  type SizeUnitsOrNone,
} from "@coridawn/ui/lib/coridawn-layout";

export interface BoxProps
  extends Omit<React.HTMLAttributes<HTMLElement>, "role">,
    AccessibilityProps {
  background?: BackgroundColorKeyword;
  blockSize?: SizeUnitsOrAuto;
  inlineSize?: SizeUnitsOrAuto;
  minBlockSize?: SizeUnits;
  maxBlockSize?: SizeUnitsOrNone;
  minInlineSize?: SizeUnits;
  maxInlineSize?: SizeUnitsOrNone;
  border?: BorderShorthand;
  borderColor?: "" | ColorKeyword;
  borderRadius?: MaybeAllValuesShorthandProperty<BoxBorderRadii>;
  borderStyle?: "" | MaybeAllValuesShorthandProperty<BoxBorderStyles>;
  borderWidth?: "" | MaybeAllValuesShorthandProperty<BoxBorderWidthKeyword>;
  display?: MaybeResponsive<"auto" | "none">;
  overflow?: "visible" | "hidden";
  padding?: MaybeResponsive<MaybeAllValuesShorthandProperty<PaddingKeyword>>;
  paddingBlock?: MaybeResponsive<
    "" | MaybeTwoValuesShorthandProperty<PaddingKeyword>
  >;
  paddingBlockStart?: MaybeResponsive<"" | PaddingKeyword>;
  paddingBlockEnd?: MaybeResponsive<"" | PaddingKeyword>;
  paddingInline?: MaybeResponsive<
    "" | MaybeTwoValuesShorthandProperty<PaddingKeyword>
  >;
  paddingInlineStart?: MaybeResponsive<"" | PaddingKeyword>;
  paddingInlineEnd?: MaybeResponsive<"" | PaddingKeyword>;
}

/**
 * Coridawn UI Box container primitive with flow-relative layout props,
 * spacing/radius/border shorthands, `@container` support, and ARIA mapping.
 */
export function Box({
  accessibilityLabel,
  accessibilityRole = "generic",
  accessibilityVisibility = "visible",
  background = "transparent",
  blockSize,
  inlineSize,
  minBlockSize,
  maxBlockSize,
  minInlineSize,
  maxInlineSize,
  border,
  borderColor,
  borderRadius,
  borderStyle,
  borderWidth,
  display = "auto",
  overflow,
  padding,
  paddingBlock,
  paddingBlockStart,
  paddingBlockEnd,
  paddingInline,
  paddingInlineStart,
  paddingInlineEnd,
  className,
  style,
  children,
  ...rest
}: BoxProps): React.ReactElement {
  const reactId = React.useId().replace(/:/g, "");
  const { tag, ariaProps, visibilityClass } = resolveAccessibilityAttributes({
    accessibilityLabel,
    accessibilityRole,
    accessibilityVisibility,
  });

  const baseBorder = resolveBorderShorthand(border);

  const respDisplay = parseResponsiveValue(display, (v) =>
    v === "none" ? "none" : "block",
  );
  const respPad = parseResponsiveValue(padding, resolveSpaceToken);
  const respPadBlock = parseResponsiveValue(
    paddingBlock || undefined,
    resolveSpaceToken,
  );
  const respPadBlockStart = parseResponsiveValue(
    paddingBlockStart || undefined,
    resolveSpaceToken,
  );
  const respPadBlockEnd = parseResponsiveValue(
    paddingBlockEnd || undefined,
    resolveSpaceToken,
  );
  const respPadInline = parseResponsiveValue(
    paddingInline || undefined,
    resolveSpaceToken,
  );
  const respPadInlineStart = parseResponsiveValue(
    paddingInlineStart || undefined,
    resolveSpaceToken,
  );
  const respPadInlineEnd = parseResponsiveValue(
    paddingInlineEnd || undefined,
    resolveSpaceToken,
  );

  const containerCss = buildContainerQueryCss(reactId, [
    { cssProp: "display", parsed: respDisplay },
    { cssProp: "padding", parsed: respPad },
    { cssProp: "padding-block", parsed: respPadBlock },
    { cssProp: "padding-block-start", parsed: respPadBlockStart },
    { cssProp: "padding-block-end", parsed: respPadBlockEnd },
    { cssProp: "padding-inline", parsed: respPadInline },
    { cssProp: "padding-inline-start", parsed: respPadInlineStart },
    { cssProp: "padding-inline-end", parsed: respPadInlineEnd },
  ]);

  const computedStyle: React.CSSProperties = {
    backgroundColor:
      background !== "transparent" ? BACKGROUND_MAP[background] : undefined,
    blockSize,
    inlineSize,
    minBlockSize,
    maxBlockSize,
    minInlineSize,
    maxInlineSize,
    borderWidth: borderWidth
      ? resolveBorderWidthToken(borderWidth)
      : baseBorder.borderWidth,
    borderStyle: borderStyle
      ? resolveBorderStyleToken(borderStyle)
      : baseBorder.borderStyle ?? (borderWidth ? "solid" : undefined),
    borderColor: borderColor
      ? BORDER_COLOR_MAP[borderColor]
      : baseBorder.borderColor ?? (borderWidth ? "var(--border)" : undefined),
    borderRadius: borderRadius ? resolveRadiusToken(borderRadius) : undefined,
    overflow,
    display: respDisplay
      ? respDisplay.fallback
      : display === "none"
        ? "none"
        : undefined,
    padding: respPad ? respPad.fallback : resolveSpaceToken(padding),
    paddingBlock: respPadBlock
      ? respPadBlock.fallback
      : resolveSpaceToken(paddingBlock || undefined),
    paddingBlockStart: respPadBlockStart
      ? respPadBlockStart.fallback
      : resolveSpaceToken(paddingBlockStart || undefined),
    paddingBlockEnd: respPadBlockEnd
      ? respPadBlockEnd.fallback
      : resolveSpaceToken(paddingBlockEnd || undefined),
    paddingInline: respPadInline
      ? respPadInline.fallback
      : resolveSpaceToken(paddingInline || undefined),
    paddingInlineStart: respPadInlineStart
      ? respPadInlineStart.fallback
      : resolveSpaceToken(paddingInlineStart || undefined),
    paddingInlineEnd: respPadInlineEnd
      ? respPadInlineEnd.fallback
      : resolveSpaceToken(paddingInlineEnd || undefined),
    ...style,
  };

  const Component = tag as React.ElementType;

  return (
    <>
      {containerCss ? <style>{containerCss}</style> : null}
      <Component
        data-slot="box"
        data-p-id={containerCss ? reactId : undefined}
        className={cn(visibilityClass, className)}
        style={computedStyle}
        {...ariaProps}
        {...rest}
      >
        {children}
      </Component>
    </>
  );
}
