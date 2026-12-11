"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { BuildingIcon, SearchIcon } from "@coridawn/ui/components/ui/icons";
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

const STATE_NAME_TO_GST_CODE: Record<string, string> = {
  "jammu and kashmir": "01",
  "himachal pradesh": "02",
  punjab: "03",
  chandigarh: "04",
  uttarakhand: "05",
  haryana: "06",
  delhi: "07",
  rajasthan: "08",
  "uttar pradesh": "09",
  bihar: "10",
  sikkim: "11",
  "arunachal pradesh": "12",
  nagaland: "13",
  manipur: "14",
  mizoram: "15",
  tripura: "16",
  meghalaya: "17",
  assam: "18",
  "west bengal": "19",
  jharkhand: "20",
  odisha: "21",
  chhattisgarh: "22",
  "madhya pradesh": "23",
  gujarat: "24",
  "dadra and nagar haveli and daman and diu": "26",
  maharashtra: "27",
  karnataka: "29",
  goa: "30",
  lakshadweep: "31",
  kerala: "32",
  "tamil nadu": "33",
  puducherry: "34",
  "andaman and nicobar islands": "35",
  telangana: "36",
  "andhra pradesh": "37",
  ladakh: "38",
};

interface BrowserPlacesSuggestion {
  placePrediction?: {
    placeId?: string;
    text?: { text?: string };
    mainText?: { text?: string };
    secondaryText?: { text?: string };
    toPlace?: () => {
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

let browserPlacesPromise: Promise<unknown> | null = null;
async function ensureBrowserPlacesLib(): Promise<{
  AutocompleteSuggestion?: {
    fetchAutocompleteSuggestions: (req: {
      input: string;
      includedRegionCodes: string[];
      sessionToken?: unknown;
    }) => Promise<{ suggestions?: BrowserPlacesSuggestion[] }>;
  };
  AutocompleteSessionToken?: new () => unknown;
} | null> {
  const browserKey = (
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? ""
  ).trim();
  if (!browserKey || typeof window === "undefined") return null;

  const win = window as unknown as {
    google?: {
      maps?: {
        importLibrary?: (name: string) => Promise<unknown>;
        places?: {
          AutocompleteSuggestion?: {
            fetchAutocompleteSuggestions: (req: {
              input: string;
              includedRegionCodes: string[];
              sessionToken?: unknown;
            }) => Promise<{ suggestions?: BrowserPlacesSuggestion[] }>;
          };
          AutocompleteSessionToken?: new () => unknown;
        };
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
          return win.google.maps.importLibrary("places");
        }
        return win.google?.maps?.places ?? null;
      })
      .catch(() => null);
  }

  return (await browserPlacesPromise) as ReturnType<
    typeof ensureBrowserPlacesLib
  > extends Promise<infer T>
    ? T
    : never;
}

export function IndianAddressAutocomplete({
  id = "party-address",
  value,
  onChange,
  onPlaceResolved,
  ai,
  placeholder = "Street, area, city, PIN code",
}: {
  id?: string;
  value: string;
  onChange: (next: string) => void;
  onPlaceResolved?: (place: ResolvedIndianPlace) => void;
  ai?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [resolving, setResolving] = React.useState(false);
  const [suggestions, setSuggestions] = React.useState<AutocompletePrediction[]>(
    [],
  );
  const sessionTokenRef = React.useRef<string | null>(null);
  const browserPredictionsRef = React.useRef<
    Map<string, NonNullable<BrowserPlacesSuggestion["placePrediction"]>>
  >(new Map());
  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const handleInputChange = (next: string) => {
    onChange(next);
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (next.trim().length < 3) {
      setSuggestions([]);
      setOpen(false);
      return;
    }

    if (!sessionTokenRef.current && typeof crypto !== "undefined") {
      sessionTokenRef.current = crypto.randomUUID();
    }

    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/integrations/maps/autocomplete?query=${encodeURIComponent(next.trim())}&sessionToken=${encodeURIComponent(sessionTokenRef.current ?? "")}`,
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
          setSuggestions(data.suggestions);
          setOpen(true);
        } else {
          // Optional fallback to client Google Places Autocomplete (New) if browser key is set
          const placesLib = await ensureBrowserPlacesLib();
          if (placesLib?.AutocompleteSuggestion) {
            const resp =
              await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions(
                {
                  input: next.trim(),
                  includedRegionCodes: ["in"],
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
              mapped.push({
                placeId: pid,
                description: pred.text?.text?.trim() || next.trim(),
                mainText:
                  pred.mainText?.text?.trim() ||
                  pred.text?.text?.trim() ||
                  next.trim(),
                secondaryText: pred.secondaryText?.text?.trim() || null,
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
    sessionTokenRef.current = null;
    setSuggestions([]);
    setOpen(false);
    setResolving(true);
    try {
      const browserPred = browserPredictionsRef.current.get(pred.placeId);
      if (browserPred?.toPlace) {
        const placeObj = browserPred.toPlace();
        const { place } = await placeObj.fetchFields({
          fields: ["id", "formattedAddress", "addressComponents", "location"],
        });
        const comps = place.addressComponents ?? [];
        const pick = (type: string) =>
          comps.find((c) => c.types?.includes(type))?.longText?.trim() ?? null;
        const subpremise = pick("subpremise");
        const premise = pick("premise");
        const streetNo = pick("street_number");
        const route = pick("route");
        const sublocality2 = pick("sublocality_level_2");
        const sublocality1 =
          pick("sublocality_level_1") ??
          pick("neighborhood") ??
          pick("sublocality");
        const city = pick("locality") ?? sublocality1;
        const district = pick("administrative_area_level_2");
        const stateName = pick("administrative_area_level_1");
        const pincode = pick("postal_code");
        const gstStateCode = stateName
          ? (STATE_NAME_TO_GST_CODE[stateName.toLowerCase()] ?? null)
          : null;
        const formatted = place.formattedAddress?.trim() || pred.description;
        const line1 =
          [
            subpremise,
            premise,
            [streetNo, route].filter(Boolean).join(" ").trim() || null,
            sublocality2,
          ]
            .filter(Boolean)
            .join(", ") ||
          formatted.split(",")[0]?.trim() ||
          formatted;
        const line2 =
          sublocality1 &&
          sublocality1.toLowerCase() !== (city ?? "").toLowerCase() &&
          !line1.toLowerCase().includes(sublocality1.toLowerCase())
            ? sublocality1
            : null;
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
        onChange(formatted);
        onPlaceResolved?.({
          placeId: place.id || pred.placeId,
          description: pred.description,
          formattedAddress: formatted,
          addressLine1: line1,
          addressLine2: line2,
          city,
          district,
          pincode,
          stateName,
          gstStateCode,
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
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          place?: Omit<ResolvedIndianPlace, "description"> | null;
        };
        if (data.place) {
          onChange(data.place.formattedAddress || pred.description);
          onPlaceResolved?.({
            ...data.place,
            description: pred.description,
          });
          return;
        }
      }
      onChange(pred.description);
    } catch {
      onChange(pred.description);
    } finally {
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
              className="w-full justify-start text-left font-normal"
            >
              <div className="flex min-w-0 items-center gap-2">
                <SearchIcon
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-foreground">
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
          <div className="flex items-center justify-end gap-1 px-2 py-1 text-xs text-muted-foreground">
            <BuildingIcon className="size-3" aria-hidden="true" />
            <span>Auto-fills Indian GST State Code</span>
          </div>
        </div>
      )}
    </div>
  );
}
