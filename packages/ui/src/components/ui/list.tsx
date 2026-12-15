"use client";

import type React from "react";
import { cn } from "@coridawn/ui/lib/utils";

export function OrderedList({
  className,
  ...props
}: React.OlHTMLAttributes<HTMLOListElement>): React.ReactElement {
  return (
    <ol
      data-slot="ordered-list"
      className={cn(
        "flex list-decimal flex-col gap-1.5 ps-5 text-sm text-foreground marker:font-medium marker:text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function UnorderedList({
  className,
  ...props
}: React.OlHTMLAttributes<HTMLUListElement>): React.ReactElement {
  return (
    <ul
      data-slot="unordered-list"
      className={cn(
        "flex list-disc flex-col gap-1.5 ps-5 text-sm text-foreground marker:text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function ListItem({
  className,
  ...props
}: React.LiHTMLAttributes<HTMLLIElement>): React.ReactElement {
  return (
    <li
      data-slot="list-item"
      className={cn("leading-relaxed text-foreground", className)}
      {...props}
    />
  );
}
