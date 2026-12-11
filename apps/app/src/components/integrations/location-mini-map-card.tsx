"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import { ExternalLinkIcon, RefreshCwIcon } from "@coridawn/ui/components/ui/icons";
import {
  RealVectorCornerMap,
  parseValidCoordinates,
} from "./real-vector-map";

const GEO_COORDS_TTL_MS = 30 * 86_400_000;
const HIGH_PRECISION_TIERS = new Set([
  "ROOFTOP",
  "RANGE_INTERPOLATED",
  "PLACE_ID",
]);

function isHighPrecisionGeocodeClient(precision?: string | null): boolean {
  if (!precision) return false;
  return HIGH_PRECISION_TIERS.has(precision.trim().toUpperCase());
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
  geocodePrecision?: string | null;
  canRefreshLocation?: boolean;
  className?: string;
  children?: React.ReactNode;
}

export function buildExternalGoogleMapsUrl(locationQuery: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(locationQuery)}`;
}

/**
 * Polaris 2.0-style decorative top-right rail corner map.
 * Strict precision gate: renders the corner-faded real vector/static map + central
 * location dot and radius ring ONLY when high-confidence street/building-level coordinates
 * exist (`ROOFTOP`, `RANGE_INTERPOLATED`, or `PLACE_ID`). When coordinates are missing,
 * coarse (`APPROXIMATE` / `GEOMETRIC_CENTER`), or unrenderable, omits all map artwork
 * cleanly so the contact header sits on an uncluttered surface.
 */
export function LocationCornerMap({
  entityType,
  entityId,
  title: _title,
  address,
  city,
  pincode,
  latitude,
  longitude,
  geoRefreshedAt,
  geocodePrecision,
  canRefreshLocation = false,
  className,
  children,
}: LocationCornerMapProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = React.useState(false);
  const [vectorFailed, setVectorFailed] = React.useState(false);
  const [staticImgUrl, setStaticImgUrl] = React.useState<string | null>(null);
  const [staticExhausted, setStaticExhausted] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [localCoords, setLocalCoords] = React.useState({
    latitude: latitude ?? null,
    longitude: longitude ?? null,
    geoRefreshedAt: geoRefreshedAt ?? null,
    geocodePrecision: geocodePrecision ?? null,
  });

  React.useEffect(() => {
    setLocalCoords({
      latitude: latitude ?? null,
      longitude: longitude ?? null,
      geoRefreshedAt: geoRefreshedAt ?? null,
      geocodePrecision: geocodePrecision ?? null,
    });
    setVectorFailed(false);
    setStaticExhausted(false);
    setStaticImgUrl(null);
  }, [latitude, longitude, geoRefreshedAt, geocodePrecision]);

  const locationQuery = React.useMemo(() => {
    const parts = [address, city, pincode].filter((p) =>
      Boolean(p && p.trim()),
    );
    if (parts.length === 0) return "";
    const joined = parts.join(", ");
    return /\bindia\b/i.test(joined) ? joined : `${joined}, India`;
  }, [address, city, pincode]);

  const parsedCoords = parseValidCoordinates(
    localCoords.latitude,
    localCoords.longitude,
  );
  const coordsFresh = Boolean(
    parsedCoords &&
      hasFreshCoordinates(
        localCoords.latitude,
        localCoords.longitude,
        localCoords.geoRefreshedAt,
      ),
  );
  const highConfidence = Boolean(
    coordsFresh && isHighPrecisionGeocodeClient(localCoords.geocodePrecision),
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

  // Only attempt server-proxied Static Maps PNG if high-confidence coords exist AND WebGL vector renderer failed
  React.useEffect(() => {
    if (
      !inView ||
      !vectorFailed ||
      !entityType ||
      !entityId ||
      !highConfidence
    ) {
      return;
    }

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
          setStaticExhausted(true);
          return;
        }
      }
    } catch {
      // Ignore storage access errors
    }

    const dpr =
      typeof window !== "undefined" && window.devicePixelRatio >= 2 ? 2 : 1;
    const proxyUrl = `/api/integrations/maps/static?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}&w=260&h=160&dpr=${dpr}`;

    let cancelled = false;
    let createdObjectUrl: string | null = null;

    void fetch(proxyUrl, { credentials: "same-origin" })
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 200) {
          const blob = await res.blob();
          if (cancelled || blob.size === 0) {
            setStaticExhausted(true);
            return;
          }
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
        setStaticExhausted(true);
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
        if (!cancelled) setStaticExhausted(true);
      });

    return () => {
      cancelled = true;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [inView, vectorFailed, entityType, entityId, highConfidence]);

  if (!locationQuery) {
    return <>{children}</>;
  }

  const externalMapsUrl = buildExternalGoogleMapsUrl(locationQuery);
  const showRealVector = Boolean(
    highConfidence && parsedCoords && !vectorFailed,
  );
  const showStaticMap = Boolean(highConfidence && staticImgUrl);
  const showCornerArtwork = Boolean(
    highConfidence && (showRealVector || showStaticMap) && !(vectorFailed && staticExhausted && !staticImgUrl),
  );
  const mapMode = showRealVector
    ? "vector"
    : showStaticMap
      ? "static"
      : "hidden";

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
        geocodePrecision?: string | null;
      };
      if (json.latitude && json.longitude) {
        try {
          window.localStorage.removeItem(
            `coridawn:map-static:${entityType}:${entityId}`,
          );
        } catch {
          // ignore
        }
        setVectorFailed(false);
        setStaticExhausted(false);
        setStaticImgUrl(null);
        setLocalCoords({
          latitude: json.latitude,
          longitude: json.longitude,
          geoRefreshedAt: json.geoRefreshedAt ?? new Date().toISOString(),
          geocodePrecision: json.geocodePrecision ?? null,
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
      data-map-mode={mapMode}
      className={cn("relative overflow-hidden", className)}
    >
      {showCornerArtwork && (
        <div
          aria-hidden="true"
          className="map-corner-layer"
        >
          <div className="map-corner-mask">
            {showRealVector && parsedCoords ? (
              <RealVectorCornerMap
                lat={parsedCoords.lat}
                lng={parsedCoords.lng}
                active={inView}
                onError={() => setVectorFailed(true)}
              />
            ) : staticImgUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={staticImgUrl}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : null}
          </div>
          <div className="map-corner-pointer">
            <span className="map-corner-ring-outer" />
            <span className="map-corner-ring-inner" />
            <span className="map-corner-dot" />
          </div>
        </div>
      )}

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
          {!highConfidence &&
            canRefreshLocation &&
            entityType &&
            entityId && (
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
                <span>
                  {refreshing
                    ? "Locating…"
                    : localCoords.geocodePrecision
                      ? "Add exact address for map"
                      : "Locate on map"}
                </span>
              </Button>
            )}
        </div>
      </div>
    </div>
  );
}

/** Backwards-compatible alias exported for existing callers. */
export const LocationMiniMapCard = LocationCornerMap;
