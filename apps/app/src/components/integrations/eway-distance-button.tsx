"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import { TruckIcon } from "@coridawn/ui/components/ui/icons";

/**
 * One-click E-Way Bill transport distance calculator powered by Google Maps Routes API.
 */
export function EwayDistanceButton({
  defaultOrigin = "",
  defaultDestination = "",
  voucherId,
  onDistanceCalculated,
}: {
  defaultOrigin?: string;
  defaultDestination?: string;
  voucherId?: string | null;
  onDistanceCalculated: (distanceKm: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [origin, setOrigin] = React.useState(defaultOrigin);
  const [destination, setDestination] = React.useState(defaultDestination);
  const [loading, setLoading] = React.useState(false);
  const [note, setNote] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (defaultOrigin && !origin) setOrigin(defaultOrigin);
  }, [defaultOrigin, origin]);

  React.useEffect(() => {
    if (defaultDestination && !destination) setDestination(defaultDestination);
  }, [defaultDestination, destination]);

  const compute = async () => {
    setNote(null);
    if (!origin.trim() || !destination.trim()) {
      setNote("Enter both dispatch and destination PIN/city.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/integrations/maps/distance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: origin.trim(),
          destination: destination.trim(),
          ...(voucherId ? { voucherId } : {}),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        configured?: boolean;
        distanceKm?: string | null;
        durationText?: string | null;
        error?: string;
      };
      if (!json.configured) {
        setNote(
          "Configure Google Maps API key in Vercel to auto-calculate distance.",
        );
        return;
      }
      if (!json.distanceKm) {
        setNote(json.error ?? "Could not calculate distance.");
        return;
      }
      onDistanceCalculated(json.distanceKm);
      setNote(
        json.durationText
          ? `Set ${json.distanceKm} km (~${json.durationText} drive).`
          : `Set ${json.distanceKm} km.`,
      );
      setOpen(false);
    } catch {
      setNote("Distance request failed. Enter km manually.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            data-testid="eway-calculate-distance-btn"
            className="gap-1 px-2 text-xs text-primary voucher-no-print"
          />
        }
      >
        <TruckIcon className="size-3" aria-hidden="true" />
        <span>Calculate Distance</span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-3">
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-foreground">
            E-Way Bill Road Distance (km)
          </span>
          <Input
            size="sm"
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
            placeholder="Dispatch PIN / city (e.g. 110020)"
            aria-label="Dispatch origin PIN or address"
          />
          <Input
            size="sm"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="Recipient PIN / city (e.g. 400001)"
            aria-label="Recipient destination PIN or address"
          />
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
          <div className="flex justify-end gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setOpen(false)}
            >
              Close
            </Button>
            <Button
              type="button"
              size="sm"
              variant="primary"
              loading={loading}
              onClick={() => void compute()}
            >
              Compute km
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
