"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { identiconDataUri } from "@coridawn/identicon";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@coridawn/ui/components/ui/avatar";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  BuildingIcon,
  CheckIcon,
  ChevronDownIcon,
  LogOutIcon,
  PlusCircleIcon,
  SettingsIcon,
  UsersIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { broadcastLogout } from "@coridawn/auth/client";
import { unregisterCaptureServiceWorkersAndCaches } from "@/components/pwa-register";
import { useCompanyHref } from "@/lib/company-urls";
import { getClientAccountsUrl } from "@coridawn/config/urls";
import type { Tenant } from "@/lib/tenant-context";

const ACCOUNTS_URL = getClientAccountsUrl();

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
  handle: string | null;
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
  className,
  initialTenant,
  mode = "expanded",
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: {
  className?: string;
  initialTenant?: Tenant | null;
  mode?: "expanded" | "rail" | "topbar" | "settings-card";
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const hrefFor = useCompanyHref(initialTenant?.handle);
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
        handle: initialTenant.handle,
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

  const hasLoadedRef = React.useRef(false);

  React.useEffect(() => {
    if (!open || hasLoadedRef.current) return;
    let active = true;
    async function load() {
      try {
        const [memRes, sessRes] = await Promise.all([
          fetch("/api/memberships", { cache: "no-store" }),
          fetch("/api/auth/get-session", { cache: "no-store" }),
        ]);
        if (!active) return;
        if (memRes.ok || sessRes.ok) {
          hasLoadedRef.current = true;
        }
        if (memRes.ok) {
          const data = (await memRes.json()) as {
            activeCompanyId: string | null;
            memberships: Array<{
              companyId: string;
              handle?: string | null;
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
            const activeTargetId =
              initialTenant?.companyId ?? data.activeCompanyId;
            setCompanies(
              data.memberships.map((m) => ({
                id: m.companyId,
                handle: m.handle ?? null,
                name: m.tradeName || m.legalName,
                logoUrl: m.logoUrl,
                logoSeed: m.logoSeed,
                gstin: m.gstin ?? null,
                stateCode: m.stateCode ?? null,
                activeFyName: m.activeFyName ?? null,
                role: m.role,
                active: m.companyId === activeTargetId,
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
  }, [open, initialTenant?.companyId]);

  const current = companies.find((c) => c.active) ?? companies[0] ?? null;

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
        const target = companies.find((c) => c.id === companyId);
        setCompanies((prev) =>
          prev.map((c) => ({ ...c, active: c.id === companyId })),
        );
        setOpen(false);
        if (target?.handle) {
          router.push(`/c/${target.handle}`);
        }
        router.refresh();
      }
    } finally {
      setSwitchingId(null);
    }
  };

  const handleSignOut = async () => {
    setOpen(false);
    let signInTarget = `${ACCOUNTS_URL}/sign-in`;
    try {
      const res = await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (res.ok) {
        const json = (await res.json()) as { signInUrl?: string };
        if (json.signInUrl) signInTarget = json.signInUrl;
      }
    } catch {
      // ignore
    }
    await unregisterCaptureServiceWorkersAndCaches();
    broadcastLogout();
    window.location.replace(signInTarget);
  };

  const triggerNode =
    mode === "rail" ? (
      <Button
        type="button"
        variant="tertiary"
        size="icon"
        data-testid="company-switcher-trigger"
        aria-label={
          current ? `Switch company (${current.name})` : "Switch company"
        }
        className="size-9 rounded-nav p-0 text-shell-text hover:bg-shell-nav-hover-bg hover:text-shell-text-hover"
      >
        <Avatar className="size-5 rounded-md border border-shell-border">
          {current && (
            <AvatarImage src={companyIconSrc(current)} alt={current.name} />
          )}
          <AvatarFallback className="rounded-md bg-primary-subtle text-primary">
            <BuildingIcon className="size-3.5" aria-hidden="true" />
          </AvatarFallback>
        </Avatar>
      </Button>
    ) : mode === "topbar" ? (
      <Button
        type="button"
        variant="tertiary"
        data-testid="company-switcher-trigger"
        className={cn(
          "h-8 max-w-52 justify-between gap-2 rounded-lg px-2 text-left font-medium transition-colors duration-fast hover:bg-surface-hover",
          open && "bg-surface-hover",
          className,
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Avatar className="size-5 shrink-0 rounded-md">
            {current && <AvatarImage src={companyIconSrc(current)} alt="" />}
            <AvatarFallback className="rounded-md bg-primary-subtle text-primary">
              <BuildingIcon className="size-3.5" aria-hidden="true" />
            </AvatarFallback>
          </Avatar>
          <span className="truncate text-sm font-semibold text-foreground">
            {current?.name ?? "Coridawn"}
          </span>
          <ChevronDownIcon
            className="size-3.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        </div>
      </Button>
    ) : (
      <Button
        type="button"
        variant="tertiary"
        data-testid="company-switcher-trigger"
        className={cn(
          "h-auto w-auto max-w-40 justify-between gap-2 rounded-nav px-2 py-1.5 text-left font-normal transition-colors duration-fast hover:bg-shell-nav-hover-bg",
          open && "bg-shell-hover-bg",
          className,
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar className="size-5 shrink-0 rounded-md">
            {current && <AvatarImage src={companyIconSrc(current)} alt="" />}
            <AvatarFallback className="rounded-md bg-primary-subtle text-primary">
              <BuildingIcon className="size-3.5" aria-hidden="true" />
            </AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-label font-medium leading-tight text-shell-text">
              {current?.name ?? "Coridawn"}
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
      {mode === "rail" ? (
        <Tooltip disabled={open}>
          <PopoverTrigger render={<TooltipTrigger render={triggerNode} />} />
          <TooltipPopup side="right">
            {current ? `Switch company (${current.name})` : "Switch company"}
          </TooltipPopup>
        </Tooltip>
      ) : (
        <PopoverTrigger render={triggerNode} />
      )}
      <PopoverContent
        align="start"
        side={mode === "rail" ? "right" : "bottom"}
        sideOffset={8}
        className="w-72 max-w-popover-mobile rounded-2xl bg-surface p-1 gap-y-0 text-foreground shadow-dialog"
      >
        {/* Company rows */}
        <div className="overflow-y-auto space-y-0.5">
          {companies.map((c) => (
            <Button
              key={c.id}
              type="button"
              variant="tertiary"
              size="sm"
              disabled={switchingId !== null}
              onClick={() => handleSwitch(c.id)}
              className={cn(
                "h-8 w-full justify-between pl-2 text-left rounded-xl",
                c.active && "bg-muted/70",
              )}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Avatar className="size-5 shrink-0 rounded-md">
                  <AvatarImage src={companyIconSrc(c)} alt="" />
                  <AvatarFallback className="rounded-md bg-primary-subtle text-xs font-semibold text-primary-subtle-foreground">
                    {c.name.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <span
                  className={cn(
                    "truncate text-sm text-foreground",
                    c.active ? "font-semibold" : "font-medium",
                  )}
                >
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

          <Button
            type="button"
            variant="tertiary"
            size="sm"
            className="h-8 w-full justify-start text-left rounded-xl"
            render={
              <a
                href={`${ACCOUNTS_URL}/onboarding?new=1`}
                onClick={() => setOpen(false)}
              />
            }
          >
            <PlusCircleIcon
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <span>New company</span>
          </Button>
          {companies.length > 1 && (
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              className="h-8 w-full justify-start text-left rounded-xl text-muted-foreground"
              render={<Link href="/choose" onClick={() => setOpen(false)} />}
            >
              <span>All companies…</span>
            </Button>
          )}
        </div>

        <div className="my-1 h-px bg-border" />

        {/* Quick company links */}
        <div className="flex flex-col gap-0.5">
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            className="w-full justify-start gap-2.5 rounded-xl px-2.5 font-normal"
            render={
              <Link
                href={hrefFor("/settings/profile")}
                onClick={() => setOpen(false)}
              />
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
            variant="tertiary"
            size="sm"
            className="w-full justify-start gap-2.5 rounded-xl px-2.5 font-normal"
            render={
              <Link
                href={hrefFor("/settings/team")}
                onClick={() => setOpen(false)}
              />
            }
          >
            <UsersIcon
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <span>Invite members</span>
          </Button>
        </div>

        <div className="my-1 h-px bg-border" />

        {/* Signed-in user block */}
        {user && (
          <div className="flex items-center gap-2.5 px-2.5 py-1.5">
            <Avatar className="size-7 shrink-0 rounded-full">
              {user.image && (
                <AvatarImage src={user.image} alt={user.name ?? user.email} />
              )}
              <AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">
                {userInitial}
              </AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-col">
              <span className="truncate capitalize text-sm font-medium text-foreground">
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
          variant="tertiary"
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
