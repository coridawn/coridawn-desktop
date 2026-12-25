"use client";

import * as React from "react";
import {
  ReferenceCell,
  type ReferenceCellVariant,
} from "@coridawn/ui/components/ui/reference-cell";

export interface EntityReferenceCellProps {
  children: React.ReactNode;
  href: string | null | undefined;
  label?: string;
  alwaysShowArrow?: boolean;
  variant?: ReferenceCellVariant;
  redirectEnabled?: boolean;
  isRowClickable?: boolean;
  onNavigate?: (href: string, e: React.MouseEvent<HTMLAnchorElement>) => void;
  onPrefetch?: (href: string) => void;
  onPeek?: () => void;
}

export function EntityReferenceCell({
  children,
  href,
  label = "Open referenced record",
  alwaysShowArrow = false,
  variant = "chip",
  redirectEnabled = true,
  isRowClickable,
  onNavigate,
  onPrefetch,
  onPeek,
}: EntityReferenceCellProps): React.ReactElement {
  return (
    <ReferenceCell
      href={href}
      label={label}
      variant={variant}
      redirectEnabled={redirectEnabled}
      isRowClickable={isRowClickable}
      alwaysShowArrow={alwaysShowArrow}
      onNavigate={onNavigate}
      onPrefetch={onPrefetch}
      onPeek={onPeek}
    >
      {children}
    </ReferenceCell>
  );
}
