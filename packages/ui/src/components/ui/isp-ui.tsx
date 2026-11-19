"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Button, type ButtonProps } from "@indisoftpro/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@indisoftpro/ui/components/ui/field";
import { Input, type InputSize } from "@indisoftpro/ui/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@indisoftpro/ui/components/ui/input-group";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { Badge, type BadgeProps } from "@indisoftpro/ui/components/reui/badge";
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronsUpDownIcon,
  InfoIcon,
  PlusIcon,
  SearchIcon,
  TriangleAlertIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";

/* -------------------------------------------------------------------------- */
/*  IspProvider — Global Admin UI Configuration Context                        */
/* -------------------------------------------------------------------------- */

export type IspDensity = "compact" | "comfortable";

export interface IspI18nLabels {
  searchPlaceholder: string;
  emptyTitle: string;
  emptyDescription: string;
  dismissLabel: string;
  createLabel: string;
}

export interface IspContextValue {
  locale: string;
  density: IspDensity;
  setDensity: (density: IspDensity) => void;
  i18n: IspI18nLabels;
}

const DEFAULT_ISP_I18N: IspI18nLabels = {
  searchPlaceholder: "Search...",
  emptyTitle: "No records found",
  emptyDescription: "Adjust your filters or add a new record to get started.",
  dismissLabel: "Dismiss",
  createLabel: "Create new",
};

const IspContext = React.createContext<IspContextValue>({
  locale: "en-IN",
  density: "comfortable",
  setDensity: () => {},
  i18n: DEFAULT_ISP_I18N,
});

export function useIspContext(): IspContextValue {
  return React.useContext(IspContext);
}

export interface IspProviderProps {
  children: React.ReactNode;
  locale?: string;
  defaultDensity?: IspDensity;
  i18n?: Partial<IspI18nLabels>;
}

/**
 * Self-hosted root UI context for Indisoftpro admin workspaces.
 * Supplies locale, density preferences, and shared UI labels without external scripts.
 */
export function IspProvider({
  children,
  locale = "en-IN",
  defaultDensity = "comfortable",
  i18n,
}: IspProviderProps): React.ReactElement {
  const [density, setDensity] = React.useState<IspDensity>(defaultDensity);

  const mergedI18n = React.useMemo<IspI18nLabels>(
    () => ({ ...DEFAULT_ISP_I18N, ...i18n }),
    [i18n],
  );

  const value = React.useMemo<IspContextValue>(
    () => ({ locale, density, setDensity, i18n: mergedI18n }),
    [locale, density, mergedI18n],
  );

  return <IspContext.Provider value={value}>{children}</IspContext.Provider>;
}

/* -------------------------------------------------------------------------- */
/*  IspBadge & IspButton                                                       */
/* -------------------------------------------------------------------------- */

export type IspBadgeTone =
  "neutral" | "info" | "success" | "warning" | "caution" | "critical" | "ai";

const BADGE_TONE_TO_VARIANT: Record<IspBadgeTone, BadgeProps["variant"]> = {
  neutral: "secondary",
  info: "info-light",
  success: "success-light",
  warning: "warning-light",
  caution: "caution-light",
  critical: "destructive-light",
  ai: "ai-light",
};

export interface IspBadgeProps extends Omit<BadgeProps, "variant"> {
  tone?: IspBadgeTone;
}

export function IspBadge({
  tone = "neutral",
  size = "default",
  radius = "default",
  ...props
}: IspBadgeProps): React.ReactElement {
  return (
    <Badge
      variant={BADGE_TONE_TO_VARIANT[tone]}
      size={size}
      radius={radius}
      {...props}
    />
  );
}

export type IspButtonProps = ButtonProps;

export function IspButton({
  variant = "secondary",
  size = "default",
  primaryCta = false,
  ...props
}: IspButtonProps): React.ReactElement {
  return (
    <Button variant={variant} size={size} primaryCta={primaryCta} {...props} />
  );
}

