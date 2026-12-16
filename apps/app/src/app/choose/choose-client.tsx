"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { broadcastLogout } from "@coridawn/auth/client";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@coridawn/ui/components/ui/avatar";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@coridawn/ui/components/ui/empty";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import { Input } from "@coridawn/ui/components/ui/input";
import { Kbd } from "@coridawn/ui/components/ui/kbd";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@coridawn/ui/components/ui/menu";
import {
  ToastProvider,
  toastManager,
} from "@coridawn/ui/components/ui/toast";
import {
  Tooltip,
  TooltipPopup,
  TooltipProvider,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  ArrowRightIcon,
  BuildingIcon,
  CopyIcon,
  ExternalLinkIcon,
  LockIcon,
  LogOutIcon,
  MoreHorizontalIcon,
  PinIcon,
  PlusCircleIcon,
  SearchIcon,
  SettingsIcon,
  SparklesIcon,
  UnpinIcon,
  WalletIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { unregisterCaptureServiceWorkersAndCaches } from "@/components/pwa-register";
import {
  PendingInvitationsBanner,
  type PendingWorkspaceInvitation,
} from "@/components/workspace-hub/pending-invitations-banner";
import {
  PINNED_WORKSPACES_STORAGE_KEY,
  filterWorkspacesForHub,
  formatStateCodeChip,
  getCompanyMonogramText,
  getCompanyMonogramTone,
  maskGstin,
  sortWorkspacesForHub,
  stepSelectedIndex,
  type PlanBadgeVariant,
} from "@/lib/workspace-routing";

export interface ChooserCompanyRow {
  id: string;
  handle: string;
  name: string;
  legalName: string;
  gstin: string | null;
  stateCode: string | null;
  logoUrl: string | null;
  logoSeed: string | null;
  isDemo: boolean;
  role: string;
  activeFyName: string | null;
  planLabel: string;
  planVariant?: PlanBadgeVariant;
  showUpgrade?: boolean;
  isFreePlan?: boolean;
  isLastActive: boolean;
}

function readPinnedIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PINNED_WORKSPACES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

function writePinnedIds(ids: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      PINNED_WORKSPACES_STORAGE_KEY,
      JSON.stringify(ids),
    );
  } catch {
    // ignore storage failures
  }
}

