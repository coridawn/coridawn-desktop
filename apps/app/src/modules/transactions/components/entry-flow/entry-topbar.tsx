"use client";

import Link from "next/link";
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
  ChevronDownIcon,
  ChevronRightIcon,
  CopyIcon,
  DownloadIcon,
  HelpCircleIcon,
  LayoutGridIcon,
  Loader2Icon,
  MailIcon,
  PrinterIcon,
  SendIcon,
  SlidersIcon,
  WhatsappIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Kbd } from "@indisoftpro/ui/components/ui/kbd";
import type { SaveStatus } from "./types";

export interface EntryTopbarProps {
  flow: EntryFlow;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  savedVoucherId: string | null;
  allExpanded: boolean;
  onToggleExpandAll: () => void;
  onOpenTemplatePicker: () => void;
  onOpenShortcuts: () => void;
  onOpenMobileSettings: () => void;
  onCancel: () => void;
  onSaveDraft: () => void;
  onPost: () => void;
  onSendChannel: (channel: "email" | "whatsapp" | "payment_link" | "pdf" | "print") => void;
  isPosting: boolean;
  isSavingDraft: boolean;
  postDisabled: boolean;
  postBlockReason: string | null;
}

export function EntryTopbar({
  flow,
  saveStatus,
  lastSavedAt,
  savedVoucherId,
  allExpanded,
  onToggleExpandAll,
  onOpenTemplatePicker,
  onOpenShortcuts,
  onOpenMobileSettings,
  onCancel,
  onSaveDraft,
  onPost,
  onSendChannel,
  isPosting,
  isSavingDraft,
  postDisabled,
  postBlockReason,
}: EntryTopbarProps) {
  const router = useRouter();
  const statusBadge = () => {
    if (saveStatus === "saving" || isSavingDraft) {
      return (
        <Badge variant="info-light">
          <Loader2Icon className="size-3 animate-spin" aria-hidden="true" />
          Saving draft…
        </Badge>
      );
    }
    if (saveStatus === "saved" && lastSavedAt) {
      return <Badge variant="success-light">Saved {lastSavedAt}</Badge>;
    }
    if (saveStatus === "dirty") {
      return <Badge variant="warning-light">Unsaved changes</Badge>;
    }
    if (saveStatus === "error") {
      return <Badge variant="destructive-light">Autosave failed</Badge>;
    }
    return (
      <Badge variant="info-light">
        {savedVoucherId ? "Active draft" : "New draft"}
      </Badge>
    );
  };

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-sm print:hidden">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        {/* Left: Breadcrumb, Title & Status Badge */}
        <div className="flex min-w-0 items-center gap-2.5">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs text-muted-foreground"
          >
            <Link
              href="/vouchers"
              className="hover:text-foreground transition-colors"
            >
              Vouchers
            </Link>
            <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <span
              aria-current="page"
              className="font-medium text-foreground truncate"
            >
              {flow.label}
            </span>
          </nav>

          <div className="hidden sm:flex items-center gap-2">
            <h1 className="text-base font-semibold tracking-tight text-foreground">
              {flow.label}
            </h1>
            <div role="status" aria-live="polite">
              {statusBadge()}
            </div>
          </div>
        </div>

        {/* Center: Flow Switcher Dropdown + Expand/Collapse + Templates */}
        <div className="flex flex-wrap items-center gap-1.5">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button type="button" variant="outline" size="sm">
                  <span>Flow: {flow.noun}</span>
                  <ChevronDownIcon className="size-3.5" aria-hidden="true" />
                </Button>
              }
            />
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>Switch entry type</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {ENTRY_FLOWS.map((choice) => (
                <DropdownMenuItem
                  key={choice.id}
                  disabled={choice.id === flow.id}
                  onSelect={() => {
                    router.push(`/vouchers/new?flow=${choice.id}`);
                  }}
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium">{choice.label}</span>
                    <span className="text-xs text-muted-foreground">
                      {choice.hint}
                    </span>
                  </div>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onToggleExpandAll}
            title="Expand or collapse all invoice sections (Ctrl+E)"
          >
            <span>{allExpanded ? "Collapse all" : "Expand all"}</span>
            <Kbd className="hidden md:inline-flex">Ctrl+E</Kbd>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenTemplatePicker}
            title="Apply or save an entry preset (Ctrl+T)"
          >
            <LayoutGridIcon className="size-3.5" aria-hidden="true" />
            <span>Templates</span>
            <Kbd className="hidden md:inline-flex">Ctrl+T</Kbd>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts (?)"
            title="Keyboard shortcuts (?)"
          >
            <HelpCircleIcon className="size-4" aria-hidden="true" />
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="xl:hidden"
            onClick={onOpenMobileSettings}
            aria-label="Open entry settings"
          >
            <SlidersIcon className="size-3.5" aria-hidden="true" />
            <span>Settings</span>
          </Button>
        </div>

        {/* Right: Primary Document Actions */}
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onCancel}
            disabled={isPosting}
          >
            Cancel
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onSaveDraft}
            disabled={isSavingDraft || isPosting}
            title="Save draft (Ctrl+S)"
          >
            <span>Save draft</span>
            <Kbd className="hidden lg:inline-flex">Ctrl+S</Kbd>
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isPosting}
                >
                  <SendIcon className="size-3.5" aria-hidden="true" />
                  <span>Save &amp; Send</span>
                  <ChevronDownIcon className="size-3.5" aria-hidden="true" />
                </Button>
              }
            />
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Share &amp; export</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onSendChannel("email")}>
                <MailIcon className="size-4" aria-hidden="true" />
                <span>Send via Email</span>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onSendChannel("whatsapp")}>
                <WhatsappIcon className="size-4" aria-hidden="true" />
                <span>Share on WhatsApp</span>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onSendChannel("payment_link")}>
                <CopyIcon className="size-4" aria-hidden="true" />
                <span>Copy payment link</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onSendChannel("pdf")}>
                <DownloadIcon className="size-4" aria-hidden="true" />
                <span>Download PDF</span>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onSendChannel("print")}>
                <PrinterIcon className="size-4" aria-hidden="true" />
                <span>Print A4 invoice</span>
                <DropdownMenuShortcut>Ctrl+P</DropdownMenuShortcut>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={onPost}
            disabled={postDisabled || isPosting}
            title={postBlockReason ?? `Post ${flow.noun.toLowerCase()} (Ctrl+Enter)`}
          >
            {isPosting ? (
              <>
                <Loader2Icon className="size-3.5 animate-spin" aria-hidden="true" />
                <span>Posting…</span>
              </>
            ) : (
              <>
                <span>Post entry</span>
                <Kbd className="hidden lg:inline-flex">Ctrl+↵</Kbd>
              </>
            )}
          </Button>
        </div>
      </div>
    </header>
  );
}
