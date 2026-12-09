"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { BuildingIcon, SearchIcon } from "@coridawn/ui/components/ui/icons";
import { Spinner } from "@coridawn/ui/components/ui/spinner";

export interface ResolvedIndianPlace {
  placeId: string;
  description: string;
  formattedAddress: string;
  city: string | null;
  district: string | null;
  pincode: string | null;
  stateName: string | null;
  gstStateCode: string | null;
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
  const [suggestions, setSuggestions] = React.useState<ResolvedIndianPlace[]>(
    [],
  );
  const sessionTokenRef = React.useRef<string | null>(null);
  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const handleInputChange = (next: string) => {
    onChange(next);
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (next.trim().length < 4) {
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
          suggestions?: ResolvedIndianPlace[];
        };
        if (data.configured && Array.isArray(data.suggestions) && data.suggestions.length > 0) {
          setSuggestions(data.suggestions);
          setOpen(true);
        } else {
          setSuggestions([]);
          setOpen(false);
        }
      } catch {
        setSuggestions([]);
        setOpen(false);
      } finally {
        setLoading(false);
      }
    }, 350);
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
        {loading && (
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
              onClick={() => {
                onChange(s.formattedAddress);
                onPlaceResolved?.(s);
                setSuggestions([]);
                setOpen(false);
                sessionTokenRef.current = null;
              }}
              className="w-full justify-between text-left font-normal"
            >
              <div className="flex min-w-0 items-center gap-2">
                <SearchIcon
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-foreground">
                    {s.description}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {s.formattedAddress}
                  </p>
                </div>
              </div>
              {s.gstStateCode && (
                <Badge variant="info-light" className="shrink-0">
                  GST {s.gstStateCode}
                </Badge>
              )}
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
