"use client";

import * as React from "react";
import { Badge, type BadgeProps } from "../reui/badge";
import { Avatar, AvatarFallback } from "../ui/avatar";
import { cn } from "../../lib/utils";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMBEDDED_UUID_REGEX =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** Returns true when a value looks like a raw UUID that must not be displayed verbatim. */
export function isRawUuidLike(value: string | null | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  return UUID_REGEX.test(trimmed) || EMBEDDED_UUID_REGEX.test(trimmed);
}

/**
 * Ensures entity labels never render raw PostgreSQL UUIDs to end users.
 * Falls back cleanly to a human-readable default if resolved name is missing or UUID-shaped.
 */
export function sanitizeEntityDisplayLabel(
  label: string | null | undefined,
  fallback = "Unassigned",
): string {
  const cleaned = label?.trim();
  if (!cleaned || isRawUuidLike(cleaned)) {
    return fallback;
  }
  return cleaned;
}

export function getEntityInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return (words[0] ?? "").slice(0, 2).toUpperCase();
  return `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`.toUpperCase();
}

export interface EntityCellProps {
  name?: string | null;
  secondary?: string | null;
  fallback?: string;
  href?: string | null;
  badge?: string | null;
  badgeVariant?: NonNullable<BadgeProps["variant"]>;
  showAvatar?: boolean;
  className?: string;
}

/**
 * Canonical cell renderer for user/party/account/centre/item references in DataGrids and sheets.
 * Guarantees human-readable display names and never leaks raw foreign-key UUIDs.
 */
export function EntityCell({
  name,
  secondary,
  fallback = "Unassigned",
  href,
  badge,
  badgeVariant = "secondary",
  showAvatar = false,
  className,
}: EntityCellProps) {
  const displayName = sanitizeEntityDisplayLabel(name, fallback);
  const isUnassigned = displayName === fallback && !name?.trim();
  const safeSecondary =
    secondary && !isRawUuidLike(secondary) ? secondary.trim() : null;

  const content = (
    <div className={cn("flex min-w-0 items-center gap-2", className)}>
      {showAvatar && !isUnassigned && (
        <Avatar className="size-6 shrink-0 text-2xs">
          <AvatarFallback className="text-2xs font-medium">
            {getEntityInitials(displayName)}
          </AvatarFallback>
        </Avatar>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={cn(
              "truncate text-xs",
              isUnassigned
                ? "text-muted-foreground"
                : "font-medium text-foreground",
              href && !isUnassigned && "hover:underline",
            )}
          >
            {displayName}
          </span>
          {badge && (
            <Badge variant={badgeVariant} size="xs">
              {badge}
            </Badge>
          )}
        </div>
        {safeSecondary && (
          <div className="truncate text-caption text-muted-foreground">
            {safeSecondary}
          </div>
        )}
      </div>
    </div>
  );

  if (href && !isUnassigned) {
    return (
      <a href={href} className="block min-w-0">
        {content}
      </a>
    );
  }
  return content;
}
