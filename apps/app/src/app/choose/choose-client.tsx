"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { identiconDataUri } from "@indisoftpro/identicon";
import { broadcastLogout } from "@indisoftpro/auth/client";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@indisoftpro/ui/components/ui/avatar";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/ui/card";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  ArrowRightIcon,
  LockIcon,
  LogOutIcon,
  PlusCircleIcon,
  SearchIcon,
  WalletIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { formatCompanySubtitle } from "@/components/shell/popovers/company-switcher-popover";
import { unregisterCaptureServiceWorkersAndCaches } from "@/components/pwa-register";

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
  isLastActive: boolean;
}

const iconCache = new Map<string, string>();
function getCompanyAvatar(c: ChooserCompanyRow): string {
  if (c.logoUrl) return c.logoUrl;
  const seed = c.logoSeed || c.name || c.id;
  const cached = iconCache.get(seed);
  if (cached) return cached;
  const uri = identiconDataUri(seed, { size: 64 });
  iconCache.set(seed, uri);
  return uri;
}

export function ChooseCompanyClient({
  companies,
  userEmail,
  userName,
  accountsUrl,
}: {
  companies: ChooserCompanyRow[];
  userEmail: string;
  userName: string | null;
  accountsUrl: string;
}) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [openingId, setOpeningId] = React.useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = React.useState(0);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.handle.toLowerCase().includes(q) ||
        (c.gstin ?? "").toLowerCase().includes(q),
    );
  }, [companies, query]);

  const openCompany = React.useCallback(
    async (company: ChooserCompanyRow) => {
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

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (filtered.length === 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % filtered.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex(
          (prev) => (prev - 1 + filtered.length) % filtered.length,
        );
      } else if (
        e.key === "Enter" &&
        document.activeElement?.tagName !== "BUTTON" &&
        document.activeElement?.tagName !== "A"
      ) {
        const chosen = filtered[selectedIndex];
        if (chosen) {
          e.preventDefault();
          void openCompany(chosen);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filtered, openCompany, selectedIndex]);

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

  return (
    <div className="flex min-h-dvh flex-col bg-muted/30 text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex size-7 items-center justify-center rounded-lg bg-brand text-brand-foreground">
              <WalletIcon className="size-4 text-brand-foreground" aria-hidden="true" />
            </div>
            <span className="text-base font-semibold tracking-tight">
              Coridawn
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              className="gap-1.5"
              render={<a href={`${accountsUrl}/account`} />}
            >
              <LockIcon className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Account and security</span>
            </Button>
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={handleLogout}
              className="gap-1.5 text-muted-foreground"
            >
              <LogOutIcon className="size-3.5" aria-hidden="true" />
              <span>Log out</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight">
              Choose a company
            </h1>
            <p className="text-sm text-muted-foreground">
              Signed in as {userName ? `${userName} (${userEmail})` : userEmail}
            </p>
          </div>

          <Button
            type="button"
            variant="primary"
            size="sm"
            className="gap-1.5"
            render={<a href={`${accountsUrl}/onboarding?new=1`} />}
          >
            <PlusCircleIcon className="size-4" aria-hidden="true" />
            <span>Create new company</span>
          </Button>
        </div>

        {companies.length > 4 && (
          <div className="relative">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              placeholder="Search companies by name, handle, or GSTIN..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedIndex(0);
              }}
              className="pl-9"
            />
          </div>
        )}

        <Card className="bg-card">
          <CardHeader className="pb-2">
            <CardTitle>Your workspaces</CardTitle>
            <CardDescription>
              Each company opens at its own isolated{" "}
              <code className="text-xs">/c/handle</code> URL so you can keep
              multiple books open across tabs.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col divide-y divide-border">
            {filtered.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-8 text-center">
                <p className="text-sm text-muted-foreground">
                  No companies match &ldquo;{query}&rdquo;.
                </p>
              </div>
            ) : (
              filtered.map((company, idx) => {
                const subtitle = formatCompanySubtitle(
                  company.stateCode,
                  company.gstin,
                  company.activeFyName,
                );
                const highlighted = idx === selectedIndex;
                return (
                  <div
                    key={company.id}
                    role="button"
                    tabIndex={0}
                    aria-disabled={openingId !== null}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => {
                      if (openingId === null) void openCompany(company);
                    }}
                    onKeyDown={(e) => {
                      if (
                        (e.key === "Enter" || e.key === " ") &&
                        openingId === null
                      ) {
                        e.preventDefault();
                        void openCompany(company);
                      }
                    }}
                    className={cn(
                      "flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      highlighted && "bg-surface-hover",
                      openingId !== null && "pointer-events-none opacity-75",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar className="size-9 shrink-0 rounded-lg border border-border">
                        <AvatarImage
                          src={getCompanyAvatar(company)}
                          alt={company.name}
                        />
                        <AvatarFallback className="rounded-lg bg-brand-avatar text-xs font-semibold text-brand-avatar-foreground">
                          {company.name.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-foreground">
                            {company.name}
                          </span>
                          <Badge
                            variant="secondary"
                            size="xs"
                            className="capitalize"
                          >
                            {company.role}
                          </Badge>
                          <Badge
                            variant={company.isDemo ? "info-light" : "outline"}
                            size="xs"
                          >
                            {company.planLabel}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          <code className="text-xs text-foreground/80">
                            /c/{company.handle}
                          </code>
                          {subtitle !== "Switch company" && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{subtitle}</span>
                            </>
                          )}
                          {company.gstin && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{company.gstin}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      loading={openingId === company.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (openingId === null) void openCompany(company);
                      }}
                      className="shrink-0"
                    >
                      <span>Open</span>
                      <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
