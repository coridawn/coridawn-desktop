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
} from "@indisoftpro/ui/components/ui/card";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@indisoftpro/ui/components/ui/collapsible";
import { ChevronDownIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface FormCardProps {
  children: React.ReactNode;
  id?: string;
  highlighted?: boolean;
  className?: string;
}

/**
 * Semantic Polaris v2 section card built directly on Card primitives.
 */
export function FormCard({
  children,
  id,
  highlighted = false,
  className,
}: FormCardProps): React.ReactElement {
  return (
    <Card
      id={id}
      data-slot="form-card"
      className={cn(
        "min-w-0 gap-y-3 bg-card shadow-none",
        highlighted && "ring-2 ring-ring",
        className,
      )}
    >
      {children}
    </Card>
  );
}

export interface FormCardHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  badge?: React.ReactNode;
  className?: string;
}

export function FormCardHeader({
  title,
  description,
  action,
  badge,
  className,
}: FormCardHeaderProps): React.ReactElement {
  return (
    <CardHeader className={cn("p-0!", className)}>
      <div className="flex flex-col gap-0.5 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-lg font-medium text-foreground">
            {title}
          </CardTitle>
          {badge}
        </div>
        {description ? (
          <CardDescription className="text-xs text-muted-foreground">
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
  return (
    <CardPanel
      className={cn(
        "flex flex-col gap-4 rounded-frame shadow-container",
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
        "justify-between gap-3 border-t border-border bg-muted/30 pt-3",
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
    <FormCard id={id} className={className}>
      <Collapsible open={open} onOpenChange={handleOpenChange}>
        <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 p-card-pad-sm text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-medium text-foreground">
                {title}
              </span>
              {badge}
            </div>
            {description ? (
              <span className="text-xs text-muted-foreground">
                {description}
              </span>
            ) : null}
          </div>
          <ChevronDownIcon
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <CardPanel className="flex flex-col gap-4 border-t border-border pt-4">
            {children}
          </CardPanel>
        </CollapsiblePanel>
      </Collapsible>
    </FormCard>
  );
}
