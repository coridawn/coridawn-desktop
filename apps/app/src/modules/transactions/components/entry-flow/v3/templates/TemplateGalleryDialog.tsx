"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  SearchIcon,
  CheckIcon,
  CheckCircle2Icon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { BUILTIN_TEMPLATES } from "./registry";
import type { TemplateDefinition } from "./schema";

export interface TemplateGalleryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedTemplateId: string;
  onSelectTemplate: (templateId: string) => void;
}

export function TemplateGalleryDialog({
  open,
  onOpenChange,
  selectedTemplateId,
  onSelectTemplate,
}: TemplateGalleryDialogProps) {
  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState<string>("all");

  const templatesList = Object.values(BUILTIN_TEMPLATES);

  const filtered = React.useMemo(() => {
    return templatesList.filter((tpl) => {
      const matchesSearch =
        tpl.name.toLowerCase().includes(search.toLowerCase()) ||
        tpl.description.toLowerCase().includes(search.toLowerCase());
      const matchesCategory =
        categoryFilter === "all" || tpl.category === categoryFilter;
      return matchesSearch && matchesCategory;
    });
  }, [templatesList, search, categoryFilter]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <div>
              <DialogTitle className="text-lg font-semibold">Document Template Gallery</DialogTitle>
              <p className="text-xs text-muted-foreground">
                Choose a presentation layout tailored to your business model and statutory compliance needs.
              </p>
            </div>
          </div>
        </DialogHeader>

        {/* Search & Category Filter Toolbar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <div className="relative w-full sm:w-72">
            <SearchIcon className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search templates…"
              className="h-8.5 pl-8 text-xs"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
            {[
              { id: "all", label: "All Templates" },
              { id: "gst", label: "GST Statutory" },
              { id: "trade", label: "Wholesale Trade" },
              { id: "service", label: "Service / SAC" },
              { id: "pos", label: "POS / Counter" },
            ].map((cat) => (
              <Button
                key={cat.id}
                type="button"
                variant={categoryFilter === cat.id ? "default" : "outline"}
                size="xs"
                onClick={() => setCategoryFilter(cat.id)}
                className="h-7 text-[11px] whitespace-nowrap"
              >
                {cat.label}
              </Button>
            ))}
          </div>
        </div>

        {/* Templates Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-3">
          {filtered.map((tpl) => {
            const isSelected = selectedTemplateId === tpl.id;
            const isThermal = tpl.paperSpec.size === "Thermal80";

            return (
              <div
                key={tpl.id}
                onClick={() => {
                  onSelectTemplate(tpl.id);
                  onOpenChange(false);
                }}
                className={cn(
                  "group relative flex flex-col justify-between rounded-xl border p-4 transition-all cursor-pointer hover:shadow-md",
                  isSelected
                    ? "border-primary bg-primary/5 shadow-xs ring-1 ring-primary"
                    : "border-border/80 bg-card hover:border-primary/50",
                )}
              >
                <div>
                  {/* Thumbnail Representation */}
                  <div className="relative mb-3 flex h-36 w-full items-center justify-center overflow-hidden rounded-lg border border-border/70 bg-desk p-3">
                    {/* Simulated Mini Document Sheet */}
                    <div
                      className={cn(
                        "rounded-[1px] border border-paper-border bg-paper p-2 text-[8px] text-paper-foreground shadow-xs transition-transform group-hover:scale-105",
                        isThermal ? "w-20 h-28 flex flex-col justify-between" : "w-24 h-32 flex flex-col justify-between",
                      )}
                    >
                      {/* Mini Header */}
                      <div className="flex items-start justify-between border-b border-paper-border pb-1">
                        <div className="h-2 w-6 rounded bg-zinc-300 dark:bg-zinc-700" />
                        <span className="font-bold text-[7px] uppercase tracking-tighter">
                          {isThermal ? "RECEIPT" : "INVOICE"}
                        </span>
                      </div>

                      {/* Mini Table Rows */}
                      <div className="space-y-1 py-1">
                        <div className="h-1.5 w-full rounded bg-zinc-200 dark:bg-zinc-800" />
                        <div className="h-1.5 w-4/5 rounded bg-zinc-200 dark:bg-zinc-800" />
                        <div className="h-1.5 w-full rounded bg-zinc-200 dark:bg-zinc-800" />
                      </div>

                      {/* Mini Footer */}
                      <div className="border-t border-paper-border pt-1 flex items-center justify-between">
                        <span className="text-[6px] text-zinc-400">Total</span>
                        <div className="h-2 w-8 rounded bg-primary/40" />
                      </div>
                    </div>

                    {isSelected && (
                      <div className="absolute right-2 top-2 rounded-full bg-primary p-1 text-primary-foreground shadow-sm">
                        <CheckIcon className="size-3" />
                      </div>
                    )}
                  </div>

                  {/* Header & Badges */}
                  <div className="flex items-start justify-between gap-1 pb-1">
                    <h3 className="font-semibold text-xs text-foreground">{tpl.name}</h3>
                    <Badge variant={tpl.category === "gst" ? "default" : "secondary"} className="text-[10px] px-1.5 py-0">
                      {tpl.paperSpec.size}
                    </Badge>
                  </div>

                  <p className="text-[11px] text-muted-foreground line-clamp-2">
                    {tpl.description}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between pt-2 border-t border-border/60">
                  <span className="text-[10px] text-muted-foreground capitalize">
                    Style: {tpl.tableStyle} · {tpl.density}
                  </span>

                  <Button
                    type="button"
                    variant={isSelected ? "secondary" : "ghost"}
                    size="xs"
                    className="h-6 text-[11px] font-medium"
                  >
                    {isSelected ? "Active" : "Apply"}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