/* -------------------------------------------------------------------------- */
/*  IspStack & IspGrid — Structured Layout Primitives                          */
/* -------------------------------------------------------------------------- */

const STACK_GAP_CLASSES = {
  none: "gap-0",
  xs: "gap-1",
  sm: "gap-2",
  md: "gap-4",
  lg: "gap-6",
} as const;

export interface IspStackProps extends React.ComponentProps<"div"> {
  direction?: "block" | "inline";
  gap?: keyof typeof STACK_GAP_CLASSES;
  align?: "start" | "center" | "end" | "stretch" | "baseline";
  justify?: "start" | "center" | "end" | "between";
  wrap?: boolean;
}

export function IspStack({
  direction = "block",
  gap = "md",
  align,
  justify,
  wrap = false,
  className,
  ...props
}: IspStackProps): React.ReactElement {
  return (
    <div
      data-slot="isp-stack"
      className={cn(
        "flex",
        direction === "block" ? "flex-col" : "flex-row",
        STACK_GAP_CLASSES[gap],
        align === "start" && "items-start",
        align === "center" && "items-center",
        align === "end" && "items-end",
        align === "stretch" && "items-stretch",
        align === "baseline" && "items-baseline",
        justify === "start" && "justify-start",
        justify === "center" && "justify-center",
        justify === "end" && "justify-end",
        justify === "between" && "justify-between",
        wrap && "flex-wrap",
        className,
      )}
      {...props}
    />
  );
}

const GRID_COLS_CLASSES = {
  1: "grid-cols-1",
  2: "grid-cols-1 md:grid-cols-2",
  3: "grid-cols-1 md:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
} as const;

export interface IspGridProps extends React.ComponentProps<"div"> {
  columns?: keyof typeof GRID_COLS_CLASSES;
  gap?: keyof typeof STACK_GAP_CLASSES;
}

