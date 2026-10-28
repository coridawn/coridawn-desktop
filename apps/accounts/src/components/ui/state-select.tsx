"use client";

import * as React from "react";
import { GST_STATES, type GstState } from "@indisoftpro/tax";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  ChevronsUpDownIcon,
  CheckIcon,
  SearchIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface StateSelectProps {
  value?: string; // 2-digit state code (e.g. "27")
  onChange?: (code: string) => void;
  disabled?: boolean;
  placeholder?: string;
  id?: string;
}

export function StateSelect({
  value,
  onChange,
  disabled,
  placeholder = "Select state or union territory",
  id,
}: StateSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");

  const selectedState = React.useMemo(() => {
    return GST_STATES.find((s) => s.code === value);
  }, [value]);

  const filteredStates = React.useMemo(() => {
    if (!search.trim()) return GST_STATES;
    const q = search.toLowerCase().trim();
    return GST_STATES.filter(
      (s) => s.code.includes(q) || s.name.toLowerCase().includes(q),
    );
  }, [search]);

  const handleSelect = (code: string) => {
    if (onChange) {
      onChange(code);
    }
    setOpen(false);
    setSearch("");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="outline"
            disabled={disabled}
            className="flex h-9 w-full items-center justify-between px-3 text-left font-normal text-sm sm:h-9"
          >
            <span className="truncate">
              {selectedState ? (
                <span>
                  <span className="me-2 font-mono font-medium text-xs text-muted-foreground">
                    {selectedState.code}
                  </span>
                  {selectedState.name}
                </span>
              ) : (
                <span className="text-muted-foreground">{placeholder}</span>
              )}
            </span>
            <ChevronsUpDownIcon className="size-4 shrink-0 text-muted-foreground" />
          </Button>
        }
      />
      <PopoverContent align="start" className="w-[320px] p-2">
        <div className="relative mb-2">
          <SearchIcon className="absolute inset-s-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search state name or code..."
            className="h-8 ps-8 text-xs"
            autoFocus
          />
        </div>
        <div className="max-h-55 overflow-y-auto">
          {filteredStates.length === 0 ? (
            <div className="py-4 text-center text-xs text-muted-foreground">
              No state matching &quot;{search}&quot;
            </div>
          ) : (
            filteredStates.map((state: GstState) => {
              const isSelected = state.code === value;
              return (
                <Button
                  key={state.code}
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleSelect(state.code)}
                  className={cn(
                    "flex h-auto w-full items-center justify-between rounded-md px-2 py-1.5 text-start text-xs transition-colors hover:bg-accent font-normal",
                    isSelected
                      ? "bg-accent font-medium text-primary"
                      : "text-foreground",
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span className="w-5 font-mono text-xs text-muted-foreground">
                      {state.code}
                    </span>
                    <span>{state.name}</span>
                  </div>
                  {isSelected && (
                    <CheckIcon className="size-3.5 text-primary" />
                  )}
                </Button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
