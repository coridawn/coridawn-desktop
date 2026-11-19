"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { identiconDataUri } from "@indisoftpro/identicon";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@indisoftpro/ui/components/ui/avatar";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  CheckIcon,
  ChevronsUpDownIcon,
  LogOutIcon,
  PlusIcon,
  SettingsIcon,
  UsersIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import type { Tenant } from "@/lib/tenant-context";

const ACCOUNTS_URL =
  process.env.NEXT_PUBLIC_ACCOUNTS_URL ?? "http://localhost:3001";

const GST_STATE_ABBR: Record<string, string> = {
  "01": "JK",
  "02": "HP",
  "03": "PB",
  "04": "CH",
  "05": "UK",
  "06": "HR",
  "07": "DL",
  "08": "RJ",
  "09": "UP",
  "10": "BR",
  "11": "SK",
  "12": "AR",
  "13": "NL",
  "14": "MN",
  "15": "MZ",
  "16": "TR",
  "17": "ML",
  "18": "AS",
  "19": "WB",
  "20": "JH",
  "21": "OD",
  "22": "CG",
  "23": "MP",
  "24": "GJ",
  "26": "DN",
  "27": "MH",
  "29": "KA",
  "30": "GA",
  "31": "LD",
  "32": "KL",
  "33": "TN",
  "34": "PY",
  "35": "AN",
  "36": "TG",
  "37": "AP",
  "38": "LA",
};

export function formatCompanySubtitle(
  stateCode?: string | null,
  gstin?: string | null,
  activeFyName?: string | null,
): string {
  const code =
    stateCode || (gstin && gstin.length >= 2 ? gstin.slice(0, 2) : null);
  const stateLabel = code
    ? GST_STATE_ABBR[code]
      ? `${GST_STATE_ABBR[code]} (${code})`
      : `State ${code}`
    : null;
  const parts = [stateLabel, activeFyName].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Switch company";
}

interface CompanyEntry {
  id: string;
  name: string;
  logoUrl: string | null;
  logoSeed: string | null;
  gstin: string | null;
  stateCode: string | null;
  activeFyName: string | null;
  role: string;
  active: boolean;
}

interface SessionUser {
  name: string | null;
  email: string;
  image: string | null;
}

const identiconCache = new Map<string, string>();

function companyIconSrc(company: CompanyEntry): string {
  if (company.logoUrl) return company.logoUrl;
  const seed = company.logoSeed || company.name || company.id;
  const cached = identiconCache.get(seed);
  if (cached) return cached;
  const uri = identiconDataUri(seed, { size: 64 });
  identiconCache.set(seed, uri);
  return uri;
}