export function IspGrid({
  columns = 2,
  gap = "md",
  className,
  ...props
}: IspGridProps): React.ReactElement {
  return (
    <div
      data-slot="isp-grid"
      className={cn(
        "grid",
        GRID_COLS_CLASSES[columns],
        STACK_GAP_CLASSES[gap],
        className,
      )}
      {...props}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*  IspPage, IspSection, IspCard                                               */
/* -------------------------------------------------------------------------- */

export interface IspPageProps {
  title: string;
  subtitle?: string;
  badge?: { label: string; tone?: IspBadgeTone };
  backHref?: string;
  backLabel?: string;
  onBack?: () => void;
  primaryAction?: React.ReactNode;
  secondaryActions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function IspPage({
  title,
  subtitle,
  badge,
  backHref,
  backLabel = "Back",
  onBack,
  primaryAction,
  secondaryActions,
  children,
  className,
}: IspPageProps): React.ReactElement {
  return (
    <div
      data-slot="isp-page"
      className={cn(
        "mx-auto flex w-full max-w-page flex-col gap-6 px-6 py-5 max-sm:px-4",
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="flex min-w-0 items-start gap-3">
          {backHref ? (
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={backLabel}
              render={<a href={backHref} />}
              className="mt-0.5 rounded-lg"
            >
              <ArrowLeftIcon className="size-4" />
            </Button>
          ) : onBack ? (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={backLabel}
              onClick={onBack}
              className="mt-0.5 rounded-lg"
            >
              <ArrowLeftIcon className="size-4" />
            </Button>
          ) : null}

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-heading font-semibold tracking-tight text-foreground">
                {title}
              </h1>
              {badge && <IspBadge tone={badge.tone}>{badge.label}</IspBadge>}
            </div>
            {subtitle && (
              <p className="text-sm text-muted-foreground">{subtitle}</p>
            )}
          </div>
        </div>

        {(secondaryActions || primaryAction) && (
          <div className="flex flex-wrap items-center gap-2">
            {secondaryActions}
            {primaryAction}
          </div>
        )}
      </header>

      <div className="flex flex-col gap-6">{children}</div>
    </div>
  );
}

export interface IspCardProps {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  footer?: React.ReactNode;
  subduedFooter?: boolean;
  padding?: "default" | "compact" | "none";
  children: React.ReactNode;
  className?: string;
}

export function IspCard({
  title,
  description,
  action,
  footer,
  subduedFooter = true,
  padding = "default",
  children,
  className,
}: IspCardProps): React.ReactElement {
  const hasHeader = Boolean(title || description || action);

  return (
    <Card
      data-slot="isp-card"
      className={cn(
        "overflow-hidden rounded-card border-0 bg-card shadow-container",
        className,
      )}
    >
      {hasHeader && (
        <CardHeader
          className={cn(
            "flex flex-row items-start justify-between gap-3 border-b border-border/60",
            padding === "compact"
              ? "p-[var(--space-card-pad-sm)]"
              : "p-[var(--space-card-pad)]",
          )}
        >
          <div className="min-w-0 space-y-0.5">
            {title && (
              <CardTitle className="text-sm font-semibold text-foreground">
                {title}
              </CardTitle>
            )}
            {description && (
              <CardDescription className="text-xs text-muted-foreground">
                {description}
              </CardDescription>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </CardHeader>
      )}

      <CardContent
        className={cn(
          padding === "none" && "p-0",
          padding === "compact" && "p-4",
          padding === "default" && "p-5",
        )}
      >
        {children}
      </CardContent>

      {footer && (
        <CardFooter
          className={cn(
            "border-t border-border/60 px-5 py-3 text-xs text-muted-foreground",
            subduedFooter && "bg-surface-subdued",
          )}
        >
          {footer}
        </CardFooter>
      )}
    </Card>
  );
}

export interface IspSectionProps {
  id?: string;
  heading: string;
  description?: string;
  action?: React.ReactNode;
  annotated?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function IspSection({
  id,
  heading,
  description,
  action,
  annotated = false,
  children,
  className,
}: IspSectionProps): React.ReactElement {
  if (annotated) {
    return (
      <section
        aria-labelledby={id}
        data-slot="isp-section"
        className={cn(
          "grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-8",
          className,
        )}
      >
        <div className="space-y-1.5 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h2 id={id} className="text-sm font-semibold text-foreground">
              {heading}
            </h2>
            {action}
          </div>
          {description && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        <div className="lg:col-span-8">{children}</div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby={id}
      data-slot="isp-section"
      className={cn("flex flex-col gap-3", className)}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 id={id} className="text-sm font-semibold text-foreground">
            {heading}
          </h2>
          {description && (
            <p className="text-xs text-muted-foreground">{description}</p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  IspBanner — Status Alert Banner                                            */
/* -------------------------------------------------------------------------- */

export type IspBannerTone = "info" | "success" | "warning" | "critical";

const BANNER_VARIANT_MAP = {
  info: "info",
  success: "success",
  warning: "warning",
  critical: "error",
} as const;

export interface IspBannerProps {
  tone?: IspBannerTone;
  title?: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  onDismiss?: () => void;
  className?: string;
}

export function IspBanner({
  tone = "info",
  title,
  children,
  action,
  onDismiss,
  className,
}: IspBannerProps): React.ReactElement {
  const { i18n } = useIspContext();

  const Icon =
    tone === "success"
      ? CheckIcon
      : tone === "warning" || tone === "critical"
        ? TriangleAlertIcon
        : InfoIcon;

  return (
    <Alert
      variant={BANNER_VARIANT_MAP[tone]}
      className={cn("rounded-card border-0 shadow-banner", className)}
    >
      <Icon className="size-4" />
      {title && (
        <AlertTitle className="text-sm font-semibold">{title}</AlertTitle>
      )}
      {children && (
        <AlertDescription className="text-xs">{children}</AlertDescription>
      )}
      {(action || onDismiss) && (
        <AlertAction className="items-center gap-1.5">
          {action}
          {onDismiss && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={i18n.dismissLabel}
              onClick={onDismiss}
            >
              <XIcon className="size-3.5" />
            </Button>
          )}
        </AlertAction>
      )}
    </Alert>
  );
}

/* -------------------------------------------------------------------------- */
/*  IspTextField & IspSelectField & IspComboboxField                           */
/* -------------------------------------------------------------------------- */

export interface IspTextFieldProps {
  id?: string;
  name?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: React.HTMLInputTypeAttribute;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  helpText?: string;
  error?: string | null;
  disabled?: boolean;
  required?: boolean;
  size?: InputSize;
  numeric?: boolean;
  className?: string;
}

export function IspTextField({
  id,
  name,
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  inputMode,
  prefix,
  suffix,
  helpText,
  error,
  disabled = false,
  required = false,
  size = "default",
  numeric = false,
  className,
}: IspTextFieldProps): React.ReactElement {
  const generatedId = React.useId();
  const fieldId = id ?? generatedId;
  const hasAddon = Boolean(prefix || suffix);

  return (
    <Field invalid={Boolean(error)} disabled={disabled} className={className}>
      <FieldLabel htmlFor={fieldId} className="text-xs font-medium">
        <span>{label}</span>
        {required && (
          <span className="text-destructive" aria-hidden="true">
            *
          </span>
        )}
      </FieldLabel>

      {hasAddon ? (
        <InputGroup
          data-size={size === "sm" ? "sm" : undefined}
          className="w-full"
        >
          {prefix && (
            <InputGroupAddon align="inline-start">
              <InputGroupText className="text-xs font-medium">
                {prefix}
              </InputGroupText>
            </InputGroupAddon>
          )}
          <InputGroupInput
            id={fieldId}
            name={name}
            type={type}
            inputMode={inputMode}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            disabled={disabled}
            required={required}
            aria-invalid={Boolean(error) || undefined}
            size={size}
            className={cn(numeric && "tabular-nums text-right")}
          />
          {suffix && (
            <InputGroupAddon align="inline-end">
              <InputGroupText className="text-xs font-medium">
                {suffix}
              </InputGroupText>
            </InputGroupAddon>
          )}
        </InputGroup>
      ) : (
        <Input
          id={fieldId}
          name={name}
          type={type}
          inputMode={inputMode}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          size={size}
          className={cn(numeric && "[&_input]:tabular-nums")}
        />
      )}

      {error ? (
        <FieldError match>{error}</FieldError>
      ) : helpText ? (
        <FieldDescription>{helpText}</FieldDescription>
      ) : null}
    </Field>
  );
}

export interface IspSelectOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface IspSelectFieldProps {
  id?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: IspSelectOption[];
  placeholder?: string;
  helpText?: string;
  error?: string | null;
  disabled?: boolean;
  required?: boolean;
  size?: "xs" | "sm" | "default" | "lg";
  className?: string;
}

export function IspSelectField({
  id,
  label,
  value,
  onChange,
  options,
  placeholder = "Select an option",
  helpText,
  error,
  disabled = false,
  required = false,
  size = "default",
  className,
}: IspSelectFieldProps): React.ReactElement {
  const generatedId = React.useId();
  const fieldId = id ?? generatedId;

  return (
    <Field invalid={Boolean(error)} disabled={disabled} className={className}>
      <FieldLabel htmlFor={fieldId} className="text-xs font-medium">
        <span>{label}</span>
        {required && (
          <span className="text-destructive" aria-hidden="true">
            *
          </span>
        )}
      </FieldLabel>

      <Select
        value={value}
        items={options.map((o) => ({ value: o.value, label: o.label }))}
        onValueChange={(next) => {
          if (typeof next === "string") onChange(next);
        }}
        disabled={disabled}
      >
        <SelectTrigger
          id={fieldId}
          size={size}
          aria-invalid={Boolean(error) || undefined}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectPopup>
          {options.map((opt) => (
            <SelectItem
              key={opt.value}
              value={opt.value}
              disabled={opt.disabled}
              description={opt.description}
            >
              {opt.label}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>

      {error ? (
        <FieldError match>{error}</FieldError>
      ) : helpText ? (
        <FieldDescription>{helpText}</FieldDescription>
      ) : null}
    </Field>
  );
}

export interface IspComboboxOption {
  value: string;
  label: string;
  meta?: string;
}

export interface IspComboboxFieldProps {
  id?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: IspComboboxOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  onCreateNew?: (query: string) => void;
  createLabel?: string;
  helpText?: string;
  error?: string | null;
  disabled?: boolean;
  required?: boolean;
  size?: "sm" | "default";
  className?: string;
}

export function IspComboboxField({
  id,
  label,
  value,
  onChange,
  options,
  placeholder = "Choose record...",
  searchPlaceholder,
  emptyText = "No matching records",
  onCreateNew,
  createLabel,
  helpText,
  error,
  disabled = false,
  required = false,
  size = "default",
  className,
}: IspComboboxFieldProps): React.ReactElement {
  const { i18n } = useIspContext();
  const generatedId = React.useId();
  const fieldId = id ?? generatedId;
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");

  const selected = React.useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.meta && opt.meta.toLowerCase().includes(q)),
    );
  }, [options, query]);

  return (
    <Field invalid={Boolean(error)} disabled={disabled} className={className}>
      <FieldLabel htmlFor={fieldId} className="text-xs font-medium">
        <span>{label}</span>
        {required && (
          <span className="text-destructive" aria-hidden="true">
            *
          </span>
        )}
      </FieldLabel>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              id={fieldId}
              type="button"
              variant="outline"
              disabled={disabled}
              aria-invalid={Boolean(error) || undefined}
              className={cn(
                "w-full justify-between rounded-control border-0 bg-surface px-3 font-normal shadow-input hover:shadow-input-strong focus-visible:outline-none focus-visible:shadow-input-focus",
                size === "sm"
                  ? "h-[var(--control-h-compact)] px-2.5 text-label"
                  : "h-[var(--control-h-default)] text-label",
                !selected && "text-text-disabled",
                error &&
                  "shadow-input-critical focus-visible:shadow-input-critical-focus",
              )}
            >
              <span className="truncate">
                {selected ? selected.label : placeholder}
              </span>
              <ChevronsUpDownIcon className="size-4 shrink-0 text-muted-foreground" />
            </Button>
          }
        />

        <PopoverPopup
          align="start"
          className="w-72 rounded-popover border-0 p-1 shadow-popover"
        >
          <div className="flex flex-col gap-1.5">
            <InputGroup data-size="sm">
              <InputGroupAddon align="inline-start">
                <SearchIcon className="size-3.5 text-muted-foreground" />
              </InputGroupAddon>
              <InputGroupInput
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder ?? i18n.searchPlaceholder}
                size="sm"
              />
            </InputGroup>

            <div className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="px-2 py-4 text-center text-xs text-muted-foreground">
                  {emptyText}
                </div>
              ) : (
                filtered.map((opt) => {
                  const isSelected = opt.value === value;
                  return (
                    <Button
                      key={opt.value}
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        onChange(opt.value);
                        setQuery("");
                        setOpen(false);
                      }}
                      className={cn(
                        "h-auto min-h-7 w-full justify-between rounded-control px-2.5 py-1.5 text-left text-label font-normal",
                        isSelected && "bg-surface-selected font-medium",
                      )}
                    >
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-foreground">
                          {opt.label}
                        </span>
                        {opt.meta && (
                          <span className="truncate text-xs text-muted-foreground">
                            {opt.meta}
                          </span>
                        )}
                      </span>
                      {isSelected && (
                        <CheckIcon className="size-3.5 shrink-0 text-primary" />
                      )}
                    </Button>
                  );
                })
              )}
            </div>

            {onCreateNew && (
              <div className="border-t border-border/60 pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    onCreateNew(query.trim());
                    setQuery("");
                    setOpen(false);
                  }}
                  className="w-full justify-start gap-1.5 rounded-control px-2.5 text-label font-medium text-primary"
                >
                  <PlusIcon className="size-3.5" />
                  <span>
                    {createLabel ?? i18n.createLabel}
                    {query.trim() ? `: "${query.trim()}"` : ""}
                  </span>
                </Button>
              </div>
            )}
          </div>
        </PopoverPopup>
      </Popover>

      {error ? (
        <FieldError match>{error}</FieldError>
      ) : helpText ? (
        <FieldDescription>{helpText}</FieldDescription>
      ) : null}
    </Field>
  );
}

/* -------------------------------------------------------------------------- */
/*  IspDataTable — Compact Accounting Data Table                               */
/* -------------------------------------------------------------------------- */

export interface IspDataColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  numeric?: boolean;
  widthClassName?: string;
  render?: (row: T, index: number) => React.ReactNode;
}

export interface IspDataTableProps<T> {
  columns: IspDataColumn<T>[];
  rows: T[];
  rowKey?: (row: T, index: number) => string;
  loading?: boolean;
  emptyTitle?: string;
  emptyAction?: React.ReactNode;
  dense?: boolean;
  className?: string;
}

export function IspDataTable<T extends Record<string, unknown>>({
  columns,
  rows,
  rowKey,
  loading = false,
  emptyTitle,
  emptyAction,
  dense = true,
  className,
}: IspDataTableProps<T>): React.ReactElement {
  const { i18n } = useIspContext();

  if (loading) {
    return (
      <div
        data-slot="isp-data-table-loading"
        className={cn(
          "flex flex-col gap-2 rounded-card border-0 bg-card p-[var(--space-card-pad-sm)] shadow-container",
          className,
        )}
      >
        <Skeleton className="h-[var(--control-h-default)] w-full" />
        <Skeleton className="h-[var(--control-h-default)] w-full" />
        <Skeleton className="h-[var(--control-h-default)] w-full" />
      </div>
    );
  }

  return (
    <div
      data-slot="isp-data-table"
      className={cn(
        "overflow-hidden rounded-card border-0 bg-card shadow-container",
        className,
      )}
    >
      <Table>
        <TableHeader className="bg-grid-header-bg">
          <TableRow className="hover:bg-transparent">
            {columns.map((col) => (
              <TableHead
                key={col.key}
                className={cn(
                  dense ? "h-8 px-2.5 text-th" : "h-9 px-3 text-th",
                  col.align === "right" || col.numeric
                    ? "text-right"
                    : "text-left",
                  col.widthClassName,
                )}
              >
                {col.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={columns.length}
                className="py-10 text-center text-sm text-muted-foreground"
              >
                <div className="flex flex-col items-center gap-2">
                  <span>{emptyTitle ?? i18n.emptyTitle}</span>
                  {emptyAction}
                </div>
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row, idx) => (
              <TableRow
                key={rowKey ? rowKey(row, idx) : String(idx)}
                className="hover:bg-surface-hover"
              >
                {columns.map((col) => (
                  <TableCell
                    key={col.key}
                    className={cn(
                      dense ? "px-3 py-2 text-sm" : "px-4 py-2.5 text-sm",
                      (col.align === "right" || col.numeric) &&
                        "text-right tabular-nums",
                      col.widthClassName,
                    )}
                  >
                    {col.render
                      ? col.render(row, idx)
                      : String(row[col.key] ?? "—")}
                  </TableCell>
                ))}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
