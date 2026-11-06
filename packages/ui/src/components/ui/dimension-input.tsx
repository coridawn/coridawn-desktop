"use client";

import type { VariantProps } from "class-variance-authority";
import * as React from "react";
import { inputControlVariants } from "@indisoftpro/ui/components/ui/input";
import { Popover, PopoverContent } from "@indisoftpro/ui/components/ui/popover";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { cn } from "@indisoftpro/ui/lib/utils";

/* -------------------------------------------------------------------------- */
/*  Types                                                                      */
/* -------------------------------------------------------------------------- */

export type DimensionAxis = "length" | "width" | "height";

export interface DimensionValue {
  /** Decimal strings — never floats — so "1.50" stays "1.50" and can go straight to a decimal column. */
  length: string;
  width: string;
  height: string;
  unit: string;
}

export interface DimensionUnitOption {
  value: string;
  /** Shown in the trigger, e.g. "cm". */
  label: string;
  /** Shown under the label in the list, e.g. "Centimetres". */
  name?: string;
}

export const DEFAULT_DIMENSION_UNITS: readonly DimensionUnitOption[] = [
  { value: "mm", label: "mm", name: "Millimetres" },
  { value: "cm", label: "cm", name: "Centimetres" },
  { value: "m", label: "m", name: "Metres" },
  { value: "in", label: "in", name: "Inches" },
  { value: "ft", label: "ft", name: "Feet" },
];

const AXES: readonly DimensionAxis[] = ["length", "width", "height"];

const AXIS_COPY: Record<
  DimensionAxis,
  { letter: string; title: string; hint: string }
> = {
  length: { letter: "L", title: "Length", hint: "Longest side" },
  width: { letter: "W", title: "Width", hint: "Side to side" },
  height: { letter: "H", title: "Height", hint: "Bottom to top" },
};

/** One accent per axis — shared by the guide edge and the matching letter in the field. */
const AXIS_COLOR: Record<
  DimensionAxis,
  { stroke: string; fill: string; text: string }
> = {
  length: {
    stroke: "stroke-blue-600 dark:stroke-blue-400",
    fill: "fill-blue-600 dark:fill-blue-400",
    text: "text-blue-600 dark:text-blue-400",
  },
  width: {
    stroke: "stroke-red-500 dark:stroke-red-400",
    fill: "fill-red-500 dark:fill-red-400",
    text: "text-red-500 dark:text-red-400",
  },
  height: {
    stroke: "stroke-green-600 dark:stroke-green-400",
    fill: "fill-green-600 dark:fill-green-400",
    text: "text-green-600 dark:text-green-400",
  },
};

/* -------------------------------------------------------------------------- */
/*  Number handling                                                            */
/* -------------------------------------------------------------------------- */

/** Keeps digits and a single decimal point; trims to `maxDecimals`; accepts "," as the point. */
export function sanitizeDimension(raw: string, maxDecimals: number): string {
  let out = raw.replace(/,/g, ".").replace(/[^\d.]/g, "");
  const firstDot = out.indexOf(".");
  if (firstDot !== -1) {
    const whole = out.slice(0, firstDot);
    const fraction = out
      .slice(firstDot + 1)
      .replace(/\./g, "")
      .slice(0, Math.max(0, maxDecimals));
    out = maxDecimals > 0 ? `${whole}.${fraction}` : whole;
  }
  return out.replace(/^0+(?=\d)/, "");
}

/** On blur: ".5" → "0.5", "5." → "5". */
function tidyDimension(value: string): string {
  if (value === "" || value === ".") return "";
  let out = value.startsWith(".") ? `0${value}` : value;
  if (out.endsWith(".")) out = out.slice(0, -1);
  return out;
}

function stepDimension(
  value: string,
  direction: 1 | -1,
  step: number,
  maxDecimals: number,
): string {
  const current = Number.parseFloat(value || "0");
  const next = Math.max(
    0,
    (Number.isFinite(current) ? current : 0) + direction * step,
  );
  return Number(next.toFixed(maxDecimals)).toString();
}

/** "10 x 20 x 30", "10×20×30", "10, 20, 30" → ["10","20","30"] */
function splitPasted(text: string): string[] {
  // A bare "1,5" is a decimal, so a comma only separates when followed by a space.
  return text
    .trim()
    .split(/\s*[x×*;]\s*|\s*,\s+|\s+/i)
    .filter(Boolean);
}

