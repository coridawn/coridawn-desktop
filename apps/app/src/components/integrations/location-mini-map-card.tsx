"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import { ExternalLinkIcon, RefreshCwIcon } from "@coridawn/ui/components/ui/icons";
import { DeterministicVectorMap } from "./vector-map-svg";

const GEO_COORDS_TTL_MS = 30 * 86_400_000;

function extractPinFromAddress(raw: string): string | null {
  const match = /\b([1-9]\d{5})\b/.exec(raw);
  return match?.[1] ?? null;
}

function hasFreshCoordinates(
  latitude?: string | null,
  longitude?: string | null,
  geoRefreshedAt?: string | null,
): boolean {
  if (!latitude || !longitude || !geoRefreshedAt) return false;
  const ts = Date.parse(geoRefreshedAt);
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts < GEO_COORDS_TTL_MS;
}

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export interface LocationCornerMapProps {
  entityType?: "party" | "godown";
  entityId?: string | null;
  title: string;
  address?: string | null;
  city?: string | null;
  pincode?: string | null;
  stateCode?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  geoRefreshedAt?: string | null;
  canRefreshLocation?: boolean;
  className?: string;
  children?: React.ReactNode;
}

export function buildExternalGoogleMapsUrl(locationQuery: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(locationQuery)}`;
}

/**
 * Polaris 2.0-style decorative top-right rail corner map.
 * Uses Mode A (lazy authenticated proxy `/api/integrations/maps/static` at <=480x270)
 * when valid fresh coordinates + server key exist, otherwise Mode B deterministic
 * inline pincode vector SVG (zero network calls). Never renders on list pages.
 */
export function LocationCornerMap({
  entityType,
  entityId,
  title,
  address,
  city,
  pincode,
  latitude,
  longitude,
  geoRefreshedAt,
  canRefreshLocation = false,
  className,
  children,
}: LocationCornerMapProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = React.useState(false);
  const [staticImgUrl, setStaticImgUrl] = React.useState<string | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);
  const [localCoords, setLocalCoords] = React.useState({
    latitude: latitude ?? null,
    longitude: longitude ?? null,
    geoRefreshedAt: geoRefreshedAt ?? null,
  });

  React.useEffect(() => {
    setLocalCoords({
      latitude: latitude ?? null,
      longitude: longitude ?? null,
      geoRefreshedAt: geoRefreshedAt ?? null,
    });
  }, [latitude, longitude, geoRefreshedAt]);

  const locationQuery = React.useMemo(() => {
    const parts = [address, city, pincode].filter((p) =>
      Boolean(p && p.trim()),
    );
    if (parts.length === 0) return "";
    const joined = parts.join(", ");
    return /\bindia\b/i.test(joined) ? joined : `${joined}, India`;
  }, [address, city, pincode]);

  const vectorSeed = React.useMemo(() => {
    const cleanPin = pincode?.trim();
    if (cleanPin) return cleanPin;
    return extractPinFromAddress(locationQuery) ?? (locationQuery || title);
  }, [pincode, locationQuery, title]);

  const coordsFresh = hasFreshCoordinates(
    localCoords.latitude,
    localCoords.longitude,
    localCoords.geoRefreshedAt,
  );

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          obs.disconnect();
        }
      },
      { rootMargin: "100px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  React.useEffect(() => {
    if (!inView || !entityType || !entityId || !coordsFresh) return;

    const today = getTodayIsoDate();
    const cacheKey = `coridawn:map-static:${entityType}:${entityId}`;
    try {
      const cachedRaw = window.localStorage.getItem(cacheKey);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw) as {
          date?: string;
          degraded?: boolean;
        };
        if (parsed.date === today && parsed.degraded) {
          return;
        }
      }
    } catch {
      // Ignore storage access errors
    }

    const dpr =
      typeof window !== "undefined" && window.devicePixelRatio >= 2 ? 2 : 1;
    const proxyUrl = `/api/integrations/maps/static?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}&w=360&h=200&dpr=${dpr}`;

    let cancelled = false;
    let createdObjectUrl: string | null = null;

    void fetch(proxyUrl, { credentials: "same-origin" })
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 200) {
          const blob = await res.blob();
          if (cancelled || blob.size === 0) return;
          createdObjectUrl = URL.createObjectURL(blob);
          setStaticImgUrl(createdObjectUrl);
          try {
            window.localStorage.setItem(
              cacheKey,
              JSON.stringify({ date: today, degraded: false }),
            );
          } catch {
            // ignore
          }
          return;
        }
        try {
          window.localStorage.setItem(
            cacheKey,
            JSON.stringify({ date: today, degraded: true }),
          );
        } catch {
          // ignore
        }
      })
      .catch(() => {
        // Silent fallback to deterministic vector mode
      });

    return () => {
      cancelled = true;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [inView, entityType, entityId, coordsFresh]);

  if (!locationQuery) {
    return <>{children}</>;
  }

  const externalMapsUrl = buildExternalGoogleMapsUrl(locationQuery);

  const handleRefreshGeocode = async () => {
    if (!entityType || !entityId || refreshing) return;
    setRefreshing(true);
    try {
      const res = await fetch("/api/integrations/maps/geocode-refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType, entityId }),
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        latitude?: string | null;
        longitude?: string | null;
        geoRefreshedAt?: string | null;
      };
      if (json.latitude && json.longitude) {
        try {
          window.localStorage.removeItem(
            `coridawn:map-static:${entityType}:${entityId}`,
          );
        } catch {
          // ignore
        }
        setLocalCoords({
          latitude: json.latitude,
          longitude: json.longitude,
          geoRefreshedAt: json.geoRefreshedAt ?? new Date().toISOString(),
        });
      }
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div
      ref={containerRef}
      data-testid="location-corner-map"
      className={cn("relative overflow-hidden", className)}
    >
      <div
        aria-hidden="true"
        data-map-mode={staticImgUrl ? "static" : "vector"}
        className="map-corner-layer"
      >
        <div className="map-corner-mask">
          {staticImgUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={staticImgUrl}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <DeterministicVectorMap seed={vectorSeed} />
          )}
        </div>
        <div className="map-corner-pointer">
          <span className="map-corner-ring-outer" />
          <span className="map-corner-ring-inner" />
          <span className="map-corner-dot" />
        </div>
      </div>

      <div className="relative z-10 flex flex-col gap-2">
        {children}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <a
            href={externalMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="open-in-google-maps-link"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            <span>Open in Google Maps</span>
            <ExternalLinkIcon className="size-3" aria-hidden="true" />
          </a>
          {canRefreshLocation && entityType && entityId && !coordsFresh && (
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              disabled={refreshing}
              onClick={() => void handleRefreshGeocode()}
            >
              <RefreshCwIcon
                className={cn("size-3", refreshing && "animate-spin")}
                aria-hidden="true"
              />
              <span>{refreshing ? "Refreshing…" : "Refresh location"}</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Backwards-compatible alias exported for existing callers. */
export const LocationMiniMapCard = LocationCornerMap;
