"use client";

import { Field as FieldPrimitive } from "@base-ui/react/field";
import type React from "react";
import { InfoTooltip } from "@coridawn/ui/components/ui/info-tooltip";
import { cn } from "@coridawn/ui/lib/utils";

export function Field({
  className,
  ...props
}: FieldPrimitive.Root.Props): React.ReactElement {
  return (
    <FieldPrimitive.Root
      className={cn(
        "flex w-full min-w-0 flex-col items-start gap-label-gap",
        className,
      )}
      data-slot="field"
      {...props}
    />
  );
}

export interface FieldLabelProps extends FieldPrimitive.Label.Props {
  required?: boolean;
  optional?: boolean;
  /** Moves verbose accounting/GST explanations into an inline InfoTooltip */
  info?: React.ReactNode;
  infoTitle?: string;
  /** Optional right-aligned micro-action (e.g. "Manage", "Reset") */
  action?: React.ReactNode;
}

export function FieldLabel({
  className,
  children,
  required = false,
  optional = false,
  info,
  infoTitle,
  action,
  ...props
}: FieldLabelProps): React.ReactElement {
  const labelText = typeof children === "string" ? children : undefined;
  const hasExtras = optional || info !== undefined || action !== undefined;

  const labelEl = (
    <FieldPrimitive.Label
      className={cn(
        "inline-flex items-center gap-1 font-medium text-label text-foreground data-disabled:opacity-64",
        hasExtras && "truncate",
        className,
      )}
      data-slot="field-label"
      {...props}
    >
      {children}
      {required ? (
        <span aria-hidden="true" className="ms-0.5 text-critical">
          *
        </span>
      ) : null}
    </FieldPrimitive.Label>
  );

  if (!hasExtras) {
    return labelEl;
  }

  return (
    <div
      data-slot="field-label-row"
      className="flex min-h-5 w-full items-center justify-between gap-2"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        {labelEl}
        {optional ? (
          <span className="shrink-0 text-2xs font-normal text-muted-foreground">
            Optional
          </span>
        ) : null}
        {info ? (
          <InfoTooltip
            title={infoTitle}
            content={info}
            label={labelText ? `About ${labelText}` : "Field information"}
          />
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function FieldItem({
  className,
  ...props
}: FieldPrimitive.Item.Props): React.ReactElement {
  return (
    <FieldPrimitive.Item
      className={cn("flex w-full", className)}
      data-slot="field-item"
      {...props}
    />
  );
}

export function FieldDescription({
  className,
  ...props
}: FieldPrimitive.Description.Props): React.ReactElement {
  return (
    <FieldPrimitive.Description
      className={cn("text-meta", className)}
      data-slot="field-description"
      {...props}
    />
  );
}

export function FieldError({
  className,
  ...props
}: FieldPrimitive.Error.Props): React.ReactElement {
  return (
    <FieldPrimitive.Error
      className={cn("text-caption font-medium text-destructive", className)}
      data-slot="field-error"
      {...props}
    />
  );
}

export interface FormFieldProps {
  id?: string;
  label: React.ReactNode;
  required?: boolean;
  optional?: boolean;
  info?: React.ReactNode;
  infoTitle?: string;
  action?: React.ReactNode;
  /** Keep concise (single short line <= 60 chars). Put detailed guidance in `info`. */
  hint?: React.ReactNode;
  error?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/**
 * Canonical form field layout wrapper built directly on Field + FieldLabel + InfoTooltip.
 */
export function FormField({
  id,
  label,
  required,
  optional,
  info,
  infoTitle,
  action,
  hint,
  error,
  children,
  className,
}: FormFieldProps): React.ReactElement {
  return (
    <Field data-slot="form-field" className={cn("gap-1.5", className)}>
      <FieldLabel
        htmlFor={id}
        required={required}
        optional={optional}
        info={info}
        infoTitle={infoTitle}
        action={action}
      >
        {label}
      </FieldLabel>

      {children}

      {error ? (
        <p role="alert" className="text-caption text-critical">
          {error}
        </p>
      ) : hint ? (
        <p className="text-caption text-muted-foreground">{hint}</p>
      ) : null}
    </Field>
  );
}

export const FieldControl: typeof FieldPrimitive.Control =
  FieldPrimitive.Control;
export const FieldValidity: typeof FieldPrimitive.Validity =
  FieldPrimitive.Validity;

export { FieldPrimitive };
