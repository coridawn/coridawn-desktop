"use client";

import React, { useState } from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { PlusIcon } from "@indisoftpro/ui/components/ui/icons";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { saveUnitAction } from "../../../actions";
import { useItemEditor } from "../../context/item-context";

export function UnitQuickAdd({
  onCreated,
}: {
  onCreated?: (unitId: string) => void;
}) {
  const { bundle, dispatch } = useItemEditor();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [decimalPlaces, setDecimalPlaces] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSubmitting(true);
    setError(null);

    const res = await saveUnitAction({
      name: name.trim(),
      symbol: symbol.trim() || name.trim(),
      isSimple: true,
      decimalPlaces,
    });

    setIsSubmitting(false);

    if (res.ok) {
      if (res.data) {
        bundle.units.push(res.data);
        dispatch({ type: "SET_FIELD", field: "unitId", value: res.data.id });
        onCreated?.(res.data.id);
      }
      setName("");
      setSymbol("");
      setOpen(false);
    } else {
      setError(res.error || "Failed to create unit");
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
            className="h-8 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <PlusIcon className="size-3.5" />
            <span>New unit</span>
          </Button>
        }
      />
      <PopoverContent className="w-80 p-4" align="start">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="font-medium text-sm">Add custom unit</div>
          {error && <div className="text-destructive text-xs">{error}</div>}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="unit-name" className="text-xs">
              Unit name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="unit-name"
              placeholder="e.g. Barrel, Roll, Carton"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!symbol) setSymbol(e.target.value.slice(0, 4));
              }}
              className="h-8 text-xs"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="unit-symbol" className="text-xs">
                Symbol
              </Label>
              <Input
                id="unit-symbol"
                placeholder="e.g. BRL"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="unit-dp" className="text-xs">
                Decimals
              </Label>
              <Input
                id="unit-dp"
                type="number"
                min={0}
                max={4}
                value={decimalPlaces}
                onChange={(e) => setDecimalPlaces(Number(e.target.value) || 0)}
                className="h-8 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setOpen(false)}
              className="h-7 text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting || !name.trim()}
              className="h-7 text-xs"
              loading={isSubmitting}
            >
              Create unit
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
