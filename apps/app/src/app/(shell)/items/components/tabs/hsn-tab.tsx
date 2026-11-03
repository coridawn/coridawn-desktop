"use client";

import * as React from "react";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { SparklesIcon, CheckIcon, SearchIcon, TriangleAlertIcon, InfoIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import type { HsnCandidate } from "@indisoftpro/services/stock";

interface HsnTabProps {
  hsnSac: string;
  onHsnSacChange: (val: string) => void;
  matchedCandidate?: HsnCandidate | null;
  onSelectCandidate?: (candidate: HsnCandidate) => void;
  onSearchCandidate?: (query: string) => Promise<HsnCandidate[]>;
  itemType: string;
  fieldProvenance?: Record<string, "user" | "suggested" | "default">;
}

export function HsnTab({
  hsnSac,
  onHsnSacChange,
  matchedCandidate,
  onSelectCandidate,
  onSearchCandidate,
  itemType,
  fieldProvenance,
}: HsnTabProps) {
  const [searchQuery, setSearchQuery] = React.useState(hsnSac);
  const [searchResults, setSearchResults] = React.useState<HsnCandidate[]>([]);
  const [isSearching, setIsSearching] = React.useState(false);
  const isSuggested = fieldProvenance?.hsnSac === "suggested";

  React.useEffect(() => {
    setSearchQuery(hsnSac);
  }, [hsnSac]);

  const handleSearch = async (query: string) => {
    setSearchQuery(query);
    onHsnSacChange(query);
    if (!query || query.length < 2 || !onSearchCandidate) {
      setSearchResults([]);
      return;
    }
    setIsSearching(true);
    try {
      const results = await onSearchCandidate(query);
      setSearchResults(results || []);
    } catch {
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const codeLength = (hsnSac || "").trim().length;
  const isSac = itemType === "service" || (hsnSac || "").startsWith("99");

  return (
    <div className="space-y-6">
      {/* Code Input Card */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
              <span>{isSac ? "SAC Code (Services)" : "HSN Code (Goods)"}</span>
              {isSuggested && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                  <SparklesIcon className="size-3" />
                  Auto-matched
                </span>
              )}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Harmonized System of Nomenclature code for statutory GST classification & reporting.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="hsn-code-input" className="text-xs font-medium text-foreground">
            {isSac ? "6-digit SAC Code" : "4, 6, or 8-digit HSN Code"}
          </Label>
          <div className="relative">
            <Input
              id="hsn-code-input"
              value={searchQuery}
              onChange={(e) => handleSearch(e.target.value)}
              placeholder={isSac ? "e.g. 998314 (IT design & development)" : "e.g. 847130 (Laptops & microcomputers)"}
              className="pr-10 text-sm font-mono tracking-wider"
            />
            <div className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
              {isSearching ? (
                <span className="inline-block size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              ) : (
                <SearchIcon className="size-4" />
              )}
            </div>
          </div>
        </div>

        {/* Live suggestions dropdown when typing */}
        {searchResults.length > 0 && (
          <div className="rounded-lg border border-border bg-surface-secondary/50 p-2 space-y-1 max-h-60 overflow-y-auto">
            <span className="text-[11px] font-medium text-muted-foreground px-2 py-1 block">
              Matching official codes:
            </span>
            {searchResults.map((c) => (
              <button
                key={c.code}
                type="button"
                onClick={() => {
                  onHsnSacChange(c.code);
                  setSearchQuery(c.code);
                  setSearchResults([]);
                  onSelectCandidate?.(c);
                }}
                className="w-full text-left px-3 py-2 rounded-md hover:bg-card border border-transparent hover:border-border transition-colors flex items-center justify-between text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-foreground">{c.code}</span>
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      {c.isService ? "SAC" : "HSN"}
                    </span>
                    <span className="text-primary font-medium text-[11px]">{c.igstRate}% GST</span>
                  </div>
                  <p className="text-muted-foreground text-[11px] line-clamp-1 mt-0.5">{c.description}</p>
                </div>
                <Button variant="ghost" size="sm" className="h-7 text-xs">
                  Select
                </Button>
              </button>
            ))}
          </div>
        )}

        {/* Matched Details Preview */}
        {matchedCandidate ? (
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <CheckIcon className="size-3.5 text-primary" />
                Matched Official Classification
              </span>
              <span className="text-xs font-mono font-bold text-primary">
                {matchedCandidate.igstRate}% GST Slab
              </span>
            </div>
            <p className="text-xs text-foreground/90 font-medium">
              {matchedCandidate.description}
            </p>
            {matchedCandidate.unit && (
              <p className="text-[11px] text-muted-foreground">
                Official GST Unit (UQC): <span className="font-semibold text-foreground">{matchedCandidate.unit}</span>
              </p>
            )}
          </div>
        ) : codeLength > 0 && (
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground flex items-center gap-2">
            <InfoIcon className="size-4 shrink-0 text-muted-foreground" />
            <span>Custom or unverified code entered. Ensure it matches your statutory invoice category.</span>
          </div>
        )}

        {/* Turnover-based statutory digit hint */}
        <div className="rounded-lg border border-border bg-surface-secondary/40 p-3.5 space-y-2 text-xs">
          <div className="flex items-center gap-1.5 font-medium text-foreground">
            <InfoIcon className="size-4 text-primary shrink-0" />
            <span>CBIC Notification No. 78/2020 — Mandatory Digit Guidelines</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-muted-foreground text-[11px]">
            <li>
              <strong className="text-foreground">Turnover up to ₹5 Crores:</strong> 4 digits mandatory on B2B invoices (optional on B2C invoices).
            </li>
            <li>
              <strong className="text-foreground">Turnover above ₹5 Crores:</strong> 6 digits mandatory on all B2B and B2C invoices.
            </li>
            <li>
              <strong className="text-foreground">Import & Export:</strong> 8-digit HSN code mandatory regardless of turnover.
            </li>
            <li>
              <strong className="text-foreground">Services (SAC):</strong> Always 6 digits starting with 99.
            </li>
          </ul>

          {codeLength > 0 && codeLength < 4 && !isSac && (
            <div className="flex items-center gap-1.5 text-warning font-medium text-[11px] pt-1">
              <TriangleAlertIcon className="size-3.5 shrink-0" />
              <span>Current code has only {codeLength} digits. At least 4 digits are recommended for GST compliance.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
