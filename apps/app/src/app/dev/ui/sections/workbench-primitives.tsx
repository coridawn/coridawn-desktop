"use client";

import * as React from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@indisoftpro/ui/components/ui/frame";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@indisoftpro/ui/components/ui/menu";
import {
  Popover,
  PopoverDescription,
  PopoverPopup,
  PopoverTitle,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import {
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@indisoftpro/ui/components/ui/tabs";
import {
  Tooltip,
  TooltipPopup,
  TooltipProvider,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import {
  ProgressRing,
  QuietAchievementToast,
  StreakFlame,
  WorkBadgeMedal,
  XpBar,
} from "@indisoftpro/ui/components/ui/work-progress";
import {
  ChevronDownIcon,
  DownloadIcon,
  PlusIcon,
  TrashIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { ChartPaletteStudio } from "../chart-palette-studio";
import { EmailPreviewStudio } from "../email-preview-studio";

const BADGE_VARIANTS = [
  "default",
  "neutral",
  "outline",
  "info-light",
  "success-light",
  "warning-light",
  "caution-light",
  "destructive-light",
  "ai-light",
] as const;

export function WorkbenchBadgesSection() {
  return (
    <Frame>
      <FrameHeader>
        <FrameTitle>Badges & Semantic Status Matrix</FrameTitle>
        <FrameDescription>
          @indisoftpro/ui/components/reui/badge variants at default and sm
          sizes.
        </FrameDescription>
      </FrameHeader>
      <FramePanel className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {BADGE_VARIANTS.map((variant) => (
            <Badge key={variant} variant={variant}>
              {variant}
            </Badge>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {BADGE_VARIANTS.slice(0, 8).map((variant) => (
            <Badge key={`${variant}-sm`} size="sm" variant={variant}>
              {variant} · sm
            </Badge>
          ))}
        </div>
      </FramePanel>
    </Frame>
  );
}

export function WorkbenchActionsSection() {
  return (
    <Frame>
      <FrameHeader>
        <FrameTitle>Buttons, Menus, Popovers, Tooltips & Tabs</FrameTitle>
        <FrameDescription>
          Polaris pill button hierarchy plus Base UI interactive overlays.
        </FrameDescription>
      </FrameHeader>
      <FramePanel className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary">
            <PlusIcon className="size-4" />
            <span>Primary Action</span>
          </Button>
          <Button variant="secondary">
            <DownloadIcon className="size-4" />
            <span>Secondary</span>
          </Button>
          <Button variant="tertiary">Tertiary</Button>
          <Button variant="primary" tone="critical">
            <TrashIcon className="size-4" />
            <span>Critical Primary</span>
          </Button>
          <Button variant="secondary" tone="critical">
            Critical Secondary
          </Button>
          <Button variant="primary" size="sm">
            Small
          </Button>
          <Button variant="secondary" size="icon" aria-label="Add item">
            <PlusIcon className="size-4" />
          </Button>
          <Button variant="primary" disabled>
            Disabled
          </Button>
          <Button variant="secondary" loading>
            Saving…
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Menu>
            <MenuTrigger render={<Button variant="secondary" />}>
              <span>Bulk Actions Menu</span>
              <ChevronDownIcon className="size-4" />
            </MenuTrigger>
            <MenuPopup>
              <MenuItem>Export selected (.xlsx)</MenuItem>
              <MenuItem>Assign stock group</MenuItem>
              <MenuSeparator />
              <MenuItem variant="destructive">Archive selected</MenuItem>
            </MenuPopup>
          </Menu>

          <Popover>
            <PopoverTrigger render={<Button variant="secondary" />}>
              Open Info Popover
            </PopoverTrigger>
            <PopoverPopup className="w-72">
              <PopoverTitle>GST HSN Rule</PopoverTitle>
              <PopoverDescription>
                Businesses with aggregate turnover above ₹5 Cr must report
                6-digit HSN codes on B2B & B2C invoices.
              </PopoverDescription>
            </PopoverPopup>
          </Popover>

          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger render={<Button variant="tertiary" />}>
                Hover for Tooltip
              </TooltipTrigger>
              <TooltipPopup>Keyboard shortcut: Ctrl + S</TooltipPopup>
            </Tooltip>
          </TooltipProvider>
        </div>

        <Tabs defaultValue="summary">
          <TabsList>
            <TabsTab value="summary">Ledger Summary</TabsTab>
            <TabsTab value="batches">Godown Batches</TabsTab>
            <TabsTab value="history">Audit Log</TabsTab>
          </TabsList>
          <TabsPanel
            value="summary"
            className="pt-3 text-sm text-muted-foreground"
          >
            Closing valuation uses weighted FIFO across 3 active godowns.
          </TabsPanel>
          <TabsPanel
            value="batches"
            className="pt-3 text-sm text-muted-foreground"
          >
            2 batches active; FEFO dispatch enabled for perishable SKUs.
          </TabsPanel>
          <TabsPanel
            value="history"
            className="pt-3 text-sm text-muted-foreground"
          >
            Last edited by Meera Shah · 14 mins ago.
          </TabsPanel>
        </Tabs>
      </FramePanel>
    </Frame>
  );
}

export function WorkbenchProgressMiscSection() {
  const [toastOpen, setToastOpen] = React.useState(false);

  return (
    <div className="flex flex-col gap-6">
      <Frame>
        <FrameHeader>
          <FrameTitle>Loading Skeletons, Spinners & Work Progress</FrameTitle>
          <FrameDescription>
            Skeleton placeholders, Spinner, and M7 Business Score / Work Hub
            widgets.
          </FrameDescription>
        </FrameHeader>
        <FramePanel className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-foreground">
                Skeleton & Spinner State
              </span>
              <Spinner />
            </div>
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-16 w-full" />
          </div>

          <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
            <div className="flex flex-wrap items-center gap-4">
              <ProgressRing score={820} max={1000} label="Score" />
              <div className="flex flex-1 flex-col gap-2">
                <XpBar
                  level={4}
                  xpIntoLevel={420}
                  xpForNextLevel={1000}
                  totalXp={1420}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <StreakFlame days={14} />
                  <WorkBadgeMedal
                    badgeKey="score_strong"
                    title="Clean Books"
                    unlocked
                  />
                  <WorkBadgeMedal
                    badgeKey="streak_30d"
                    title="30d Streak"
                    unlocked={false}
                  />
                </div>
              </div>
            </div>
            <div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setToastOpen((prev) => !prev)}
              >
                {toastOpen ? "Hide" : "Preview"} QuietAchievementToast
              </Button>
              <QuietAchievementToast
                visible={toastOpen}
                label="Verified 12 vendor bills with zero HSN warnings"
              />
            </div>
          </div>
        </FramePanel>
      </Frame>

      <ChartPaletteStudio />
      <EmailPreviewStudio />
    </div>
  );
}
