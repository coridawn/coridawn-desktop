"use client";

import * as React from "react";

export interface ParsedCoordinates {
  lat: number;
  lng: number;
}

/**
 * Validates and parses decimal coordinate strings. Returns null when missing or out of range.
 * Never fabricates coordinates.
 */
export function parseValidCoordinates(
  latitude?: string | null,
  longitude?: string | null,
): ParsedCoordinates | null {
  if (!latitude || !longitude) return null;
  const lat = Number(latitude.trim());
  const lng = Number(longitude.trim());
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}

const OPENFREEMAP_POSITRON_STYLE =
  "https://tiles.openfreemap.org/styles/positron";

function hasWebGlSupport(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      canvas.getContext("webgl2") ||
        canvas.getContext("webgl") ||
        canvas.getContext("experimental-webgl"),
    );
  } catch {
    return false;
  }
}

interface GoogleMapsGlobal {
  maps?: {
    Map?: new (
      el: HTMLElement,
      opts: Record<string, unknown>,
    ) => unknown;
    RenderingType?: { VECTOR?: unknown };
  };
}

let googleMapsScriptPromise: Promise<void> | null = null;

function loadGoogleMapsVectorScript(apiKey: string): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("window unavailable"));
  }
  const win = window as unknown as { google?: GoogleMapsGlobal };
  if (win.google?.maps?.Map) {
    return Promise.resolve();
  }
  if (!googleMapsScriptPromise) {
    googleMapsScriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&loading=async`;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Failed to load Google Maps JS"));
      document.head.appendChild(script);
    });
  }
  return googleMapsScriptPromise;
}

export interface RealVectorCornerMapProps {
  lat: number;
  lng: number;
  active?: boolean;
  onReady?: () => void;
  onError?: () => void;
}

/**
 * Renders a real vector corner map centered on geocoded [lng, lat] coordinates.
 * Uses Google Maps JS Vector (`RenderingType.VECTOR` + `mapId`) when both client
 * key and mapId are explicitly configured, otherwise MapLibre GL with OpenFreeMap
 * vector tiles (`zoom: 15.2`, `pitch: 35`, `bearing: -12`, zero API key/quota cost).
 */
export function RealVectorCornerMap({
  lat,
  lng,
  active = true,
  onReady,
  onError,
}: RealVectorCornerMapProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const onReadyRef = React.useRef(onReady);
  const onErrorRef = React.useRef(onError);
  onReadyRef.current = onReady;
  onErrorRef.current = onError;

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el || !active) return;

    let cancelled = false;
    let maplibreInstance: { remove: () => void } | null = null;

    const googleKey = (
      process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? ""
    ).trim();
    const googleMapId = (
      process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID ?? ""
    ).trim();

    async function initMap() {
      if (!el) return;

      if (googleKey && googleMapId) {
        try {
          await loadGoogleMapsVectorScript(googleKey);
          if (cancelled || !el) return;
          const g = (window as unknown as { google?: GoogleMapsGlobal }).google;
          if (g?.maps?.Map) {
            new g.maps.Map(el, {
              center: { lat, lng },
              zoom: 15.5,
              tilt: 35,
              heading: -12,
              mapId: googleMapId,
              renderingType: g.maps.RenderingType?.VECTOR,
              disableDefaultUI: true,
              gestureHandling: "none",
              keyboardShortcuts: false,
              clickableIcons: false,
            });
            onReadyRef.current?.();
            return;
          }
        } catch {
          // Fall through to MapLibre vector tiles on any script failure
        }
      }

      if (!hasWebGlSupport()) {
        onErrorRef.current?.();
        return;
      }

      try {
        const maplibre = await import("maplibre-gl");
        if (cancelled || !el) return;

        const map = new maplibre.Map({
          container: el,
          style: OPENFREEMAP_POSITRON_STYLE,
          center: [lng, lat],
          zoom: 15.2,
          pitch: 35,
          bearing: -12,
          interactive: false,
          attributionControl: false,
          fadeDuration: 0,
          trackResize: true,
        });
        maplibreInstance = map;

        let errored = false;
        map.on("error", () => {
          if (cancelled || errored) return;
          errored = true;
          onErrorRef.current?.();
        });

        map.on("load", () => {
          if (cancelled || errored) return;
          try {
            const style = map.getStyle();
            const styleLayers = style.layers ?? [];
            for (const layer of styleLayers) {
              const id = layer.id.toLowerCase();
              // Suppress noisy POI/transit icons & dense place labels in the compact corner frame
              if (
                id.includes("poi") ||
                id.includes("transit") ||
                id.includes("housenumber") ||
                (layer.type === "symbol" &&
                  (id.includes("place") ||
                    id.includes("waterway") ||
                    id.includes("aeroway")))
              ) {
                map.setLayoutProperty(layer.id, "visibility", "none");
              }
            }

            // Add subtle 3D building extrusions if OpenMapTiles vector source has building layer
            const hasBuildingExtrusion = styleLayers.some(
              (l) => l.type === "fill-extrusion",
            );
            const vectorSourceId = Object.keys(style.sources ?? {}).find(
              (k) => style.sources[k]?.type === "vector",
            );
            if (!hasBuildingExtrusion && vectorSourceId) {
              const computed = getComputedStyle(document.documentElement);
              const buildingColor =
                computed.getPropertyValue("--border").trim() ||
                computed.getPropertyValue("--muted").trim();
              const labelLayerId = styleLayers.find(
                (l) => l.type === "symbol",
              )?.id;
              if (buildingColor) {
                map.addLayer(
                  {
                    id: "coridawn-3d-buildings",
                    source: vectorSourceId,
                    "source-layer": "building",
                    type: "fill-extrusion",
                    minzoom: 14,
                    paint: {
                      "fill-extrusion-color": buildingColor,
                      "fill-extrusion-height": [
                        "coalesce",
                        ["get", "render_height"],
                        8,
                      ],
                      "fill-extrusion-base": [
                        "coalesce",
                        ["get", "render_min_height"],
                        0,
                      ],
                      "fill-extrusion-opacity": 0.35,
                    },
                  },
                  labelLayerId,
                );
              }
            }
          } catch {
            // Style customization is best-effort; base vector tiles still render cleanly
          }
          onReadyRef.current?.();
        });
      } catch {
        if (!cancelled) {
          onErrorRef.current?.();
        }
      }
    }

    void initMap();

    return () => {
      cancelled = true;
      try {
        maplibreInstance?.remove();
      } catch {
        // ignore cleanup errors
      }
    };
  }, [lat, lng, active]);

  return (
    <div
      ref={containerRef}
      data-testid="real-vector-map"
      className="h-full w-full"
    />
  );
}
