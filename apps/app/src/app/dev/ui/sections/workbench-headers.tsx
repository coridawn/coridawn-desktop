"use client";

import * as React from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { ContextualSaveBar } from "@indisoftpro/ui/components/ui/contextual-save-bar";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@indisoftpro/ui/components/ui/frame";
import {
  BarChart3Icon,
  CalendarIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  MoreHorizontalIcon,
  PackageIcon,
  PlusIcon,
  PrinterIcon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { TopBarPrevNextStepper } from "@indisoftpro/ui/components/ui/page-top-bar";
import { FilterPillBar } from "@indisoftpro/ui/components/patterns/filter-pill-bar";
import { PageHeader } from "@indisoftpro/ui/components/patterns/page-header";

type SavePillPreviewMode = "clean" | "dirty" | "saving" | "saved" | "error";

export function WorkbenchHeadersSection() {
  const [pillMode, setPillMode] =
    React.useState<SavePillPreviewMode>("dirty");

  return (
    <div className="flex flex-col gap-6">
      <Frame>
        <FrameHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <FrameTitle>
                Headers &amp; Unified 52px Top Bars (Polaris Sept 2026)
              </FrameTitle>
              <FrameDescription>
                Interactive centered dark floating ContextualSaveBar pill + all 4
                canonical page header archetypes.
              </FrameDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(["clean", "dirty", "saving", "saved", "error"] as const).map(
                (mode) => (
                  <Button
                    key={mode}
                    size="sm"
                    variant={pillMode === mode ? "primary" : "secondary"}
                    onClick={() => setPillMode(mode)}
                  >
                    {mode}
                  </Button>
                ),
              )}
            </div>
          </div>
        </FrameHeader>
        <FramePanel className="flex flex-col gap-5 bg-surface-secondary/50 p-4">
          {/* Archetype 3: Create / Edit Form + Floating SaveBar Pill */}
          <div className="overflow-hidden rounded-card border border-border bg-page-bg shadow-container">
            <div className="flex h-top-bar items-center justify-between gap-3 border-b border-border/60 px-4">
              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                <Button
                  size="icon"
                  variant="tertiary"
                  aria-label="Back to items"
                  className="size-7 rounded-full text-muted-foreground"
                >
                  <ChevronLeftIcon className="size-4" aria-hidden="true" />
                </Button>
                <PackageIcon
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="truncate text-label font-medium text-muted-foreground">
                  Items
                </span>
              </div>

              <div className="flex shrink-0 items-center justify-center">
                {pillMode === "clean" ? (
                  <span className="text-xs text-muted-foreground">
                    Center slot empty when clean
                  </span>
                ) : (
                  <ContextualSaveBar
                    placement="inline"
                    dirty={pillMode === "dirty" || pillMode === "saving"}
                    saving={pillMode === "saving"}
                    justSaved={pillMode === "saved"}
                    saveError={
                      pillMode === "error"
                        ? "SKU conflicts with archived item"
                        : null
                    }
                    warnOnUnload={false}
                    enableKeyboardShortcut={false}
                    message="Unsaved item"
                    onSave={() => setPillMode("saved")}
                    onDiscard={() => setPillMode("clean")}
                  />
                )}
              </div>

              <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
                <Button size="sm" variant="secondary">
                  Duplicate
                </Button>
                <TopBarPrevNextStepper
                  previousLabel="Previous item"
                  nextLabel="Next item"
                />
              </div>
            </div>
            <div className="px-6 py-4">
              <div className="flex items-center gap-2">
                <h2 className="text-title font-semibold tracking-tight text-foreground">
                  Brass Globe Valve 25mm
                </h2>
                <Badge variant="warning-light">Draft</Badge>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Archetype 3 · Create / Edit Form (primary Save yields in header
                while dirty pill is active)
              </p>
            </div>
          </div>

          {/* Archetype 2: Analytics / Reports Dashboard */}
          <div className="overflow-hidden rounded-card border border-border bg-page-bg shadow-container">
            <div className="flex h-top-bar items-center justify-between gap-3 px-4">
              <div className="flex min-w-0 items-center gap-2">
                <BarChart3Icon
                  className="size-4 shrink-0 text-chart-1"
                  aria-hidden="true"
                />
                <span className="text-sm font-semibold tracking-tight text-foreground">
                  Analytics
                </span>
                <span className="hidden truncate text-xs text-muted-foreground sm:inline">
                  Refreshed today at 9:24 pm
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  size="icon"
                  variant="secondary"
                  aria-label="More options"
                  className="size-control-sm"
                >
                  <MoreHorizontalIcon className="size-3.5" aria-hidden="true" />
                </Button>
                <Button size="sm" variant="secondary">
                  Live View
                  <ChevronDownIcon className="size-3" aria-hidden="true" />
                </Button>
                <Button size="sm" variant="primary">
                  <SparklesIcon className="size-3.5" aria-hidden="true" />
                  Indi Query
                </Button>
              </div>
            </div>
            <div className="px-4 pb-4 pt-1">
              <FilterPillBar
                start={
                  <>
                    <Button size="sm" variant="secondary">
                      <CalendarIcon className="size-3.5" aria-hidden="true" />
                      Today
                      <ChevronDownIcon className="size-3" aria-hidden="true" />
                    </Button>
                    <Button size="sm" variant="secondary">
                      FY 2026-27
                      <ChevronDownIcon className="size-3" aria-hidden="true" />
                    </Button>
                    <Badge variant="outline">INR ₹</Badge>
                  </>
                }
                end={
                  <span className="text-xs text-muted-foreground">
                    Archetype 2 · Analytics / Reports (no divider line under
                    pills)
                  </span>
                }
              />
            </div>
          </div>

          {/* Archetype 1 & 4 side by side */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-card border border-border bg-page-bg p-4 shadow-container">
              <PageHeader
                variant="index"
                icon={PackageIcon}
                iconColor="text-chart-1"
                title="Items catalog"
                description="Archetype 1 · Index / List view"
                badge={<Badge variant="info-light">123 active</Badge>}
                secondaryActions={
                  <Button size="sm" variant="secondary">
                    Export
                  </Button>
                }
                primaryAction={
                  <Button size="sm" variant="primary" primaryCta>
                    <PlusIcon className="size-3.5" aria-hidden="true" />
                    New item
                  </Button>
                }
              />
            </div>

            <div className="overflow-hidden rounded-card border border-border bg-page-bg shadow-container">
              <div className="flex h-top-bar items-center justify-between gap-2 border-b border-border/60 px-4">
                <div className="flex items-center gap-1.5">
                  <Button
                    size="icon"
                    variant="tertiary"
                    aria-label="Back to orders"
                    className="size-7 rounded-full text-muted-foreground"
                  >
                    <ChevronLeftIcon className="size-4" aria-hidden="true" />
                  </Button>
                  <span className="text-label font-medium text-muted-foreground">
                    Vouchers
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="icon"
                    variant="secondary"
                    aria-label="Print voucher"
                    className="size-control-sm"
                  >
                    <PrinterIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                  <Button size="sm" variant="secondary">
                    Amend
                  </Button>
                  <TopBarPrevNextStepper />
                </div>
              </div>
              <div className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-title font-semibold tabular-nums text-foreground">
                    INV-2026-0148
                  </span>
                  <Badge variant="success-light">Posted</Badge>
                  <Badge variant="outline">Sales</Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Archetype 4 · Detail / Read view with joined prev/next stepper
                </p>
              </div>
            </div>
          </div>
        </FramePanel>
      </Frame>
    </div>
  );
}
