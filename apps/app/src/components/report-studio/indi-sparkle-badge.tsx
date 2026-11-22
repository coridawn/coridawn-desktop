"use client";

import * as React from "react";
import { SparklesIcon } from "@indisoftpro/ui/components/ui/icons";

export function IndiSparkleBadge() {
  return (
    <span
      aria-hidden="true"
      className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
    >
      <SparklesIcon className="size-4" />
    </span>
  );
}

export function IndiInlineSparkle() {
  return <SparklesIcon className="size-3.5 text-primary" aria-hidden="true" />;
}
