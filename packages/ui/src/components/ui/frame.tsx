"use client";

import * as React from "react";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { InfoTooltip } from "@coridawn/ui/components/ui/info-tooltip";
import { cn } from "@coridawn/ui/lib/utils";

export type FrameVariant = "section" | "detached";

const FrameVariantContext = React.createContext<FrameVariant>("section");

export function Frame({
  className,
  variant = "section",
  interactive = false,
  render,
  ...props
}: useRender.ComponentProps<"div"> & {
  variant?: FrameVariant;
  interactive?: boolean;
}): React.ReactElement {
  const defaultProps = {
    className: cn(
      "relative flex min-w-0 flex-col",
      variant === "section" &&
        "rounded-frame bg-card text-card-foreground shadow-container",
      variant === "detached" && "gap-2",
      interactive && "cd-card-interactive",
      className,
    ),
    "data-slot": "frame",
    "data-variant": variant,
  };

  const rendered = useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });

  return (
    <FrameVariantContext.Provider value={variant}>
      {rendered}
    </FrameVariantContext.Provider>
  );
}

export function FramePanel({
  className,
  padding = "base",
  render,
  ...props
}: useRender.ComponentProps<"div"> & {
  padding?: "base" | "none";
}): React.ReactElement {
  const variant = React.useContext(FrameVariantContext);

  const defaultProps = {
    className: cn(
      "relative min-w-0 flex-1",
      variant === "detached" &&
        "rounded-frame bg-card text-card-foreground shadow-container",
      padding === "base" && "p-card-pad",
      className,
    ),
    "data-padding": padding,
    "data-slot": "frame-panel",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

export function FrameHeader({
  className,
  render,
  ...props
}: useRender.ComponentProps<"header">): React.ReactElement {
  const variant = React.useContext(FrameVariantContext);

  const defaultProps = {
    className: cn(
      "flex min-w-0 flex-col gap-1",
      variant === "section"
        ? "px-card-pad pt-card-pad pb-2"
        : "px-1 pb-2",
      className,
    ),
    "data-slot": "frame-header",
  };

  return useRender({
    defaultTagName: "header",
    props: mergeProps<"header">(defaultProps, props),
    render,
  });
}

export function FrameTitle({
  className,
  info,
  infoTitle,
  children,
  render,
  ...props
}: useRender.ComponentProps<"div"> & {
  info?: React.ReactNode;
  infoTitle?: string;
}): React.ReactElement {
  const titleNode = info ? (
    <span className="inline-flex items-center gap-1.5">
      <span>{children}</span>
      <InfoTooltip
        content={info}
        title={infoTitle}
        label={
          typeof children === "string"
            ? `About ${children}`
            : "Section information"
        }
      />
    </span>
  ) : (
    children
  );

  const defaultProps = {
    className: cn(
      "font-heading text-heading-sm font-semibold text-foreground",
      className,
    ),
    "data-slot": "frame-title",
    children: titleNode,
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

export function FrameDescription({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div">): React.ReactElement {
  const defaultProps = {
    className: cn("text-caption text-muted-foreground", className),
    "data-slot": "frame-description",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

export function FrameFooter({
  className,
  render,
  ...props
}: useRender.ComponentProps<"footer">): React.ReactElement {
  const variant = React.useContext(FrameVariantContext);

  const defaultProps = {
    className: cn(
      "flex items-center justify-between gap-2",
      variant === "section"
        ? "border-t border-border-subdued bg-surface-subdued px-card-pad py-3"
        : "px-1 pt-2",
      className,
    ),
    "data-slot": "frame-footer",
  };

  return useRender({
    defaultTagName: "footer",
    props: mergeProps<"footer">(defaultProps, props),
    render,
  });
}
