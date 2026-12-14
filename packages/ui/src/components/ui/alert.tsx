import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { buttonVariants } from "@coridawn/ui/components/ui/button";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  WarningCircleIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";

const ALERT_ICONS = {
  error: AlertTriangleIcon,
  info: WarningCircleIcon,
  success: CheckCircle2Icon,
  warning: AlertTriangleIcon,
} as const;

const alertVariants = cva(
  "@container/alert relative grid w-full grid-cols-1 items-start gap-x-2.5 gap-y-0.5 rounded-frame border-0 bg-card p-3.5 text-card-foreground text-label has-[>svg]:grid-cols-[auto_1fr] has-data-[slot=alert-dismiss]:grid-cols-[1fr_auto] has-[>svg]:has-data-[slot=alert-dismiss]:grid-cols-[auto_1fr_auto] [&>svg]:col-start-1 [&>svg]:row-start-1 [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0 @lg/alert:has-data-[slot=alert-action]:grid-cols-[1fr_auto] @lg/alert:has-[>svg]:has-data-[slot=alert-action]:grid-cols-[auto_1fr_auto] @lg/alert:has-[>svg]:has-data-[slot=alert-action]:has-data-[slot=alert-dismiss]:grid-cols-[auto_1fr_auto_auto]",
  {
    defaultVariants: {
      emphasis: "soft",
      variant: "default",
    },
    variants: {
      emphasis: {
        soft: "alert-soft",
        "left-accent":
          "alert-left-accent overflow-hidden bg-card text-foreground shadow-container",
      },
      variant: {
        default: "bg-card text-card-foreground [&>svg]:text-muted-foreground",
        error: "text-foreground [&>svg]:text-destructive",
        info: "text-foreground [&>svg]:text-info",
        success: "text-foreground [&>svg]:text-success",
        warning: "text-foreground [&>svg]:text-warning",
      },
    },
    compoundVariants: [
      {
        emphasis: "left-accent",
        variant: ["default", "error", "info", "success", "warning"],
        className: "bg-card text-foreground",
      },
    ],
  },
);

export function Alert({
  children,
  className,
  dismissible = false,
  emphasis,
  icon,
  onDismiss,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> &
  VariantProps<typeof alertVariants> & {
    dismissible?: boolean;
    icon?: React.ReactNode | boolean;
    onDismiss?: () => void;
  }): React.ReactElement {
  const DefaultIcon =
    variant && variant !== "default"
      ? ALERT_ICONS[variant as keyof typeof ALERT_ICONS]
      : null;

  let renderedIcon: React.ReactNode = null;
  if (icon === false) {
    renderedIcon = null;
  } else if (icon === true) {
    const FallbackIcon = DefaultIcon ?? WarningCircleIcon;
    renderedIcon = <FallbackIcon aria-hidden="true" />;
  } else if (icon !== undefined) {
    renderedIcon = icon;
  } else if (DefaultIcon) {
    renderedIcon = <DefaultIcon aria-hidden="true" />;
  }

  return (
    <div
      className={cn(alertVariants({ emphasis, variant }), className)}
      data-slot="alert"
      data-variant={variant ?? "default"}
      role="alert"
      {...props}
    >
      {renderedIcon}
      {children}
      {dismissible && (
        <button
          aria-label="Dismiss alert"
          className={cn(
            buttonVariants({ size: "icon", variant: "tertiary" }),
            "size-6 row-start-1 col-start-2 -me-1 -mt-0.5 justify-self-end [svg~&]:col-start-3 @lg/alert:[[data-slot=alert-action]~&]:col-start-3 @lg/alert:[svg~[data-slot=alert-action]~&]:col-start-4",
          )}
          data-slot="alert-dismiss"
          onClick={onDismiss}
          type="button"
        >
          <XIcon aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function AlertTitle({
  className,
  ...props
}: React.ComponentProps<"div">): React.ReactElement {
  return (
    <div
      className={cn(
        "row-start-1 col-start-1 text-sm font-semibold leading-5 text-foreground [svg~&]:col-start-2",
        className,
      )}
      data-slot="alert-title"
      {...props}
    />
  );
}

export function AlertDescription({
  className,
  ...props
}: React.ComponentProps<"div">): React.ReactElement {
  return (
    <div
      className={cn(
        "row-start-2 col-start-1 leading-relaxed text-xs text-muted-foreground [svg~&]:col-start-2",
        className,
      )}
      data-slot="alert-description"
      {...props}
    />
  );
}

export function AlertAction({
  className,
  ...props
}: React.ComponentProps<"div">): React.ReactElement {
  return (
    <div
      className={cn(
        "col-start-1 mt-2 flex flex-wrap items-center gap-1.5 justify-self-start [svg~&]:col-start-2 @lg/alert:row-start-1 @lg/alert:row-span-2 @lg/alert:col-start-2 @lg/alert:self-center @lg/alert:justify-self-end @lg/alert:mt-0 @lg/alert:[svg~&]:col-start-3",
        className,
      )}
      data-slot="alert-action"
      {...props}
    />
  );
}
