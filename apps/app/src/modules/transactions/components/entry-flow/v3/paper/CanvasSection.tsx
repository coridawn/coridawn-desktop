"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  EyeOffIcon,
  PlusIcon,
} from "@coridawn/ui/components/ui/icons";

export interface CanvasSectionProps {
  id: string;
  label: string;
  selected?: boolean;
  inspectMode?: boolean;
  canHide?: boolean;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onSelect?: (id: string) => void;
  onHide?: (id: string) => void;
  onMoveUp?: (id: string) => void;
  onMoveDown?: (id: string) => void;
  onInsertAfter?: (id: string) => void;
  children: React.ReactNode;
  className?: string;
}

/**
 * Shopify Store Customizer-style interactive section wrapper for the live Invoice/Voucher canvas:
 * - Hover (when `inspectMode` active): crisp `1px` Chalkhill outline + top-left tag pill.
 * - Selected: `2px` `border-primary` outline + floating top-left primary pill + quick action bar
 *   (move up/down, hide) + circular `+` insert button on bottom edge.
 * - Never blocks direct inline editing inside the section.
 */
export function CanvasSection({
  id,
  label,
  selected = false,
  inspectMode = true,
  canHide = false,
  canMoveUp = false,
  canMoveDown = false,
  onSelect,
  onHide,
  onMoveUp,
  onMoveDown,
  onInsertAfter,
  children,
  className,
}: CanvasSectionProps) {
  const [hovered, setHovered] = React.useState(false);

  const showHover = inspectMode && hovered && !selected;
  const showSelected = inspectMode && selected;

  return (
    <div
      id={`section-${id}`}
      data-canvas-section={id}
      data-selected={showSelected ? "true" : undefined}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={(e) => {
        if (!inspectMode || !onSelect) return;
        // Let clicks inside interactive form controls still bubble cleanly without blocking editing
        if (e.target instanceof Node) {
          onSelect(id);
        }
      }}
      className={cn(
        "relative rounded-sm transition-colors duration-150",
        showHover && "ring-1 ring-primary/65",
        showSelected && "ring-2 ring-primary",
        className,
      )}
    >
      {/* Floating top-left section tag pill */}
      {(showHover || showSelected) && (
        <div
          className={cn(
            "pointer-events-none absolute -top-5 left-0 z-20 inline-flex items-center gap-1 rounded-t-sm px-2 py-0.5 text-xs font-medium voucher-no-print",
            showSelected
              ? "bg-primary text-primary-foreground"
              : "bg-primary/15 text-primary",
          )}
        >
          <span>{label}</span>
        </div>
      )}

      {/* Selected floating quick-action bar (top-right) */}
      {showSelected && (canMoveUp || canMoveDown || canHide) && (
        <div
          className="absolute -top-6 right-0 z-20 inline-flex items-center gap-0.5 rounded-md bg-card px-1 py-0.5 shadow-popover voucher-no-print"
          onClick={(e) => e.stopPropagation()}
        >
          {canMoveUp && onMoveUp && (
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              shape="control"
              aria-label={`Move ${label} up`}
              onClick={() => onMoveUp(id)}
              className="size-5 rounded text-muted-foreground hover:bg-surface-hover hover:text-foreground"
            >
              <ArrowUpIcon className="size-3" aria-hidden="true" />
            </Button>
          )}
          {canMoveDown && onMoveDown && (
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              shape="control"
              aria-label={`Move ${label} down`}
              onClick={() => onMoveDown(id)}
              className="size-5 rounded text-muted-foreground hover:bg-surface-hover hover:text-foreground"
            >
              <ArrowDownIcon className="size-3" aria-hidden="true" />
            </Button>
          )}
          {canHide && onHide && (
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              shape="control"
              aria-label={`Hide ${label}`}
              onClick={() => onHide(id)}
              className="size-5 rounded text-muted-foreground hover:bg-surface-hover hover:text-destructive"
            >
              <EyeOffIcon className="size-3" aria-hidden="true" />
            </Button>
          )}
        </div>
      )}

      {children}

      {/* Circular `+` insert button on bottom edge */}
      {showSelected && onInsertAfter && (
        <Button
          type="button"
          variant="primary"
          size="icon"
          aria-label={`Add section after ${label}`}
          onClick={(e) => {
            e.stopPropagation();
            onInsertAfter(id);
          }}
          className="absolute -bottom-3 left-1/2 z-20 size-6 -translate-x-1/2 rounded-full shadow-popover voucher-no-print"
        >
          <PlusIcon className="size-3.5" aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}
