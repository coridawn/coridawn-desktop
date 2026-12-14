"use client";

import * as React from "react";
import {
  extractIndianPlaceAddress,
  INDIAN_STATE_CENTERS,
  isGooglePlusCode,
  stripPlusCodesFromText,
} from "@coridawn/contracts";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { SearchIcon } from "@coridawn/ui/components/ui/icons";
import { Spinner } from "@coridawn/ui/components/ui/spinner";

export interface AutocompletePrediction {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string | null;
}

export interface ResolvedIndianPlace {
  placeId: string;
  description: string;
  formattedAddress: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string | null;
  district: string | null;
  pincode: string | null;
  stateName: string | null;
  gstStateCode: string | null;
  latitude: string | null;
  longitude: string | null;
  geoRefreshedAt: string | null;
  geocodePrecision?: string | null;
}

interface BrowserPlacesSuggestion {
  placePrediction?: {
    placeId?: string;
    text?: { text?: string };
    mainText?: { text?: string };
    secondaryText?: { text?: string };
    toPlace?: () => {
      id?: string;
      fetchFields: (opts: { fields: string[] }) => Promise<{
        place: {
          id?: string;
          formattedAddress?: string;
          location?: { lat: () => number; lng: () => number };
          addressComponents?: Array<{
            longText?: string;
            shortText?: string;
            types?: string[];
          }>;
        };
      }>;
    };
  };
}

interface BrowserPlacesLibrary {
  AutocompleteSuggestion?: {
    fetchAutocompleteSuggestions: (req: {
      input: string;
      includedRegionCodes: string[];
      sessionToken?: unknown;
      locationBias?: {
        circle: {
          center: { latitude: number; longitude: number };
          radius: number;
        };
      };
    }) => Promise<{ suggestions?: BrowserPlacesSuggestion[] }>;
  };
  AutocompleteSessionToken?: new () => unknown;
}

