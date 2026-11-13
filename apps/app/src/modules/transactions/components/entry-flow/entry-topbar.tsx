"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ENTRY_FLOWS, type EntryFlow } from "@indisoftpro/services/transactions/flows";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@indisoftpro/ui/components/ui/dropdown-menu";
import {
  Popover,
  PopoverTrigger,
  PopoverPopup,
} from "@indisoftpro/ui/components/ui/popover";
import {
  AlertTriangleIcon,
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  HelpCircleIcon,
  LayoutGridIcon,
  Loader2Icon,
  MoreHorizontalIcon,
  PrinterIcon,
  SendIcon,
  SlidersIcon,
  SparklesIcon,
  TrashIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Kbd } from "@indisoftpro/ui/components/ui/kbd";
import { Tooltip, TooltipTrigger, TooltipContent } from "@indisoftpro/ui/components/ui/tooltip";
import type { SaveStatus } from "./types";

export interface ReviewIssue {
  id: string;
  label: string;
  fieldId?: string;
  onFix?: () => void;
}

export interface EntryTopbarProps {
  flow: EntryFlow;
  isDirty?: boolean;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  savedVoucherId: string | null;
  reviewIssues?: ReviewIssue[];
  allExpanded: boolean;
  onToggleExpandAll: () => void;
  onOpenTemplatePicker: () => void;
  onOpenShortcuts: () => void;
  onOpenMobileSettings: () => void;
  onReplayTour?: () => void;
  showAdvanced?: boolean;
  onToggleAdvanced?: () => void;
  onCancel?: () => void;
  onSaveDraft: () => void;
  onPost: (mode?: "default" | "send" | "print" | "new") => void;
  onSendChannel?: (channel: "email" | "whatsapp" | "payment_link" | "pdf" | "print") => void;
  onDeleteDraft?: () => void;
  onDuplicate?: () => void;
  onPrintPreview?: () => void;
  isPosting: boolean;
  isSavingDraft: boolean;
  postDisabled: boolean;
  postBlockReason: string | null;
}