export function CompanySwitcherPopover({
  initialTenant,
  mode = "expanded",
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: {
  initialTenant?: Tenant | null;
  mode?: "expanded" | "rail" | "settings-card";
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const [internalOpen, setInternalOpen] = React.useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = controlledOnOpenChange ?? setInternalOpen;

  const [switchingId, setSwitchingId] = React.useState<string | null>(null);
  const [user, setUser] = React.useState<SessionUser | null>(null);
  const [companies, setCompanies] = React.useState<CompanyEntry[]>(() => {
    if (!initialTenant) return [];
    return [
      {
        id: initialTenant.companyId,
        name: initialTenant.companyName,
        logoUrl: null,
        logoSeed: initialTenant.companyId,
        gstin: initialTenant.gstin ?? null,
        stateCode: initialTenant.stateCode ?? null,
        activeFyName: initialTenant.activeFyName ?? null,
        role: initialTenant.role,
        active: true,
      },
    ];
  });

  React.useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [memRes, sessRes] = await Promise.all([
          fetch("/api/memberships", { cache: "no-store" }),
          fetch("/api/auth/get-session", { cache: "no-store" }),
        ]);
        if (!active) return;
        if (memRes.ok) {
          const data = (await memRes.json()) as {
            activeCompanyId: string | null;
            memberships: Array<{
              companyId: string;
              role: string;
              legalName: string;
              tradeName: string | null;
              gstin?: string | null;
              stateCode?: string | null;
              activeFyName?: string | null;
              logoUrl: string | null;
              logoSeed: string | null;
            }>;
          };
          if (Array.isArray(data.memberships) && data.memberships.length > 0) {
            setCompanies(
              data.memberships.map((m) => ({
                id: m.companyId,
                name: m.tradeName || m.legalName,
                logoUrl: m.logoUrl,
                logoSeed: m.logoSeed,
                gstin: m.gstin ?? null,
                stateCode: m.stateCode ?? null,
                activeFyName: m.activeFyName ?? null,
                role: m.role,
                active: m.companyId === data.activeCompanyId,
              })),
            );
          }
        }
        if (sessRes.ok) {
          const sess = (await sessRes.json()) as {
            user?: {
              name?: string | null;
              email?: string;
              image?: string | null;
            };
          };
          if (sess?.user?.email) {
            setUser({
              name: sess.user.name ?? null,
              email: sess.user.email,
              image: sess.user.image ?? null,
            });
          }
        }
      } catch {
        // Keep initialTenant fallback
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const current = companies.find((c) => c.active) ?? companies[0] ?? null;
  const subtitle = current
    ? mode === "settings-card" && current.gstin
      ? current.gstin
      : formatCompanySubtitle(
          current.stateCode,
          current.gstin,
          current.activeFyName,
        )
    : "Workspace";

  const handleSwitch = async (companyId: string) => {
    if (switchingId || companyId === current?.id) {
      setOpen(false);
      return;
    }
    setSwitchingId(companyId);
    try {
      const res = await fetch("/api/switch-company", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId }),
      });
      if (res.ok) {
        setCompanies((prev) =>
          prev.map((c) => ({ ...c, active: c.id === companyId })),
        );
        setOpen(false);
        router.refresh();
      }
    } finally {
      setSwitchingId(null);
    }
  };

  const handleSignOut = async () => {
    setOpen(false);
    try {
      await fetch("/api/auth/sign-out", { method: "POST" });
    } catch {
      // ignore
    }
    window.location.assign(`${ACCOUNTS_URL}/sign-in`);
  };

  const triggerNode =
    mode === "rail" ? (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={
          current ? `Switch company (${current.name})` : "Switch company"
        }
        className="size-9 rounded-nav p-0 text-shell-text hover:bg-shell-nav-hover-bg hover:text-shell-text-hover focus-visible:ring-2 focus-visible:ring-white/40"
      >
        <Avatar className="size-7 rounded-md border border-shell-border">
          {current && (
            <AvatarImage src={companyIconSrc(current)} alt={current.name} />
          )}
          <AvatarFallback className="rounded-md bg-amber-300 text-2xs font-bold text-black">
            {(current?.name ?? "IN").slice(0, 2).toUpperCase()}
          </AvatarFallback>
        </Avatar>
      </Button>
    ) : (
      <Button
        type="button"
        variant="ghost"
        data-testid="company-switcher-trigger"
        className={cn(
          "h-auto w-auto justify-between gap-2 rounded-nav px-2 py-1.5 text-left font-normal transition-colors duration-fast hover:bg-shell-nav-hover-bg focus-visible:ring-2 focus-visible:ring-white/40",
          open && "bg-shell-hover-bg",
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar className="size-7 shrink-0 rounded-md">
            {current && (
              <AvatarImage src={companyIconSrc(current)} alt={current.name} />
            )}
            <AvatarFallback className="rounded-md bg-amber-300 text-2xs font-medium">
              {(current?.name ?? "IN").slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-label font-semibold leading-tight text-white">
              {current?.name ?? "Indisoftpro"}
            </span>
            <span className="truncate text-2xs leading-tight text-shell-text-muted">
              {subtitle}
            </span>
          </div>
        </div>
      </Button>
    );

  const userInitial = (
    user?.name?.charAt(0) ??
    user?.email?.charAt(0) ??
    "U"
  ).toUpperCase();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={triggerNode} />
      <PopoverContent
        align="start"
        side={mode === "rail" ? "right" : "bottom"}
        sideOffset={8}
        className="w-72 max-w-[calc(100vw-16px)] rounded-2xl border border-border bg-surface p-2 text-foreground shadow-dialog"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-2.5 py-1.5">
          <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
            Switch company
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Create new company"
            render={
              <Link href="/onboarding?new=1" onClick={() => setOpen(false)} />
            }
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
          </Button>
        </div>

        {/* Company rows */}
        <div className="max-h-48 overflow-y-auto py-0.5">
          {companies.map((c) => (
            <Button
              key={c.id}
              type="button"
              variant="ghost"
              size="sm"
              disabled={switchingId !== null}
              onClick={() => handleSwitch(c.id)}
              className={cn(
                "h-auto w-full justify-between gap-2 rounded-xl px-2 py-2 text-left font-normal",
                c.active && "bg-muted/70",
              )}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Avatar className="size-7 shrink-0 rounded-md border border-border">
                  <AvatarImage src={companyIconSrc(c)} alt={c.name} />
                  <AvatarFallback className="rounded-md bg-amber-200 text-xs font-semibold text-foreground">
                    {c.name.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <span className="truncate text-sm font-medium text-foreground">
                  {c.name}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {c.active && (
                  <CheckIcon
                    aria-hidden="true"
                    className="size-3.5 text-foreground"
                  />
                )}
                <Badge variant="secondary" size="xs" className="capitalize">
                  {c.role}
                </Badge>
              </div>
            </Button>
          ))}
        </div>

        <div className="my-1.5 h-px bg-border" />

        {/* Quick company links */}
        <div className="flex flex-col gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full justify-start gap-2.5 rounded-xl px-2.5 font-normal"
            render={
              <Link href="/onboarding?new=1" onClick={() => setOpen(false)} />
            }
          >
            <PlusIcon
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <span>New company</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full justify-start gap-2.5 rounded-xl px-2.5 font-normal"
            render={
              <Link href="/settings/profile" onClick={() => setOpen(false)} />
            }
          >
            <SettingsIcon
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <span>Company settings</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full justify-start gap-2.5 rounded-xl px-2.5 font-normal"
            render={
              <Link href="/settings/team" onClick={() => setOpen(false)} />
            }
          >
            <UsersIcon
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <span>Invite members</span>
          </Button>
        </div>

        <div className="my-1.5 h-px bg-border" />

        {/* Signed-in user block */}
        {user && (
          <div className="flex items-center gap-2.5 px-2.5 py-1.5">
            <Avatar className="size-8 shrink-0 rounded-full">
              {user.image && (
                <AvatarImage src={user.image} alt={user.name ?? user.email} />
              )}
              <AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">
                {userInitial}
              </AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-medium text-foreground">
                {user.name || user.email.split("@")[0]}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {user.email}
              </span>
            </div>
          </div>
        )}

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleSignOut}
          className="w-full justify-start gap-2.5 rounded-xl px-2.5 font-normal text-foreground"
        >
          <LogOutIcon
            className="size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <span>Log out</span>
        </Button>
      </PopoverContent>
    </Popover>
  );
}
