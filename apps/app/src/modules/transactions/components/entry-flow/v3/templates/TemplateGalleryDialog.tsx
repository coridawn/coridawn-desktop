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
import { SearchIcon, CheckIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { BUILTIN_TEMPLATES, normalizeTemplateId } from "./registry";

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

  const canonicalSelected = normalizeTemplateId(selectedTemplateId);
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
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto rounded-modal">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <div>
              <DialogTitle className="text-heading font-semibold text-foreground">
                Document Template Gallery
              </DialogTitle>
              <p className="mt-0.5 text-caption text-muted-foreground">
                Choose a live document layout tailored to your billing style and
                GST compliance needs.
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
              size="sm"
              className="pl-8"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
            {[
              { id: "all", label: "All Templates" },
              { id: "gst", label: "GST Invoices" },
              { id: "service", label: "Services / Quote" },
              { id: "pos", label: "80mm Thermal POS" },
            ].map((cat) => (
              <Button
                key={cat.id}
                type="button"
                variant={categoryFilter === cat.id ? "default" : "outline"}
                size="xs"
                onClick={() => setCategoryFilter(cat.id)}
                className="h-(--control-h-compact) text-caption whitespace-nowrap"
              >
                {cat.label}
              </Button>
            ))}
          </div>
        </div>

        {/* Templates Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3">
          {filtered.map((tpl) => {
            const isSelected = canonicalSelected === tpl.id;
            const isThermal = tpl.paperSpec.size === "Thermal80";
            const isClassicTally = tpl.id === "classic-tally-gst";

            return (
              <div
                key={tpl.id}
                role="button"
                tabIndex={0}
                data-testid={`template-card-${tpl.id}`}
                onClick={() => {
                  onSelectTemplate(tpl.id);
                  onOpenChange(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectTemplate(tpl.id);
                    onOpenChange(false);
                  }
                }}
                className={cn(
                  "group relative flex flex-col justify-between rounded-card border p-4 transition-colors cursor-pointer",
                  isSelected
                    ? "bg-badge-info/15 ring-1 ring-focus shadow-section"
                    : "border-border bg-card hover:border-border-strong",
                )}
              >
                <div>
                  {/* Thumbnail Representation */}
                  <div className="relative mb-3 flex h-36 w-full items-center justify-center overflow-hidden rounded-control border border-border bg-desk p-3">
                    <div
                      className={cn(
                        "rounded-control bg-paper p-2.5 text-paper-foreground shadow-section transition-transform group-hover:scale-105",
                        isThermal
                          ? "w-24 h-28 flex flex-col justify-between border-solid border-paper-border tabular-nums"
                          : isClassicTally
                            ? "w-28 h-32 flex flex-col justify-between border-2 border-paper-foreground"
                            : "w-28 h-32 flex flex-col justify-between border-paper-border",
                      )}
                    >
                      <div
                        className={cn(
                          "flex items-start justify-between border-b pb-1.5",
                          isThermal
                            ? "border-solid border-paper-border"
                            : "border-paper-border",
                        )}
                      >
                        <div className="h-2.5 w-8 rounded-control bg-border-strong" />
                        <span className="text-caption font-bold tracking-tight">
                          {isThermal ? "POS" : "INV"}
                        </span>
                      </div>

                      <div
                        className={cn(
                          "space-y-1.5 py-1",
                          isClassicTally && "border border-paper-border p-1",
                        )}
                      >
                        <div className="h-1.5 w-full rounded bg-muted" />
                        <div className="h-1.5 w-4/5 rounded bg-muted" />
                        <div className="h-1.5 w-full rounded bg-muted" />
                      </div>

                      <div
                        className={cn(
                          "border-t pt-1.5 flex items-center justify-between",
                          isThermal
                            ? "border-solid border-paper-border"
                            : "border-paper-border",
                        )}
                      >
                        <span className="text-caption text-muted-foreground">
                          Total
                        </span>
                        <div className="h-2 w-9 rounded bg-primary/50" />
                      </div>
                    </div>

                    {isSelected && (
                      <div className="absolute right-2.5 top-2.5 rounded-full bg-primary p-1 text-primary-foreground shadow-sm">
                        <CheckIcon className="size-3.5" />
                      </div>
                    )}
                  </div>

                  {/* Header & Badges */}
                  <div className="flex items-center justify-between gap-2 pb-1">
                    <h3 className="text-label font-semibold text-foreground">
                      {tpl.name}
                    </h3>
                    <Badge
                      variant={
                        tpl.id === "modern-gst-a4" ? "info-light" : "secondary"
                      }
                      radius="full"
                    >
                      {isThermal ? "80mm Roll" : tpl.paperSpec.size}
                    </Badge>
                  </div>

                  <p className="text-caption text-muted-foreground mt-1 min-h-10">
                    {tpl.description}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between pt-2.5 border-t border-border">
                  <span className="text-caption text-muted-foreground capitalize">
                    {tpl.tableStyle} ·{" "}
                    {tpl.density === "compact"
                      ? "Compact"
                      : tpl.density === "spacious"
                        ? "Airy"
                        : "Comfortable"}
                  </span>

                  <Button
                    type="button"
                    variant={isSelected ? "secondary" : "ghost"}
                    size="xs"
                    className="h-(--control-h-compact) text-caption font-medium"
                  >
                    {isSelected ? "Active Template" : "Use Template"}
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