export function EntryTopbar({
  flow,
  isDirty = false,
  saveStatus,
  lastSavedAt: _lastSavedAt,
  savedVoucherId,
  reviewIssues = [],
  allExpanded,
  onToggleExpandAll,
  onOpenTemplatePicker,
  onOpenShortcuts,
  onOpenMobileSettings,
  onReplayTour,
  showAdvanced = false,
  onToggleAdvanced,
  onCancel: _onCancel,
  onSaveDraft,
  onPost,
  onSendChannel: _onSendChannel,
  onDeleteDraft,
  onDuplicate,
  onPrintPreview,
  isPosting,
  isSavingDraft,
  postDisabled,
  postBlockReason,
}: EntryTopbarProps) {
  const router = useRouter();

  // Document action bar title: "New sale", "New purchase", etc.
  const flowActionTitle = React.useMemo(() => {
    switch (flow.id) {
      case "sale":
        return "New sale";
      case "purchase":
        return "New purchase";
      case "sale-return":
        return "New credit note";
      case "purchase-return":
        return "New debit note";
      case "money-in":
        return "New receipt";
      case "money-out":
        return "New payment";
      case "transfer":
        return "New bank transfer";
      case "adjustment":
        return "New journal";
      default:
        return `New ${flow.label.toLowerCase()}`;
    }
  }, [flow.id, flow.label]);

  const unresolvedIssues = reviewIssues;
  const issueCount = unresolvedIssues.length;

  return (
    <header className="sticky top-0 z-30 flex h-14 w-full items-center justify-between border-b border-border/80 bg-background/95 px-6 backdrop-blur-xs transition-colors">
      {/* Left: Document title + status badge + subtle unsaved changes dot */}
      <div className="flex items-center gap-3">
        <h1 className="text-base font-semibold tracking-tight text-foreground">
          {flowActionTitle}
        </h1>

        <Badge
          variant={savedVoucherId ? "secondary" : "outline"}
          className="text-[11px] font-medium uppercase tracking-wider"
        >
          {savedVoucherId ? "Saved" : "Draft"}
        </Badge>

        {isDirty && (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="size-1.5 rounded-full bg-amber-500 animate-pulse" />
            <span>Unsaved</span>
          </span>
        )}

        {saveStatus === "saving" && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Loader2Icon className="size-3 animate-spin" />
            <span>Autosaving…</span>
          </span>
        )}
      </div>

      {/* Right: Review popover, Templates, ⋯ menu, Save draft, and Split Post */}
      <div className="flex items-center gap-2">
        {/* Pre-post Review (n) popover — visible only when there are items to review */}
        {issueCount > 0 && (
          <Popover>
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 border-amber-500/40 bg-amber-500/10 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-500/20"
                >
                  <AlertTriangleIcon className="size-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Review ({issueCount})</span>
                  <ChevronDownIcon className="size-3 text-amber-700 dark:text-amber-300" />
                </Button>
              }
            />
            <PopoverPopup align="end" className="w-72 p-3 text-xs shadow-md">
              <div className="mb-2 font-semibold text-foreground">
                Before posting ({issueCount} open)
              </div>
              <ul className="space-y-2">
                {unresolvedIssues.map((issue) => (
                  <li
                    key={issue.id}
                    className="flex items-start justify-between gap-2 border-b border-border/40 pb-1.5 last:border-b-0 last:pb-0"
                  >
                    <span className="text-muted-foreground">{issue.label}</span>
                    {issue.onFix && (
                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        onClick={issue.onFix}
                        className="h-auto p-0 shrink-0 font-medium text-primary hover:underline"
                      >
                        Fix
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </PopoverPopup>
          </Popover>
        )}

        {/* Templates button */}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onOpenTemplatePicker}
                className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <LayoutGridIcon className="size-3.5" />
                <span>Templates</span>
              </Button>
            }
          />
          <TooltipContent side="bottom">Change invoice design and presets</TooltipContent>
        </Tooltip>

        {/* Mobile Settings button (visible < 1280px) */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onOpenMobileSettings}
          className="h-8 gap-1.5 text-xs xl:hidden"
        >
          <SlidersIcon className="size-3.5" />
          <span>Settings</span>
        </Button>

        {/* More actions (⋯) menu */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="size-8"
                aria-label="More options"
              >
                <MoreHorizontalIcon className="size-4" />
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-56 text-xs">
            <DropdownMenuItem onClick={onToggleExpandAll}>
              <SlidersIcon className="mr-2 size-3.5" />
              <span>{allExpanded ? "Collapse all rail cards" : "Expand all rail cards"}</span>
            </DropdownMenuItem>

            <DropdownMenuItem onClick={onOpenShortcuts}>
              <HelpCircleIcon className="mr-2 size-3.5" />
              <span>Keyboard shortcuts</span>
              <DropdownMenuShortcut>
                <Kbd>?</Kbd>
              </DropdownMenuShortcut>
            </DropdownMenuItem>

            {onReplayTour && (
              <DropdownMenuItem onClick={onReplayTour}>
                <SparklesIcon className="mr-2 size-3.5 text-primary" />
                <span>Replay guided tour</span>
              </DropdownMenuItem>
            )}

            {onToggleAdvanced && (
              <DropdownMenuItem onClick={onToggleAdvanced}>
                <SlidersIcon className="mr-2 size-3.5" />
                <span>
                  {showAdvanced
                    ? "Hide advanced accounting fields"
                    : "Show advanced accounting fields"}
                </span>
              </DropdownMenuItem>
            )}

            <DropdownMenuSeparator />

            {onPrintPreview && (
              <DropdownMenuItem onClick={onPrintPreview}>
                <PrinterIcon className="mr-2 size-3.5" />
                <span>Print preview</span>
                <DropdownMenuShortcut>
                  <Kbd>Ctrl</Kbd>
                  <Kbd>P</Kbd>
                </DropdownMenuShortcut>
              </DropdownMenuItem>
            )}

            {onDuplicate && (
              <DropdownMenuItem onClick={onDuplicate}>
                <CopyIcon className="mr-2 size-3.5" />
                <span>Duplicate entry</span>
              </DropdownMenuItem>
            )}

            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-[11px] font-normal text-muted-foreground">
              Switch entry flow
            </DropdownMenuLabel>
            {ENTRY_FLOWS.filter((f) => f.id !== flow.id).map((f) => (
              <DropdownMenuItem
                key={f.id}
                onClick={() => router.push(`/vouchers/new?type=${f.id}`)}
              >
                <span>{f.label}</span>
              </DropdownMenuItem>
            ))}

            {onDeleteDraft && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={onDeleteDraft}
                  className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                >
                  <TrashIcon className="mr-2 size-3.5" />
                  <span>Delete draft</span>
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Save draft secondary button */}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onSaveDraft}
                disabled={isSavingDraft || isPosting}
                className="h-8 text-xs font-medium"
              >
                {isSavingDraft ? (
                  <>
                    <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
                    Saving…
                  </>
                ) : (
                  "Save draft"
                )}
              </Button>
            }
          />
          <TooltipContent side="bottom">
            Save progress without posting to books (Ctrl+S)
          </TooltipContent>
        </Tooltip>

        {/* Split Post primary button */}
        <div className="inline-flex rounded-lg shadow-xs">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={() => onPost("default")}
                  disabled={postDisabled || isPosting}
                  className="h-8 rounded-r-none px-3.5 text-xs font-semibold"
                >
                  {isPosting ? (
                    <>
                      <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
                      Posting…
                    </>
                  ) : (
                    "Post"
                  )}
                </Button>
              }
            />
            <TooltipContent side="bottom">
              {postDisabled && postBlockReason
                ? postBlockReason
                : "Records this voucher in your books and makes it final (Ctrl+Enter)"}
            </TooltipContent>
          </Tooltip>

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="default"
                  size="icon-sm"
                  disabled={postDisabled || isPosting}
                  className="h-8 rounded-l-none border-l border-primary-foreground/20 px-1.5"
                  aria-label="More posting actions"
                >
                  <ChevronDownIcon className="size-3.5" />
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="w-48 text-xs">
              <DropdownMenuItem
                disabled={postDisabled || isPosting}
                onClick={() => onPost("send")}
              >
                <SendIcon className="mr-2 size-3.5" />
                <span>Post & send</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={postDisabled || isPosting}
                onClick={() => onPost("print")}
              >
                <PrinterIcon className="mr-2 size-3.5" />
                <span>Post & print</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={postDisabled || isPosting}
                onClick={() => onPost("new")}
              >
                <DownloadIcon className="mr-2 size-3.5" />
                <span>Post & create another</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
