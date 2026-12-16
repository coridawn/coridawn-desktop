"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";

/**
 * Coridawn squircle brand mark — uses semantic Sky / Brand tokens only.
 */
export function CoridawnSquircleMark({
  className,
  size = "md",
}: {
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const sizeClass =
    size === "sm"
      ? "size-7 rounded-lg"
      : size === "lg"
        ? "size-11 rounded-2xl"
        : "size-9 rounded-xl";

  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center bg-linear-to-br from-brand to-primary text-primary-foreground shadow-100",
        sizeClass,
        className,
      )}
    >
      <svg
        viewBox="0 0 32 32"
        fill="none"
        className={cn(
          size === "sm" ? "size-4" : size === "lg" ? "size-6" : "size-5",
        )}
      >
        <path
          d="M8.5 11.5C8.5 10.12 9.62 9 11 9h10c1.38 0 2.5 1.12 2.5 2.5v9c0 1.38-1.12 2.5-2.5 2.5H11c-1.38 0-2.5-1.12-2.5-2.5v-9Z"
          stroke="currentColor"
          strokeWidth="2.2"
        />
        <path
          d="M18.5 16h4.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="19" cy="16" r="1.4" fill="currentColor" />
      </svg>
    </span>
  );
}

/**
 * Coridawn squircle mark paired with the crisp wordmark.
 */
export function CoridawnWordmark({
  className,
  markSize = "sm",
  showBadge = false,
}: {
  className?: string;
  markSize?: "sm" | "md" | "lg";
  showBadge?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <CoridawnSquircleMark size={markSize} />
      <span className="font-semibold text-lg tracking-tight text-foreground">
        Coridawn
      </span>
      {showBadge && (
        <span className="rounded-full bg-badge-info px-2 py-0.5 font-medium text-2xs text-badge-info-foreground">
          GST &amp; AI
        </span>
      )}
    </span>
  );
}
