"use client";

import React, { useMemo } from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/patterns";
import {
  CheckIcon,
  ClockIcon,
  PackageIcon,
  SparklesIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import type { ItemTabId } from "@indisoftpro/contracts";
import { useItemEditor } from "../context/item-context";

export function AssistantPanel() {
  const { state, dispatch } = useItemEditor();
  const { data, suggestions, dismissedSuggestions, isLoadingSuggestions } =
    state;

  // Calculate real completion percentage
  const completion = useMemo(() => {
    const checks = [
      Boolean(data.name?.trim()),
      Boolean(data.unitId),
      Boolean(data.stockGroupId),
      Boolean(data.sellingPrice || data.buyingPrice),
      Boolean(data.hsnSac),
      Boolean(data.gstRate),
      Boolean(data.description?.trim()),
      Boolean(data.alias?.trim()),
    ];
    const filled = checks.filter(Boolean).length;
    return Math.round((filled / checks.length) * 100);
  }, [data]);

  // Click-to-focus field handler
  const handleFocusField = (fieldName: string, tabId: ItemTabId) => {
    dispatch({ type: "SET_ACTIVE_TAB", tab: tabId });
    setTimeout(() => {
      const el = document.querySelector(`[name="${fieldName}"]`) as HTMLElement;
      if (el) {
        el.focus();
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 100);
  };

  // Filter non-dismissed suggestions
  const activeSuggestions = suggestions.filter(
    (s) => !dismissedSuggestions.has(s.code),
  );

  return (
    <aside className="flex flex-col gap-4 w-full">
      {/* ------------------------------------------------------------------ */}
      {/* Card 1: Form Completion Gauge                                      */}
      {/* ------------------------------------------------------------------ */}
      <Card className="shadow-(--p-shadow-100)">
        <CardHeader className="p-3 pb-2">
          <CardTitle className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <span>Item Completeness</span>
            <span className="tabular-nums font-semibold text-foreground">
              {completion}%
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 p-3 pt-0">
          {/* Progress bar */}
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full transition-colors duration-200 ${
                completion >= 80
                  ? "bg-chart-2"
                  : completion >= 50
                    ? "bg-chart-1"
                    : "bg-amber-500"
              }`}
              style={{ width: `${completion}%` }}
            />
          </div>

          {/* Missing / Needs Attention Items */}
          <div className="flex flex-col gap-1 pt-1">
            {!data.name?.trim() && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => handleFocusField("name", "overview")}
                className="h-auto w-full justify-between px-0 py-0.5 text-left text-xs font-normal text-destructive hover:bg-transparent hover:underline"
              >
                <span>• Item title is required</span>
                <span className="text-xs text-muted-foreground">
                  Overview →
                </span>
              </Button>
            )}
            {!data.unitId && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => handleFocusField("unitId", "overview")}
                className="h-auto w-full justify-between px-0 py-0.5 text-left text-xs font-normal text-destructive hover:bg-transparent hover:underline"
              >
                <span>• Base unit of measure required</span>
                <span className="text-xs text-muted-foreground">
                  Overview →
                </span>
              </Button>
            )}
            {!data.hsnSac && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => handleFocusField("hsnSac", "overview")}
                className="h-auto w-full justify-between px-0 py-0.5 text-left text-xs font-normal text-amber-600 dark:text-amber-400 hover:bg-transparent hover:underline"
              >
                <span>• HSN / SAC code missing</span>
                <span className="text-xs text-muted-foreground">
                  Overview →
                </span>
              </Button>
            )}
            {!data.gstRate && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => handleFocusField("gstRate", "overview")}
                className="h-auto w-full justify-between px-0 py-0.5 text-left text-xs font-normal text-amber-600 dark:text-amber-400 hover:bg-transparent hover:underline"
              >
                <span>• GST tax rate not set</span>
                <span className="text-xs text-muted-foreground">
                  Overview →
                </span>
              </Button>
            )}
            {!data.sellingPrice && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => handleFocusField("sellingPrice", "overview")}
                className="h-auto w-full justify-between px-0 py-0.5 text-left text-xs font-normal text-muted-foreground hover:bg-transparent hover:underline"
              >
                <span>• Standard selling price empty</span>
                <span className="text-xs text-muted-foreground">
                  Overview →
                </span>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ------------------------------------------------------------------ */}
      {/* Card 2: AI & Statutory Tax Recommendations                        */}
      {/* ------------------------------------------------------------------ */}
      <Card className="shadow-(--p-shadow-100)">
        <CardHeader className="p-3 pb-2">
          <CardTitle className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <SparklesIcon className="size-3.5 text-ai" />
              <span>Tax Recommendations</span>
            </span>
            {isLoadingSuggestions && (
              <ClockIcon className="size-3 animate-spin text-muted-foreground" />
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2.5 p-3 pt-0">
          {activeSuggestions.length === 0 ? (
            <div className="py-2 text-center text-xs text-muted-foreground">
              {isLoadingSuggestions
                ? "Analyzing statutory schedules..."
                : data.name?.trim().length < 3
                  ? "Type item name to view verified HSN and GST matches."
                  : "No automated statutory match. Review manually."}
            </div>
          ) : (
            activeSuggestions.slice(0, 3).map((s) => (
              <div
                key={s.code}
                className="flex flex-col gap-1.5 rounded-md border border-border/70 bg-muted/30 p-2.5 transition-colors hover:bg-muted/50"
              >
                <div className="flex items-start justify-between gap-1">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="tabular-nums font-semibold text-xs text-foreground">
                        {s.code}
                      </span>
                      <Badge variant="outline" size="xs">
                        {s.gstRate}% GST
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        ({Math.round(s.confidence * 100)}% match)
                      </span>
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                      {s.description}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() =>
                      dispatch({ type: "DISMISS_SUGGESTION", code: s.code })
                    }
                    className="text-muted-foreground hover:text-foreground"
                    title="Dismiss"
                  >
                    <XIcon className="size-3.5" />
                  </Button>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-muted-foreground italic">
                    {s.source === "ai"
                      ? "AI Classification"
                      : "Official Schedule"}
                  </span>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      dispatch({
                        type: "APPLY_SUGGESTION",
                        suggestion: s,
                        appliedFields: {
                          hsnSac: s.code,
                          gstRate: s.gstRate,
                          taxability: "taxable",
                          gstSupplyType: s.isService ? "services" : "goods",
                        },
                      });
                    }}
                    className="gap-1"
                  >
                    <CheckIcon className="size-3 text-chart-2" />
                    <span>Apply</span>
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* ------------------------------------------------------------------ */}
      {/* Card 3: Media Gallery Preview                                      */}
      {/* ------------------------------------------------------------------ */}
      <Card className="shadow-(--p-shadow-100)">
        <CardHeader className="p-3 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Product Media
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 p-3 pt-0">
          {!data.media || data.media.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-md border border-border bg-surface-subdued py-4 text-center text-xs text-muted-foreground">
              <PackageIcon className="mb-1 size-6 text-muted-foreground/40" />
              <span>No image attached.</span>
              <span className="text-xs">Add media URL in Additional tab</span>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {data.media.map((url, idx) => (
                <div
                  key={idx}
                  className="relative aspect-square overflow-hidden rounded-md border border-border bg-muted"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={url}
                    alt={data.name || "Item image"}
                    className="h-full w-full object-cover"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = "none";
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </aside>
  );
}
