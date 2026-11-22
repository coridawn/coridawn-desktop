import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { buttonVariants } from "@indisoftpro/ui/components/ui/button";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  WarningCircleIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";

const ALERT_ICONS = {
  error: AlertTriangleIcon,
  info: WarningCircleIcon,
  success: CheckCircleIcon,
  warning: AlertTriangleIcon,
} as const;

const alertVariants = cva(
  "relative grid w-full items-start gap-x-2.5 rounded-card border-0 bg-card p-card-pad-sm text-card-foreground text-label has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] sm:has-data-[slot=alert-action]:grid-cols-[1fr_auto] sm:has-[>svg]:has-data-[slot=alert-action]:grid-cols-[calc(var(--spacing)*4)_1fr_auto] [&>svg]:mt-0.5 [&>svg]:size-4.5",
  {
    compoundVariants: [
      {
        emphasis: "left-accent",
        variant: "default",
        className:
          "border-s-[length:var(--alert-accent-width,3px)] border-s-border",
      },
      {
        emphasis: "left-accent",
        variant: "error",
        className:
          "border-s-[length:var(--alert-accent-width,3px)] border-s-destructive",
      },
      {
        emphasis: "left-accent",
        variant: "info",
        className:
          "border-s-[length:var(--alert-accent-width,3px)] border-s-info",
      },
      {
        emphasis: "left-accent",
        variant: "success",
        className:
          "border-s-[length:var(--alert-accent-width,3px)] border-s-success",
      },
      {
        emphasis: "left-accent",
        variant: "warning",
        className:
          "border-s-[length:var(--alert-accent-width,3px)] border-s-warning",
      },
    ],
    defaultVariants: {
      emphasis: "soft",
      variant: "default",
    },
    variants: {
      emphasis: {
        soft: "",
        "left-accent": "",
      },
      variant: {
        default: "bg-card text-card-foreground [&>svg]:text-muted-foreground",
        error:
          "bg-badge-critical/25 text-badge-critical-foreground [&>svg]:text-destructive",
        info: "bg-badge-info/25 text-badge-info-foreground [&>svg]:text-info",
        success:
          "bg-badge-success/25 text-badge-success-foreground [&>svg]:text-success",
        warning:
          "bg-badge-warning/25 text-badge-warning-foreground [&>svg]:text-warning",
      },
    },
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
    renderedIcon = <FallbackIcon aria-hidden="true" weight="fill" />;
  } else if (icon !== undefined) {
    renderedIcon = icon;
  } else if (DefaultIcon) {
    renderedIcon = <DefaultIcon aria-hidden="true" weight="fill" />;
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
            buttonVariants({ size: "icon-xs", variant: "ghost" }),
            "justify-self-end sm:col-start-3 sm:row-start-1",
          )}
          data-slot="alert-dismiss"
          onClick={onDismiss}
          type="button"
        >
          <XIcon aria-hidden="true" className="size-4" />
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
      className={cn("font-medium [svg~&]:col-start-2", className)}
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
        "flex flex-col gap-2.5 text-xs text-muted-foreground [svg~&]:col-start-2",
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
        "flex flex-wrap gap-1.5 max-sm:col-span-full max-sm:mt-1.5 max-sm:justify-self-start sm:row-start-1 sm:row-end-3 sm:self-center sm:[[data-slot=alert-description]~&]:col-start-2 sm:[[data-slot=alert-title]~&]:col-start-2 sm:[svg~&]:col-start-2 sm:[svg~[data-slot=alert-description]~&]:col-start-3 sm:[svg~[data-slot=alert-title]~&]:col-start-3",
        className,
      )}
      data-slot="alert-action"
      {...props}
    />
  );
}
