"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { Button } from "@coridawn/ui/components/ui/button";
import { XIcon } from "@coridawn/ui/components/ui/icons";
import { ScrollArea } from "@coridawn/ui/components/ui/scroll-area";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { cn } from "@coridawn/ui/lib/utils";
import type React from "react";

export const DialogCreateHandle: typeof DialogPrimitive.createHandle =
  DialogPrimitive.createHandle;

export const Dialog: typeof DialogPrimitive.Root = DialogPrimitive.Root;

export const DialogPortal: typeof DialogPrimitive.Portal =
  DialogPrimitive.Portal;

export function DialogTrigger(
  props: DialogPrimitive.Trigger.Props,
): React.ReactElement {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

export function DialogClose(
  props: DialogPrimitive.Close.Props,
): React.ReactElement {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

export function DialogBackdrop({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props): React.ReactElement {
  return (
    <DialogPrimitive.Backdrop
      className={cn(
        "fixed inset-0 z-50 bg-backdrop transition-opacity duration-normal ease-standard data-ending-style:opacity-0 data-starting-style:opacity-0 supports-[-webkit-touch-callout:none]:absolute",
        className,
      )}
      data-slot="dialog-backdrop"
      {...props}
    />
  );
}

export function DialogViewport({
  className,
  ...props
}: DialogPrimitive.Viewport.Props): React.ReactElement {
  return (
    <DialogPrimitive.Viewport
      className={cn(
        "fixed inset-0 z-50 grid grid-rows-[1fr_auto_1fr] justify-items-center p-4 sm:p-6",
        className,
      )}
      data-slot="dialog-viewport"
      {...props}
    />
  );
}

const DIALOG_SIZE_CLASSES = {
  sm: "max-w-md",
  small: "max-w-md",
  md: "max-w-xl",
  base: "max-w-xl",
  lg: "max-w-3xl",
  large: "max-w-3xl",
  xl: "max-w-5xl",
  "large-100": "max-w-5xl",
  full: "max-w-7xl",
  max: "max-w-7xl",
} as const;

export type DialogSize = keyof typeof DIALOG_SIZE_CLASSES;

export function DialogPopup({
  className,
  children,
  size = "md",
  padding = "base",
  showCloseButton = true,
  bottomStickOnMobile = true,
  closeProps,
  portalProps,
  ...props
}: DialogPrimitive.Popup.Props & {
  size?: DialogSize;
  padding?: "base" | "none";
  showCloseButton?: boolean;
  bottomStickOnMobile?: boolean;
  closeProps?: DialogPrimitive.Close.Props;
  portalProps?: DialogPrimitive.Portal.Props;
}): React.ReactElement {
  return (
    <DialogPortal {...portalProps}>
      <DialogBackdrop />
      <DialogViewport
        className={cn(
          bottomStickOnMobile &&
            "max-sm:grid-rows-[1fr_auto] max-sm:p-0 max-sm:pt-12",
        )}
      >
        <DialogPrimitive.Popup
          className={cn(
            "relative row-start-2 flex max-h-full min-h-0 w-full min-w-0 origin-center flex-col overflow-hidden rounded-modal bg-card text-foreground opacity-100 shadow-dialog outline-none transition-[scale,opacity,translate] duration-normal ease-standard will-change-transform data-nested-dialog-open:opacity-95 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-opacity sm:scale-[calc(1-0.1*var(--nested-dialogs,0))] motion-safe:sm:data-ending-style:scale-98 motion-safe:sm:data-starting-style:scale-98",
            DIALOG_SIZE_CLASSES[size],
            bottomStickOnMobile &&
              "max-sm:max-w-none max-sm:origin-bottom max-sm:rounded-t-modal max-sm:rounded-b-none motion-safe:max-sm:data-ending-style:translate-y-4 motion-safe:max-sm:data-starting-style:translate-y-4",
            className,
          )}
          data-padding={padding}
          data-slot="dialog-popup"
          {...props}
        >
          {children}
          {showCloseButton && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <DialogPrimitive.Close
                    aria-label="Close"
                    className="absolute top-5 end-5 z-10 size-8 rounded-full bg-surface-secondary text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                    data-slot="dialog-close"
                    render={<Button size="icon" variant="tertiary" />}
                    {...closeProps}
                  >
                    <XIcon className="size-4.5" aria-hidden="true" />
                  </DialogPrimitive.Close>
                }
              />
              <TooltipPopup side="bottom">Close</TooltipPopup>
            </Tooltip>
          )}
        </DialogPrimitive.Popup>
      </DialogViewport>
    </DialogPortal>
  );
}

export function DialogHeader({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div">): React.ReactElement {
  const defaultProps = {
    className: cn(
      "flex shrink-0 flex-col gap-1 border-0 bg-transparent px-6 pt-6 pb-2",
      className,
    ),
    "data-slot": "dialog-header",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

export function DialogToolbar({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div">): React.ReactElement {
  const defaultProps = {
    className: cn(
      "shrink-0 border-b border-border-subdued bg-surface px-card-pad py-3",
      className,
    ),
    "data-slot": "dialog-toolbar",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

export function DialogFooter({
  className,
  variant = "default",
  summary,
  children,
  render,
  ...props
}: useRender.ComponentProps<"div"> & {
  variant?: "default" | "divided";
  summary?: React.ReactNode;
}): React.ReactElement {
  const content = summary ? (
    <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 text-xs text-muted-foreground">{summary}</div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
        {children}
      </div>
    </div>
  ) : (
    children
  );

  const defaultProps = {
    className: cn(
      "flex shrink-0 flex-col-reverse gap-2 px-6 pb-6 pt-3 sm:flex-row sm:items-center sm:justify-end",
      variant === "default" && "border-0 bg-transparent",
      variant === "divided" &&
        "border-t border-border-subdued bg-surface-secondary py-3.5",
      className,
    ),
    "data-slot": "dialog-footer",
    children: content,
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

export function DialogTitle({
  className,
  ...props
}: DialogPrimitive.Title.Props): React.ReactElement {
  return (
    <DialogPrimitive.Title
      className={cn(
        "font-heading text-heading-sm font-semibold text-foreground",
        className,
      )}
      data-slot="dialog-title"
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props): React.ReactElement {
  return (
    <DialogPrimitive.Description
      className={cn("text-sm text-muted-foreground", className)}
      data-slot="dialog-description"
      {...props}
    />
  );
}

export function DialogPanel({
  className,
  padding = "base",
  scrollFade = true,
  render,
  ...props
}: useRender.ComponentProps<"div"> & {
  padding?: "base" | "none";
  scrollFade?: boolean;
}): React.ReactElement {
  const defaultProps = {
    className: cn(
      "text-body text-foreground",
      padding === "base" && "flex flex-col gap-5 px-6 py-4",
      className,
    ),
    "data-padding": padding,
    "data-slot": "dialog-panel",
  };

  return (
    <ScrollArea overscrollContain scrollFade={scrollFade}>
      {useRender({
        defaultTagName: "div",
        props: mergeProps<"div">(defaultProps, props),
        render,
      })}
    </ScrollArea>
  );
}

export {
  DialogPrimitive,
  DialogBackdrop as DialogOverlay,
  DialogPopup as DialogContent,
};