function getUserInitials(name: string | null, email: string): string {
  const source = (name || email.split("@")[0] || "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]!.charAt(0)}${parts[1]!.charAt(0)}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function ChooseCompanyHubInner({
  companies,
  pendingInvitations = [],
  lastOpenedHandle = null,
  userEmail,
  userName,
  accountsUrl,
}: {
  companies: ChooserCompanyRow[];
  pendingInvitations?: PendingWorkspaceInvitation[];
  lastOpenedHandle?: string | null;
  userEmail: string;
  userName: string | null;
  accountsUrl: string;
}) {
  const router = useRouter();
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = React.useState("");
  const [openingId, setOpeningId] = React.useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = React.useState(0);
  const [pinnedIds, setPinnedIds] = React.useState<string[]>([]);
  const [isMac, setIsMac] = React.useState(false);

  React.useEffect(() => {
    setPinnedIds(readPinnedIds());
    if (typeof navigator !== "undefined") {
      setIsMac(/Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent));
    }
  }, []);

  const orderedCompanies = React.useMemo(
    () => sortWorkspacesForHub(companies, pinnedIds, lastOpenedHandle),
    [companies, pinnedIds, lastOpenedHandle],
  );

  const filtered = React.useMemo(
    () => filterWorkspacesForHub(orderedCompanies, query),
    [orderedCompanies, query],
  );

  React.useEffect(() => {
    setSelectedIndex((prev) => {
      if (filtered.length === 0) return 0;
      return prev >= filtered.length ? 0 : prev;
    });
  }, [filtered.length]);

  const openCompany = React.useCallback(
    async (company: ChooserCompanyRow, options?: { newTab?: boolean }) => {
      if (options?.newTab) {
        window.open(`/c/${company.handle}`, "_blank", "noopener,noreferrer");
        return;
      }
      setOpeningId(company.id);
      try {
        await fetch("/api/switch-company", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ companyId: company.id }),
        }).catch(() => null);
        router.push(`/c/${company.handle}`);
        router.refresh();
      } catch {
        setOpeningId(null);
      }
    },
    [router],
  );

  const togglePin = React.useCallback((company: ChooserCompanyRow) => {
    setPinnedIds((prev) => {
      const exists = prev.includes(company.id);
      const next = exists
        ? prev.filter((id) => id !== company.id)
        : [company.id, ...prev];
      writePinnedIds(next);
      toastManager.add({
        type: "success",
        title: exists ? "Unpinned workspace" : "Pinned to top",
        description: company.name,
      });
      return next;
    });
  }, []);

  const copyText = React.useCallback(
    async (text: string, title: string, description: string) => {
      try {
        await navigator.clipboard.writeText(text);
        toastManager.add({ type: "success", title, description });
      } catch {
        toastManager.add({
          type: "error",
          title: "Copy failed",
          description: "Clipboard access was blocked by the browser.",
        });
      }
    },
    [],
  );

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        Boolean(target?.isContentEditable);
      const menuOpen = Boolean(
        document.querySelector('[data-slot="menu-popup"][data-open]'),
      );

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === "/" && !isInputFocused && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (e.key === "Escape") {
        if (query) {
          e.preventDefault();
          setQuery("");
          setSelectedIndex(0);
          return;
        }
        if (isInputFocused) {
          target?.blur();
        }
        return;
      }

      if (menuOpen || filtered.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) => stepSelectedIndex(prev, 1, filtered.length));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) =>
          stepSelectedIndex(prev, -1, filtered.length),
        );
      } else if (
        e.key === "Enter" &&
        target?.tagName !== "BUTTON" &&
        target?.tagName !== "A"
      ) {
        const chosen = filtered[selectedIndex];
        if (chosen && openingId === null) {
          e.preventDefault();
          void openCompany(chosen, { newTab: e.metaKey || e.ctrlKey });
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filtered, openCompany, openingId, query, selectedIndex]);

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
    } catch {
      // best effort
    }
    await unregisterCaptureServiceWorkersAndCaches();
    broadcastLogout();
    window.location.replace(`${accountsUrl}/sign-in`);
  };

  const userDisplayName = userName || userEmail.split("@")[0] || "Account";
  const userInitials = getUserInitials(userName, userEmail);
  const pinnedSet = React.useMemo(() => new Set(pinnedIds), [pinnedIds]);

  return (
    <div className="flex min-h-dvh flex-col bg-page-bg text-foreground">
      {/* Top Header Bar */}
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-brand text-brand-foreground">
              <WalletIcon className="size-4" aria-hidden="true" />
            </div>
            <span className="text-base font-semibold tracking-tight text-foreground">
              Coridawn
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Signed-in User Avatar Chip */}
            <div className="flex min-w-0 items-center gap-2 rounded-full bg-surface-secondary px-2.5 py-1">
              <Avatar className="size-6 shrink-0 rounded-full">
                <AvatarFallback className="bg-user-avatar text-xs font-semibold text-user-avatar-foreground">
                  {userInitials}
                </AvatarFallback>
              </Avatar>
              <div className="flex min-w-0 flex-col">
                <span className="max-w-36 truncate text-xs font-medium leading-tight text-foreground">
                  {userDisplayName}
                </span>
                <span className="hidden max-w-44 truncate text-xs leading-tight text-muted-foreground sm:block">
                  {userEmail}
                </span>
              </div>
            </div>

            <Button
              type="button"
              variant="tertiary"
              size="sm"
              className="gap-1.5"
              render={<a href={`${accountsUrl}/account`} />}
            >
              <LockIcon className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Account &amp; security</span>
            </Button>

            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={handleLogout}
              className="gap-1.5 text-muted-foreground"
            >
              <LogOutIcon className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Log out</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
        {/* Conditional Pending Invitations Banner */}
        <PendingInvitationsBanner
          invitations={pendingInvitations}
          onAccepted={(redirectUrl) => {
            router.push(redirectUrl);
            router.refresh();
          }}
        />

        {/* Launcher Header & Toolbar */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Choose a company
            </h1>
            <p className="text-sm text-muted-foreground">
              Open a workspace at its isolated{" "}
              <code className="font-mono text-xs text-foreground/80">
                /c/handle
              </code>{" "}
              URL, or switch between GST entities across tabs.
            </p>
          </div>

          <Button
            type="button"
            variant="primary"
            size="sm"
            primaryCta
            className="shrink-0 gap-1.5 self-start sm:self-auto"
            render={<a href={`${accountsUrl}/onboarding?mode=new-company`} />}
          >
            <PlusCircleIcon className="size-4" aria-hidden="true" />
            <span>Create new company</span>
          </Button>
        </div>

        {/* Search & Filter Toolbar */}
        {(companies.length >= 4 || companies.length > 1 || query.length > 0) && (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <SearchIcon
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                ref={searchInputRef}
                type="search"
                aria-label="Filter companies"
                placeholder="Filter by company name, GSTIN, state, or handle…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIndex(0);
                }}
                className="pl-9 pr-20"
              />
              <div className="absolute top-1/2 right-2.5 flex -translate-y-1/2 items-center gap-1">
                {query ? (
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    aria-label="Clear search"
                    onClick={() => {
                      setQuery("");
                      setSelectedIndex(0);
                    }}
                    className="px-1.5 text-muted-foreground"
                  >
                    <XIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                ) : (
                  <span className="hidden items-center gap-0.5 sm:inline-flex">
                    <Kbd suppressHydrationWarning>{isMac ? "⌘" : "Ctrl"}</Kbd>
                    <Kbd>K</Kbd>
                  </span>
                )}
              </div>
            </div>
            <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
              <span>
                <Kbd>↑</Kbd> <Kbd>↓</Kbd> select
              </span>
              <span>
                <Kbd>Enter</Kbd> open
              </span>
            </div>
          </div>
        )}

        {/* Workspace Launcher Frame */}
        <Frame>
          <FrameHeader className="flex-row items-center justify-between gap-3">
            <div>
              <FrameTitle>Your workspaces</FrameTitle>
              <FrameDescription>
                {filtered.length}{" "}
                {filtered.length === 1 ? "company" : "companies"} available
              </FrameDescription>
            </div>
            {pinnedIds.length > 0 && (
              <Badge variant="outline">
                <PinIcon className="size-3" aria-hidden="true" />
                <span>{pinnedIds.length} pinned</span>
              </Badge>
            )}
          </FrameHeader>
          <FramePanel padding="none" className="divide-y divide-border">
            {filtered.length === 0 ? (
              <Empty className="py-10">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <BuildingIcon aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>No matching workspaces</EmptyTitle>
                  <EmptyDescription>
                    No companies match &ldquo;{query}&rdquo;. Clear the filter or
                    create a new GST entity.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent className="flex-row gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setQuery("");
                      setSelectedIndex(0);
                    }}
                  >
                    Clear search
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    render={
                      <a href={`${accountsUrl}/onboarding?mode=new-company`} />
                    }
                  >
                    <PlusCircleIcon className="size-4" aria-hidden="true" />
                    <span>Create new company</span>
                  </Button>
                </EmptyContent>
              </Empty>
            ) : (
              filtered.map((company, idx) => {
                const highlighted = idx === selectedIndex;
                const isPinned = pinnedSet.has(company.id);
                const isLastOpened =
                  (lastOpenedHandle &&
                    company.handle.toLowerCase() ===
                      lastOpenedHandle.toLowerCase()) ||
                  company.isLastActive;
                const monogramTone = getCompanyMonogramTone(
                  company.logoSeed || company.name || company.id,
                );
                const monogramText = getCompanyMonogramText(company.name);
                const stateChip = formatStateCodeChip(
                  company.stateCode,
                  company.gstin,
                );
                const maskedGstin = maskGstin(company.gstin);

                return (
                  <div
                    key={company.id}
                    data-testid={`workspace-row-${company.handle}`}
                    data-highlighted={highlighted ? "true" : undefined}
                    style={
                      idx < 6
                        ? ({ "--stagger-index": idx } as React.CSSProperties)
                        : undefined
                    }
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => {
                      if (openingId === null) void openCompany(company);
                    }}
                    className={cn(
                      "group flex w-full cursor-pointer flex-col gap-3 px-4 py-3.5 transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:flex-row sm:items-center sm:justify-between",
                      idx < 6 && "cd-stagger",
                      highlighted
                        ? "bg-surface-hover ring-2 ring-inset ring-brand/40"
                        : "hover:bg-surface-hover",
                      isLastOpened && !highlighted && "bg-surface-subdued/60",
                      openingId !== null && "pointer-events-none opacity-75",
                    )}
                  >
                    {/* Left: 40px Geometric Monogram + Name + Pills + Tabular Metadata */}
                    <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                      <Avatar className="size-10 shrink-0 rounded-lg">
                        {company.logoUrl && (
                          <AvatarImage
                            src={company.logoUrl}
                            alt={company.name}
                          />
                        )}
                        <AvatarFallback
                          className={cn(
                            "rounded-lg text-sm font-semibold tracking-tight",
                            monogramTone.bg,
                            monogramTone.text,
                          )}
                        >
                          {monogramText}
                        </AvatarFallback>
                      </Avatar>

                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        {/* Row 1: Display Name + Role + Plan + Last Opened / Pin */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  type="button"
                                  variant="tertiary"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (openingId === null) {
                                      void openCompany(company);
                                    }
                                  }}
                                  className="h-auto max-w-full rounded-sm px-0 py-0 text-left text-sm font-semibold text-foreground hover:bg-transparent focus-visible:ring-2 focus-visible:ring-brand"
                                />
                              }
                            >
                              <span className="truncate">{company.name}</span>
                            </TooltipTrigger>
                            <TooltipPopup side="top">
                              <span>{company.name}</span>
                              {company.legalName !== company.name && (
                                <span className="block text-xs opacity-80">
                                  {company.legalName}
                                </span>
                              )}
                            </TooltipPopup>
                          </Tooltip>

                          <Badge variant="secondary" className="capitalize">
                            {company.role}
                          </Badge>

                          <Badge variant={company.planVariant ?? "outline"}>
                            {company.planLabel}
                          </Badge>

                          {company.showUpgrade && (
                            <Link
                              href={`/c/${company.handle}/billing/plans`}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-xs font-medium text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                            >
                              <SparklesIcon
                                className="size-3"
                                aria-hidden="true"
                              />
                              <span>Upgrade</span>
                            </Link>
                          )}

                          {isLastOpened && (
                            <Badge variant="info-light">Last opened</Badge>
                          )}

                          {isPinned && (
                            <span
                              title="Pinned to top"
                              className="inline-flex items-center text-brand"
                            >
                              <PinIcon
                                className="size-3.5"
                                aria-label="Pinned"
                              />
                            </span>
                          )}
                        </div>

                        {/* Row 2: Tabular Mono Metadata Chips */}
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          {stateChip && (
                            <span className="inline-flex items-center rounded-md bg-surface-secondary px-1.5 py-0.5 font-mono text-xs font-medium text-foreground tabular-nums">
                              {stateChip}
                            </span>
                          )}

                          {company.activeFyName && (
                            <span className="inline-flex items-center rounded-md bg-surface-secondary px-1.5 py-0.5 font-mono text-xs text-foreground tabular-nums">
                              {company.activeFyName}
                            </span>
                          )}

                          {maskedGstin && company.gstin && (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    aria-label={`Copy GSTIN ${company.gstin}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void copyText(
                                        company.gstin!,
                                        "GSTIN copied",
                                        company.gstin!,
                                      );
                                    }}
                                    className="h-auto gap-1 rounded-md bg-surface-secondary px-1.5 py-0.5 font-mono text-xs font-normal text-foreground tabular-nums hover:bg-surface-selected focus-visible:ring-2 focus-visible:ring-brand"
                                  />
                                }
                              >
                                <span>{maskedGstin}</span>
                                <CopyIcon
                                  className="size-3 text-muted-foreground"
                                  aria-hidden="true"
                                />
                              </TooltipTrigger>
                              <TooltipPopup side="top">
                                Copy GSTIN: {company.gstin}
                              </TooltipPopup>
                            </Tooltip>
                          )}

                          <code className="truncate font-mono text-xs text-muted-foreground">
                            /c/{company.handle}
                          </code>
                        </div>
                      </div>
                    </div>

                    {/* Right: Open CTA + Overflow Menu */}
                    <div
                      className="flex shrink-0 items-center justify-end gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button
                        type="button"
                        variant={highlighted ? "primary" : "secondary"}
                        size="sm"
                        loading={openingId === company.id}
                        onClick={() => {
                          if (openingId === null) void openCompany(company);
                        }}
                      >
                        <span>Open</span>
                        <ArrowRightIcon
                          className="size-3.5"
                          aria-hidden="true"
                        />
                      </Button>

                      <Menu>
                        <MenuTrigger
                          render={
                            <Button
                              type="button"
                              variant="tertiary"
                              size="icon"
                              aria-label={`More actions for ${company.name}`}
                            />
                          }
                        >
                          <MoreHorizontalIcon
                            className="size-4"
                            aria-hidden="true"
                          />
                        </MenuTrigger>
                        <MenuPopup align="end" className="w-48">
                          <MenuItem
                            onClick={() => {
                              const url =
                                typeof window !== "undefined"
                                  ? `${window.location.origin}/c/${company.handle}`
                                  : `/c/${company.handle}`;
                              void copyText(
                                url,
                                "Workspace link copied",
                                `/c/${company.handle}`,
                              );
                            }}
                          >
                            <CopyIcon className="size-4" aria-hidden="true" />
                            <span>Copy workspace link</span>
                          </MenuItem>

                          <MenuItem onClick={() => togglePin(company)}>
                            {isPinned ? (
                              <>
                                <UnpinIcon
                                  className="size-4"
                                  aria-hidden="true"
                                />
                                <span>Unpin from top</span>
                              </>
                            ) : (
                              <>
                                <PinIcon
                                  className="size-4"
                                  aria-hidden="true"
                                />
                                <span>Pin to top</span>
                              </>
                            )}
                          </MenuItem>

                          <MenuItem
                            onClick={() =>
                              void openCompany(company, { newTab: true })
                            }
                          >
                            <ExternalLinkIcon
                              className="size-4"
                              aria-hidden="true"
                            />
                            <span>Open in new tab</span>
                          </MenuItem>

                          <MenuSeparator />

                          <MenuItem
                            onClick={() =>
                              router.push(
                                `/c/${company.handle}/settings/profile`,
                              )
                            }
                          >
                            <SettingsIcon
                              className="size-4"
                              aria-hidden="true"
                            />
                            <span>Workspace settings</span>
                          </MenuItem>
                        </MenuPopup>
                      </Menu>
                    </div>
                  </div>
                );
              })
            )}
          </FramePanel>
        </Frame>
      </main>
    </div>
  );
}

export function ChooseCompanyClient(props: {
  companies: ChooserCompanyRow[];
  pendingInvitations?: PendingWorkspaceInvitation[];
  lastOpenedHandle?: string | null;
  userEmail: string;
  userName: string | null;
  accountsUrl: string;
}) {
  return (
    <TooltipProvider>
      <ToastProvider>
        <ChooseCompanyHubInner {...props} />
      </ToastProvider>
    </TooltipProvider>
  );
}
