"use client";

import * as React from "react";
import { sanitizeApiKey } from "@coridawn/ai";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { BuildingIcon, ExternalLinkIcon } from "@coridawn/ui/components/ui/icons";

/**
 * Polaris v2.0-inspired subtle corner map card for Party & Warehouse inspector rails.
 * Renders a static Google Map header when `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is configured
 * and degrades cleanly to a concise location card when unconfigured.
 */
export function LocationMiniMapCard({
  title,
  address,
  city,
  pincode,
  stateCode,
}: {
  title: string;
  address?: string | null;
  city?: string | null;
  pincode?: string | null;
  stateCode?: string | null;
}) {
  const locationQuery = React.useMemo(() => {
    const parts = [address, city, pincode].filter((p) =>
      Boolean(p && p.trim()),
    );
    if (parts.length === 0) return "";
    const joined = parts.join(", ");
    return /\bindia\b/i.test(joined) ? joined : `${joined}, India`;
  }, [address, city, pincode]);

  const mapsKey = React.useMemo(
    () =>
      sanitizeApiKey(
        process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY,
        "NEXT_PUBLIC_GOOGLE_MAPS_API_KEY",
      ).value,
    [],
  );

  if (!locationQuery) {
    return null;
  }

  const staticMapUrl = mapsKey
    ? `https://maps.googleapis.com/maps/api/staticmap?center=${encodeURIComponent(locationQuery)}&zoom=13&size=480x160&scale=2&maptype=roadmap&markers=color:0x4f46e5%7C${encodeURIComponent(locationQuery)}&key=${encodeURIComponent(mapsKey)}`
    : null;

  const externalMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(locationQuery)}`;

  return (
    <div
      data-testid="location-mini-map-card"
      className="flex flex-col gap-2 pb-4"
    >
      {staticMapUrl && (
        <a
          href={externalMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${title} on Google Maps`}
          style={{ backgroundImage: `url("${staticMapUrl}")` }}
          className="relative block h-24 w-full overflow-hidden rounded-lg bg-surface-secondary bg-cover bg-center transition-opacity hover:opacity-90"
        >
          <span className="sr-only">Open map for {locationQuery}</span>
        </a>
      )}
      <div className="flex items-start justify-between gap-2 text-xs">
        <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
          <BuildingIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate font-medium text-foreground">
            {city || title}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {stateCode && <Badge variant="outline">GST {stateCode}</Badge>}
          <a
            href={externalMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            <span>Map</span>
            <ExternalLinkIcon className="size-3" aria-hidden="true" />
          </a>
        </div>
      </div>
    </div>
  );
}