let browserPlacesPromise: Promise<BrowserPlacesLibrary | null> | null = null;
async function ensureBrowserPlacesLib(): Promise<BrowserPlacesLibrary | null> {
  const browserKey = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "").trim();
  if (!browserKey || typeof window === "undefined") return null;

  const win = window as unknown as {
    google?: {
      maps?: {
        importLibrary?: (name: string) => Promise<unknown>;
        places?: BrowserPlacesLibrary;
      };
    };
  };

  if (win.google?.maps?.places?.AutocompleteSuggestion) {
    return win.google.maps.places;
  }

  if (!browserPlacesPromise) {
    browserPlacesPromise = new Promise<void>((resolve, reject) => {
      const existing = win.google?.maps?.importLibrary;
      if (existing) {
        resolve();
        return;
      }
      const script = document.createElement("script");
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(browserKey)}&libraries=places&v=weekly&loading=async`;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Places JS load failed"));
      document.head.appendChild(script);
    })
      .then(async () => {
        if (win.google?.maps?.importLibrary) {
          return (await win.google.maps.importLibrary(
            "places",
          )) as BrowserPlacesLibrary;
        }
        return win.google?.maps?.places ?? null;
      })
      .catch(() => null);
  }

  return browserPlacesPromise;
}

export function IndianAddressAutocomplete({
  id = "party-address-search",
  value,
  onChange,
  onPlaceResolved,
  stateCode,
  pincode,
  clearOnSelect = false,
  ai,
  placeholder = "Search building, street, or business on Google Maps...",
}: {
  id?: string;
  value: string;
  onChange: (next: string) => void;
  onPlaceResolved?: (place: ResolvedIndianPlace) => void;
  stateCode?: string | null;
  pincode?: string | null;
  clearOnSelect?: boolean;
  ai?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [resolving, setResolving] = React.useState(false);
  const [suggestions, setSuggestions] = React.useState<
    AutocompletePrediction[]
  >([]);
  const sessionTokenRef = React.useRef<string | null>(null);
  const browserSessionTokenRef = React.useRef<unknown>(null);
  const browserPredictionsRef = React.useRef<
    Map<string, NonNullable<BrowserPlacesSuggestion["placePrediction"]>>
  >(new Map());
  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastQueriedRef = React.useRef<string>("");

  React.useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const resetSessionTokens = () => {
    sessionTokenRef.current = null;
    browserSessionTokenRef.current = null;
  };

  const handleInputChange = (next: string) => {
    onChange(next);
    if (debounceRef.current) clearTimeout(debounceRef.current);

    const trimmed = next.trim();
    if (trimmed.length < 3) {
      lastQueriedRef.current = "";
      setSuggestions([]);
      setOpen(false);
      return;
    }

    if (trimmed === lastQueriedRef.current) {
      return;
    }

    if (!sessionTokenRef.current && typeof crypto !== "undefined") {
      sessionTokenRef.current = crypto.randomUUID();
    }

    debounceRef.current = setTimeout(async () => {
      lastQueriedRef.current = trimmed;
      setLoading(true);
      try {
        const params = new URLSearchParams({
          query: trimmed,
          sessionToken: sessionTokenRef.current ?? "",
        });
        const normalizedState = (stateCode ?? "").trim().padStart(2, "0");
        if (normalizedState && INDIAN_STATE_CENTERS[normalizedState]) {
          params.set("stateCode", normalizedState);
        }
        const cleanPin = (pincode ?? "").trim();
        if (/^[1-9]\d{5}$/.test(cleanPin)) {
          params.set("pincode", cleanPin);
        }

        const res = await fetch(
          `/api/integrations/maps/autocomplete?${params.toString()}`,
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          configured?: boolean;
          suggestions?: AutocompletePrediction[];
        };
        if (
          data.configured &&
          Array.isArray(data.suggestions) &&
          data.suggestions.length > 0
        ) {
          setSuggestions(
            data.suggestions.map((s) => ({
              ...s,
              description:
                stripPlusCodesFromText(s.description) || s.description,
              mainText: stripPlusCodesFromText(s.mainText) || s.description,
              secondaryText: s.secondaryText
                ? stripPlusCodesFromText(s.secondaryText) || null
                : null,
            })),
          );
          setOpen(true);
        } else {
          const placesLib = await ensureBrowserPlacesLib();
          if (placesLib?.AutocompleteSuggestion) {
            if (
              !browserSessionTokenRef.current &&
              placesLib.AutocompleteSessionToken
            ) {
              browserSessionTokenRef.current =
                new placesLib.AutocompleteSessionToken();
            }
            const biasCenter =
              normalizedState && INDIAN_STATE_CENTERS[normalizedState]
                ? INDIAN_STATE_CENTERS[normalizedState]
                : undefined;
            const biasedInput =
              /^[1-9]\d{5}$/.test(cleanPin) && !trimmed.includes(cleanPin)
                ? `${trimmed} ${cleanPin}`
                : trimmed;

            const resp =
              await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions(
                {
                  input: biasedInput,
                  includedRegionCodes: ["in"],
                  ...(browserSessionTokenRef.current
                    ? { sessionToken: browserSessionTokenRef.current }
                    : {}),
                  ...(biasCenter
                    ? {
                        locationBias: {
                          circle: {
                            center: biasCenter,
                            radius: 50000.0,
                          },
                        },
                      }
                    : {}),
                },
              );
            const raw = resp.suggestions ?? [];
            const mapped: AutocompletePrediction[] = [];
            browserPredictionsRef.current.clear();
            for (const item of raw.slice(0, 5)) {
              const pred = item.placePrediction;
              const pid = pred?.placeId;
              if (!pid) continue;
              browserPredictionsRef.current.set(pid, pred);
              const rawDesc = pred.text?.text?.trim() || trimmed;
              const rawMain = pred.mainText?.text?.trim() || rawDesc;
              const rawSec = pred.secondaryText?.text?.trim() || null;
              const cleanDesc = stripPlusCodesFromText(rawDesc) || rawDesc;
              const cleanMain =
                (!isGooglePlusCode(rawMain)
                  ? stripPlusCodesFromText(rawMain)
                  : "") || cleanDesc;
              mapped.push({
                placeId: pid,
                description: cleanDesc,
                mainText: cleanMain,
                secondaryText: rawSec
                  ? stripPlusCodesFromText(rawSec) || null
                  : null,
              });
            }
            setSuggestions(mapped);
            setOpen(mapped.length > 0);
          } else {
            setSuggestions([]);
            setOpen(false);
          }
        }
      } catch {
        setSuggestions([]);
        setOpen(false);
      } finally {
        setLoading(false);
      }
    }, 300);
  };

  const handleSelectPrediction = async (pred: AutocompletePrediction) => {
    const token = sessionTokenRef.current ?? undefined;
    const browserPred = browserPredictionsRef.current.get(pred.placeId);
    browserPredictionsRef.current.clear();
    lastQueriedRef.current = "";
    setSuggestions([]);
    setOpen(false);
    setResolving(true);
    try {
      if (browserPred?.toPlace) {
        const placeObj = browserPred.toPlace();
        // Essentials SKU only: addressComponents, formattedAddress, location
        const { place } = await placeObj.fetchFields({
          fields: ["addressComponents", "formattedAddress", "location"],
        });
        resetSessionTokens();
        const extracted = extractIndianPlaceAddress({
          placeId: place.id || pred.placeId,
          formattedAddress: place.formattedAddress || pred.description,
          fallbackMainText: pred.mainText,
          addressComponents: place.addressComponents,
        });
        const latNum = place.location?.lat();
        const lngNum = place.location?.lng();
        const latitude =
          typeof latNum === "number" && Number.isFinite(latNum)
            ? latNum.toFixed(6)
            : null;
        const longitude =
          typeof lngNum === "number" && Number.isFinite(lngNum)
            ? lngNum.toFixed(6)
            : null;
        onChange(clearOnSelect ? "" : extracted.formattedAddress);
        onPlaceResolved?.({
          ...extracted,
          description: pred.description,
          latitude,
          longitude,
          geoRefreshedAt:
            latitude && longitude ? new Date().toISOString() : null,
          geocodePrecision: "PLACE_ID",
        });
        return;
      }

      const res = await fetch("/api/integrations/maps/place-details", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          placeId: pred.placeId,
          sessionToken: token,
          mainText: pred.mainText,
        }),
      });
      resetSessionTokens();
      if (res.ok) {
        const data = (await res.json()) as {
          place?: Omit<ResolvedIndianPlace, "description"> | null;
        };
        if (data.place) {
          onChange(
            clearOnSelect
              ? ""
              : data.place.formattedAddress || pred.description,
          );
          onPlaceResolved?.({
            ...data.place,
            description: pred.description,
          });
          return;
        }
      }
      onChange(clearOnSelect ? "" : pred.description);
    } catch {
      onChange(clearOnSelect ? "" : pred.description);
    } finally {
      resetSessionTokens();
      setResolving(false);
    }
  };

  return (
    <div className="relative w-full">
      <div className="relative flex items-center">
        <Input
          id={id}
          ai={ai}
          value={value}
          placeholder={placeholder}
          onChange={(e) => handleInputChange(e.target.value)}
          onBlur={() => {
            setTimeout(() => setOpen(false), 180);
          }}
        />
        {(loading || resolving) && (
          <Spinner
            className="pointer-events-none absolute right-2.5 size-3.5 text-muted-foreground"
            aria-hidden="true"
          />
        )}
      </div>

      {open && suggestions.length > 0 && (
        <div
          role="listbox"
          aria-label="Address suggestions"
          className="absolute top-full left-0 z-40 mt-1 flex max-h-60 w-full flex-col gap-0.5 overflow-y-auto rounded-card bg-card p-1 shadow-popover"
        >
          {suggestions.map((s) => (
            <Button
              key={s.placeId}
              type="button"
              variant="tertiary"
              size="sm"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void handleSelectPrediction(s)}
              className="h-auto w-full justify-start px-2.5 py-2 text-left font-normal"
            >
              <div className="flex min-w-0 items-start gap-2">
                <SearchIcon
                  className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">
                    {s.mainText || s.description}
                  </p>
                  {s.secondaryText && (
                    <p className="truncate text-xs text-muted-foreground">
                      {s.secondaryText}
                    </p>
                  )}
                </div>
              </div>
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