/* -------------------------------------------------------------------------- */
/*  The guide drawing                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Isometric box with one edge picked out. All three highlight edges are always
 * in the DOM and cross-fade, so tabbing L → W → H animates instead of flashing.
 *
 *            TB
 *          /    \
 *       TL        TR
 *        |  \  /  |
 *        |   Th   |
 *        Pl   |   Pr        P = front-bottom corner; length, width and height
 *          \  |  /           all start there.
 *            P
 */
export function DimensionGuide({
  axis,
  className,
}: {
  axis: DimensionAxis;
  className?: string;
}): React.ReactElement {
  const edges: Record<DimensionAxis, { d: string; ends: [number, number][] }> =
    {
      length: {
        d: "M100 118 L152 88",
        ends: [
          [100, 118],
          [152, 88],
        ],
      },
      width: {
        d: "M100 118 L48 88",
        ends: [
          [100, 118],
          [48, 88],
        ],
      },
      height: {
        d: "M100 118 L100 66",
        ends: [
          [100, 118],
          [100, 66],
        ],
      },
    };

  return (
    <svg
      aria-hidden="true"
      className={cn("h-24 w-auto", className)}
      data-axis={axis}
      data-slot="dimension-guide"
      fill="none"
      viewBox="0 0 200 130"
    >
      {/* top face tint for depth */}
      <polygon
        className="fill-foreground/[0.04]"
        points="100,66 152,36 100,6 48,36"
      />

      {/* visible edges */}
      <path
        className="stroke-border-strong"
        d="M100 118 L48 88 M100 118 L152 88 M100 118 L100 66 M48 88 L48 36 M152 88 L152 36 M100 66 L48 36 M100 66 L152 36 M48 36 L100 6 M152 36 L100 6"
        strokeDasharray="3 3"
        strokeLinecap="round"
        strokeWidth="1.25"
      />
      {/* hidden (back) edges, fainter */}
      <path
        className="stroke-border-strong opacity-50"
        d="M48 88 L100 58 M152 88 L100 58 M100 58 L100 6"
        strokeDasharray="3 3"
        strokeLinecap="round"
        strokeWidth="1.25"
      />

      {AXES.map((key) => {
        const active = key === axis;
        return (
          <g
            className={cn(
              "transition-opacity duration-150 motion-reduce:transition-none",
              active ? "opacity-100" : "opacity-0",
            )}
            key={key}
          >
            <path
              className={AXIS_COLOR[key].stroke}
              d={edges[key].d}
              strokeLinecap="round"
              strokeWidth="3.5"
            />
            {edges[key].ends.map(([cx, cy]) => (
              <circle
                className={AXIS_COLOR[key].fill}
                cx={cx}
                cy={cy}
                key={`${cx}-${cy}`}
                r="3.5"
              />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/*  Component                                                                  */
/* -------------------------------------------------------------------------- */

export interface DimensionInputProps extends Pick<
  VariantProps<typeof inputControlVariants>,
  "size" | "variant"
> {
  value?: DimensionValue;
  defaultValue?: Partial<DimensionValue>;
  onValueChange?: (value: DimensionValue) => void;

  units?: readonly DimensionUnitOption[];
  /** Pop up the drawing with the matching edge highlighted. @default true */
  showGuide?: boolean;
  /** Override the guide copy (e.g. for translated or domain-specific wording). */
  axisCopy?: Partial<
    Record<
      DimensionAxis,
      Partial<{ letter: string; title: string; hint: string }>
    >
  >;
  /** @default 2 */
  maxDecimals?: number;
  /** Arrow-key step (Shift = ×10). @default 1 */
  step?: number;

  disabled?: boolean;
  invalid?: boolean;
  id?: string;
  /** Emits hidden inputs `${name}_length`, `${name}_width`, `${name}_height`, `${name}_unit`. */
  name?: string;
  "aria-label"?: string;
  className?: string;
  onBlur?: () => void;
}

const EMPTY: DimensionValue = { length: "", width: "", height: "", unit: "cm" };

export function DimensionInput({
  value: valueProp,
  defaultValue,
  onValueChange,
  units = DEFAULT_DIMENSION_UNITS,
  showGuide = true,
  axisCopy,
  maxDecimals = 2,
  step = 1,
  size,
  variant,
  disabled,
  invalid,
  id,
  name,
  className,
  onBlur,
  "aria-label": ariaLabel = "Dimensions",
}: DimensionInputProps): React.ReactElement {
  const baseId = React.useId();
  const [inner, setInner] = React.useState<DimensionValue>({
    ...EMPTY,
    unit: units[0]?.value ?? EMPTY.unit,
    ...defaultValue,
  });
  const value = valueProp ?? inner;

  const update = (patch: Partial<DimensionValue>) => {
    const next = { ...value, ...patch };
    if (valueProp === undefined) setInner(next);
    onValueChange?.(next);
  };

  const copy = (axis: DimensionAxis) => ({
    ...AXIS_COPY[axis],
    ...axisCopy?.[axis],
  });

  const controlRef = React.useRef<HTMLSpanElement>(null);
  const segmentRefs = {
    length: React.useRef<HTMLSpanElement>(null),
    width: React.useRef<HTMLSpanElement>(null),
    height: React.useRef<HTMLSpanElement>(null),
  };
  const inputRefs = {
    length: React.useRef<HTMLInputElement>(null),
    width: React.useRef<HTMLInputElement>(null),
    height: React.useRef<HTMLInputElement>(null),
  };

  /* ---- which axis is the guide describing? hover wins over focus until focus moves ---- */
  const [focusAxis, setFocusAxis] = React.useState<DimensionAxis | null>(null);
  const [hoverAxis, setHoverAxis] = React.useState<DimensionAxis | null>(null);
  const active = disabled || !showGuide ? null : (hoverAxis ?? focusAxis);

  // Keep rendering the last axis while the popup animates out.
  const [shownAxis, setShownAxis] = React.useState<DimensionAxis>("length");
  if (active && active !== shownAxis) setShownAxis(active);

  const focusNext = (from: DimensionAxis) => {
    const next = AXES[AXES.indexOf(from) + 1];
    if (next) inputRefs[next].current?.focus();
    else inputRefs[from].current?.blur();
  };

  const handleKeyDown =
    (axis: DimensionAxis) => (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.nativeEvent.isComposing) return;
      // "10 x 20 x 30": typing a separator jumps to the next field.
      if (["x", "X", "×", "*"].includes(e.key)) {
        e.preventDefault();
        focusNext(axis);
        return;
      }
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const amount = e.shiftKey ? step * 10 : step;
        update({
          [axis]: stepDimension(
            value[axis],
            e.key === "ArrowUp" ? 1 : -1,
            amount,
            maxDecimals,
          ),
        } as Partial<DimensionValue>);
      }
    };

  const handlePaste =
    (axis: DimensionAxis) => (e: React.ClipboardEvent<HTMLInputElement>) => {
      const parts = splitPasted(e.clipboardData.getData("text"));
      if (parts.length < 2) return; // plain single value: let the browser paste normally
      e.preventDefault();
      const start = AXES.indexOf(axis);
      const patch: Partial<DimensionValue> = {};
      parts.slice(0, AXES.length - start).forEach((part, i) => {
        patch[AXES[start + i]!] = tidyDimension(
          sanitizeDimension(part, maxDecimals),
        );
      });
      update(patch);
    };

  const handleSegmentBlur =
    (axis: DimensionAxis) => (e: React.FocusEvent<HTMLInputElement>) => {
      update({ [axis]: tidyDimension(value[axis]) } as Partial<DimensionValue>);
      // Moving between fields inside the control keeps the guide open; the next onFocus retargets it.
      if (!controlRef.current?.contains(e.relatedTarget as Node | null)) {
        setFocusAxis(null);
        onBlur?.();
      }
    };

  const controlSize = size ?? "default";
  const selectOptions = React.useMemo(
    () => units.map((u) => ({ value: u.value, label: u.label })),
    [units],
  );

  return (
    <>
      <span
        aria-label={ariaLabel}
        className={cn(
          inputControlVariants({ size, variant }),
          "gap-0 pe-1",
          invalid && "border-destructive/50",
          className,
        )}
        data-slot="dimension-input"
        id={id}
        ref={controlRef}
        role="group"
      >
        {AXES.map((axis, i) => {
          const { letter, title, hint } = copy(axis);
          const inputId = `${baseId}-${axis}`;
          const isActive = active === axis;

          return (
            <React.Fragment key={axis}>
              {i > 0 && (
                <span
                  aria-hidden="true"
                  className="px-0.5 text-sm text-muted-foreground"
                >
                  ×
                </span>
              )}
              <span
                className="flex min-w-0 flex-1 items-center"
                onMouseEnter={() => setHoverAxis(axis)}
                onMouseLeave={() =>
                  setHoverAxis((h) => (h === axis ? null : h))
                }
                ref={segmentRefs[axis]}
              >
                <label
                  className={cn(
                    "flex h-[calc(100%-6px)] min-w-0 flex-1 cursor-text items-center gap-1.5 rounded-md px-2 transition-colors hover:bg-muted/60",
                    controlSize === "xs" && "px-1.5",
                  )}
                  htmlFor={inputId}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "shrink-0 text-sm font-medium transition-colors",
                      isActive
                        ? AXIS_COLOR[axis].text
                        : "text-muted-foreground",
                      controlSize === "xs" && "text-xs",
                    )}
                  >
                    {letter}
                  </span>
                  <input
                    aria-describedby={`${inputId}-hint`}
                    aria-invalid={invalid || undefined}
                    aria-label={`${title} in ${units.find((u) => u.value === value.unit)?.label ?? value.unit}`}
                    autoComplete="off"
                    className={cn(
                      "h-full w-full min-w-0 bg-transparent text-foreground outline-none placeholder:text-muted-foreground/72",
                      controlSize === "xs" ? "text-xs" : "text-sm",
                    )}
                    disabled={disabled}
                    id={inputId}
                    inputMode="decimal"
                    onBlur={handleSegmentBlur(axis)}
                    onChange={(e) =>
                      update({
                        [axis]: sanitizeDimension(e.target.value, maxDecimals),
                      } as Partial<DimensionValue>)
                    }
                    onFocus={() => {
                      // Keyboard/click focus is the latest intent: it beats a stale hover
                      // (mouse resting on the old field while you Tab onward).
                      setFocusAxis(axis);
                      setHoverAxis(null);
                    }}
                    onKeyDown={handleKeyDown(axis)}
                    onPaste={handlePaste(axis)}
                    placeholder="0.0"
                    ref={inputRefs[axis]}
                    type="text"
                    value={value[axis]}
                  />
                  <span className="sr-only" id={`${inputId}-hint`}>
                    {title}: {hint}
                  </span>
                </label>
              </span>
            </React.Fragment>
          );
        })}

        <span
          aria-hidden="true"
          className="mx-1 h-[55%] w-px shrink-0 bg-border"
        />

        <Select
          disabled={disabled}
          items={selectOptions}
          onValueChange={(next) =>
            next != null && update({ unit: String(next) })
          }
          value={value.unit}
        >
          <SelectTrigger
            aria-label="Unit"
            className="h-[calc(100%-6px)] shrink-0"
            icon="always"
            onFocus={() => setFocusAxis(null)}
            size={controlSize === "xs" ? "xs" : "sm"}
            variant="ghost"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectPopup align="end" className="min-w-44">
            {units.map((u) => (
              <SelectItem description={u.name} key={u.value} value={u.value}>
                {u.label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </span>

      {name && (
        <>
          <input name={`${name}_length`} type="hidden" value={value.length} />
          <input name={`${name}_width`} type="hidden" value={value.width} />
          <input name={`${name}_height`} type="hidden" value={value.height} />
          <input name={`${name}_unit`} type="hidden" value={value.unit} />
        </>
      )}

      {/* Decorative, so it never takes focus, intercepts the mouse, or reaches screen readers
          (each field already has its hint via aria-describedby). */}
      <Popover open={Boolean(active)}>
        <PopoverContent
          align="center"
          anchor={segmentRefs[shownAxis]}
          aria-hidden="true"
          className="pointer-events-none w-44 items-center gap-1 rounded-xl border border-border p-3 shadow-(--p-shadow-popover)"
          finalFocus={false}
          initialFocus={false}
          side="bottom"
          sideOffset={8}
        >
          <DimensionGuide axis={shownAxis} />
          <div className="text-center">
            <div className="text-sm font-medium text-foreground">
              {copy(shownAxis).title}
            </div>
            <div className="text-xs text-muted-foreground">
              {copy(shownAxis).hint}
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}
