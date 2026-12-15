"use client";

import * as React from "react";
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@coridawn/ui/components/ui/card";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@coridawn/ui/components/ui/collapsible";
import { ChevronDownIcon } from "@coridawn/ui/components/ui/icons";
import { InfoTooltip } from "@coridawn/ui/components/ui/info-tooltip";
import { cn } from "@coridawn/ui/lib/utils";

export type FormCardVariant = "card" | "labeled";

const FormCardVariantContext = React.createContext<FormCardVariant>("card");

export interface FormCardProps {
  children: React.ReactNode;
  id?: string;
  highlighted?: boolean;
  variant?: FormCardVariant;
  className?: string;
}

/**
 * Semantic Coridawn UI section card built directly on Card primitives.
 * - `variant="card"` (default): single unified rounded-frame white container with shadow-container.
 * - `variant="labeled"`: transparent wrapper where header sits cleanly above shadowed FormCardBody.
 */
export function FormCard({
  children,
  id,
  highlighted = false,
  variant = "card",
  className,
}: FormCardProps): React.ReactElement {
  return (
    <FormCardVariantContext.Provider value={variant}>
      <Card
        id={id}
        data-slot="form-card"
        data-variant={variant}
        className={cn(
          "min-w-0",
          variant === "card"
            ? "overflow-hidden rounded-frame bg-card shadow-container"
            : "gap-y-2.5 bg-transparent shadow-none",
          highlighted && "ring-2 ring-ring",
          className,
        )}
      >
        {children}
      </Card>
    </FormCardVariantContext.Provider>
  );
}

export interface FormCardHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  info?: React.ReactNode;
  infoTitle?: string;
  action?: React.ReactNode;
  badge?: React.ReactNode;
  className?: string;
}

export function FormCardHeader({
  title,
  description,
  info,
  infoTitle,
  action,
  badge,
  className,
}: FormCardHeaderProps): React.ReactElement {
  const variant = React.useContext(FormCardVariantContext);

  return (
    <CardHeader
      className={cn(
        variant === "card"
          ? "border-b border-border-subdued bg-surface-subdued px-card-pad py-3.5"
          : "p-0",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <CardTitle className="font-heading text-heading-sm font-semibold text-foreground">
            {title}
          </CardTitle>
          {info ? (
            <InfoTooltip
              content={info}
              title={infoTitle}
              label={
                typeof title === "string"
                  ? `About ${title}`
                  : "Section information"
              }
            />
          ) : null}
          {badge}
        </div>
        {description ? (
          <CardDescription className="text-caption text-muted-foreground">
            {description}
          </CardDescription>
        ) : null}
      </div>
      {action ? <CardAction>{action}</CardAction> : null}
    </CardHeader>
  );
}

export interface FormCardBodyProps {
  children: React.ReactNode;
  className?: string;
}

export function FormCardBody({
  children,
  className,
}: FormCardBodyProps): React.ReactElement {
  const variant = React.useContext(FormCardVariantContext);

  return (
    <CardPanel
      style={{ containerType: "inline-size" }}
      className={cn(
        "flex flex-col gap-4",
        variant === "labeled" && "rounded-frame bg-card shadow-container",
        className,
      )}
    >
      {children}
    </CardPanel>
  );
}

export function FormCardFooter({
  children,
  className,
}: FormCardBodyProps): React.ReactElement {
  return (
    <CardFooter
      className={cn(
        "justify-between gap-3 border-t border-border-subdued bg-surface-subdued py-3",
        className,
      )}
    >
      {children}
    </CardFooter>
  );
}

export interface FormCardCollapsibleProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
  id?: string;
  className?: string;
}

/**
 * Progressive-disclosure FormCard backed by Base UI Collapsible so optional/advanced
 * Indian statutory sections stay out of beginners' way while remaining 1-click accessible.
 */
export function FormCardCollapsible({
  title,
  description,
  badge,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  children,
  id,
  className,
}: FormCardCollapsibleProps): React.ReactElement {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;

  const handleOpenChange = React.useCallback(
    (next: boolean) => {
      if (!isControlled) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  return (
    <FormCard id={id} variant="card" className={className}>
      <Collapsible open={open} onOpenChange={handleOpenChange}>
        <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 bg-surface-subdued px-card-pad py-3.5 text-left transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-heading text-heading-sm font-semibold text-foreground">
                {title}
              </span>
              {badge}
            </div>
            {description ? (
              <span className="text-caption text-muted-foreground">
                {description}
              </span>
            ) : null}
          </div>
          <ChevronDownIcon
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform duration-normal ease-standard motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <CardPanel className="flex flex-col gap-4 border-t border-border-subdued pt-4">
            {children}
          </CardPanel>
        </CollapsiblePanel>
      </Collapsible>
    </FormCard>
  );
}
