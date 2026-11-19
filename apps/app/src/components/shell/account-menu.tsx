"use client";

import { identiconDataUri } from "@indisoftpro/identicon";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@indisoftpro/ui/components/ui/avatar";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@indisoftpro/ui/components/ui/menu";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  BuildingIcon,
  CheckIcon,
  ChevronsUpDownIcon,
  LogOutIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  UsersIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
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

function formatStateBadge(
  stateCode: string | null | undefined,
  gstin: string | null | undefined,
): string | null {
  const code =
    stateCode || (gstin && gstin.length >= 2 ? gstin.slice(0, 2) : null);
  if (!code) return null;
  const abbr = GST_STATE_ABBR[code];
  return abbr ? `${abbr} (${code})` : `State ${code}`;
}

interface Company {
  id: string;
  name: string;
  initial: string;
  logoUrl: string | null;
  logoSeed: string | null;
  gstin: string | null;
  stateCode: string | null;
  activeFyName: string | null;
  role: string;
  active: boolean;
}

interface Membership {
  companyId: string;
  role: string;
  isActive: boolean;
  legalName: string;
  tradeName: string | null;
  gstin?: string | null;
  stateCode?: string | null;
  activeFyName?: string | null;
  logoUrl: string | null;
  logoSeed: string | null;
}

interface User {
  name: string | null;
  email: string;
  image: string | null;
}

interface MembershipsResponse {
  activeCompanyId: string | null;
  memberships: Membership[];
}

const identiconCache = new Map<string, string>();

/**
 * Every company gets a stable identicon from its seed (or name) when no
 * logo has been uploaded yet, so the switcher never falls back to a bare initial.
 */
function companyIconSrc(company: Company): string {
  if (company.logoUrl) return company.logoUrl;
  const seed = company.logoSeed || company.name || company.id;
  const cached = identiconCache.get(seed);
  if (cached) return cached;
  const uri = identiconDataUri(seed, { size: 64 });
  identiconCache.set(seed, uri);
  return uri;
}

function userInitial(user: User | null): string | null {
  return (
    user?.name?.charAt(0)?.toUpperCase() ??
    user?.email?.charAt(0)?.toUpperCase() ??
    null
  );
}

/** Company logo (uploaded image or deterministic identicon) in a squared tile. */
function CompanyAvatar({
  company,
  className,
}: {
  company: Company | null;
  className?: string;
}) {
  return (
    <Avatar
      className={cn(
        "size-6 shrink-0 rounded-control border border-shell-border",
        className,
      )}
    >
      {company ? <AvatarImage alt="" src={companyIconSrc(company)} /> : null}
      <AvatarFallback className="rounded-control bg-brand text-brand-foreground font-semibold text-caption">
        {company?.initial ?? <BuildingIcon className="size-3.5" />}
      </AvatarFallback>
    </Avatar>
  );
}

/** Signed-in user's profile picture, with the account initial as the fallback. */
function UserAvatar({
  user,
  className,
}: {
  user: User | null;
  className?: string;
}) {
  const initial = userInitial(user);
  return (
    <Avatar className={cn("size-8 shrink-0 text-body", className)}>
      {user?.image ? <AvatarImage alt="" src={user.image} /> : null}
      <AvatarFallback className="bg-shell-active-bg text-shell-hover-text font-semibold">
        {initial ?? <BuildingIcon className="size-4" />}
      </AvatarFallback>
    </Avatar>
  );
}

/**
 * Company / account / profile switcher for dark navigation (Twin H1):
 * Brand mark + company switcher, menu with search when >5 companies,
 * New company, Company settings, Invite members, Log out.
 */
export function AccountMenu({
  collapsed = false,
  initialTenant,
}: {
  collapsed?: boolean;
  initialTenant?: Tenant | null;
}) {
  const router = useRouter();
  const [companies, setCompanies] = useState<Company[]>(() =>
    initialTenant?.companyId
      ? [
          {
            active: true,
            id: initialTenant.companyId,
            initial: initialTenant.companyName.charAt(0).toUpperCase(),
            logoSeed: null,
            logoUrl: null,
            gstin: initialTenant.gstin,
            stateCode: initialTenant.stateCode,
            activeFyName: initialTenant.activeFyName,
            name: initialTenant.companyName,
            role: initialTenant.role,
          },
        ]
      : [],
  );
  const [user, setUser] = useState<User | null>(null);
  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(
    initialTenant?.companyId ?? null,
  );
  const [loading, setLoading] = useState(!initialTenant?.companyId);
  const [query, setQuery] = useState("");
  const [signedIn, setSignedIn] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function fetchData() {
      try {
        const [membershipsRes, sessionRes] = await Promise.all([
          fetch("/api/memberships"),
          fetch("/api/auth/get-session"),
        ]);

        if (cancelled) return;

        if (sessionRes.ok) {
          const sessionData: { user?: User | null } | null =
            await sessionRes.json();
          const sessionUser = sessionData?.user ?? null;
          setUser(sessionUser);
          setSignedIn(sessionUser !== null);
        } else {
          setSignedIn(false);
        }

        if (membershipsRes.ok) {
          const data: MembershipsResponse = await membershipsRes.json();
          setCompanies(
            data.memberships.map((m) => ({
              active: m.isActive,
              id: m.companyId,
              initial: (m.tradeName || m.legalName).charAt(0).toUpperCase(),
              logoSeed: m.logoSeed,
              logoUrl: m.logoUrl,
              gstin: m.gstin ?? null,
              stateCode: m.stateCode ?? null,
              activeFyName: m.activeFyName ?? null,
              name: m.tradeName || m.legalName,
              role: m.role,
            })),
          );
          setActiveCompanyId(data.activeCompanyId);
        }
      } catch {
        if (!cancelled) setSignedIn(false);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void fetchData();
    return () => {
      cancelled = true;
    };
  }, []);

  const current = useMemo(
    () =>
      (activeCompanyId
        ? companies.find((c) => c.id === activeCompanyId)
        : null) ?? null,
    [activeCompanyId, companies],
  );

  const filteredCompanies = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle
      ? companies.filter((c) => c.name.toLowerCase().includes(needle))
      : companies;
  }, [companies, query]);

  const handleSwitchCompany = async (companyId: string) => {
    if (companyId === activeCompanyId) return;
    const previous = activeCompanyId;
    setActiveCompanyId(companyId);
    try {
      const response = await fetch("/api/switch-company", {
        body: JSON.stringify({ companyId }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      if (!response.ok) {
        setActiveCompanyId(previous);
        return;
      }
      router.refresh();
      window.location.reload();
    } catch {
      setActiveCompanyId(previous);
    }
  };

  const hasActiveCompany = Boolean(current?.id && activeCompanyId);
  const triggerLabel = loading
    ? "Loading company…"
    : (current?.name ?? "No company");
  const currentStateBadge = current
    ? formatStateBadge(current.stateCode, current.gstin)
    : null;
  const currentSubtitle = [currentStateBadge, current?.activeFyName]
    .filter(Boolean)
    .join(" · ");

  return (
    <Menu>
      <MenuTrigger
        aria-label={collapsed ? triggerLabel : undefined}
        className={cn(
          "flex min-w-0 items-center gap-2.5 rounded-control px-2 py-1.5 font-medium text-body text-shell-hover-text outline-none hover:bg-shell-hover-bg data-popup-open:bg-shell-active-bg focus-visible:ring-2 focus-visible:ring-sidebar-ring w-full cursor-pointer transition-colors",
          collapsed && "size-9 justify-center p-0",
        )}
      >
        <CompanyAvatar company={current} />
        {!collapsed && (
          <>
            <div className="flex min-w-0 flex-1 flex-col text-left leading-tight">
              <span className="truncate text-shell-hover-text font-medium text-body">
                {triggerLabel}
              </span>
              {currentSubtitle && (
                <span className="truncate text-caption font-medium text-shell-text-muted tabular-nums">
                  {currentSubtitle}
                </span>
              )}
            </div>
            <ChevronsUpDownIcon
              aria-hidden="true"
              className="size-3.5 shrink-0 text-shell-text-muted ml-auto"
            />
          </>
        )}
      </MenuTrigger>

      <MenuPopup align="start" className="w-64 z-50">
        {companies.length > 5 && (
          <div className="p-2 border-b border-border">
            <div className="relative flex items-center">
              <SearchIcon className="pointer-events-none absolute left-2 size-3.5 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search companies…"
                className="pl-7 h-7 text-xs"
              />
            </div>
          </div>
        )}

        <MenuGroup>
          <MenuGroupLabel className="flex items-center justify-between gap-2 font-semibold text-xs uppercase tracking-wide">
            Switch Company
            <Link
              aria-label="New company"
              className="flex size-5 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
              href="/onboarding"
              tabIndex={-1}
            >
              <PlusIcon aria-hidden="true" className="size-4" />
            </Link>
          </MenuGroupLabel>
          {filteredCompanies.length === 0 ? (
            <p className="px-2 py-1.5 text-muted-foreground text-sm">
              {companies.length === 0
                ? "No companies yet"
                : "No matching companies"}
            </p>
          ) : (
            filteredCompanies.map((company) => (
              <MenuItem
                disabled={!company.active}
                key={company.id}
                onClick={() => void handleSwitchCompany(company.id)}
                aria-label={`Switch to ${company.name}`}
              >
                <CompanyAvatar company={company} />
                <span className="min-w-0 flex-1 truncate">{company.name}</span>
                {company.id === current?.id && (
                  <CheckIcon
                    aria-hidden="true"
                    className="size-3.5 text-primary ml-auto"
                  />
                )}
                <span className="rounded-sm bg-muted px-1 py-0.5 text-muted-foreground text-xs capitalize ml-1">
                  {company.role}
                </span>
              </MenuItem>
            ))
          )}
        </MenuGroup>

        <MenuSeparator />

        <MenuGroup>
          <MenuItem render={<Link href="/onboarding" />}>
            <PlusIcon aria-hidden="true" />
            New company
          </MenuItem>
          {hasActiveCompany && (
            <>
              <MenuItem render={<Link href="/settings/profile" />}>
                <SettingsIcon aria-hidden="true" />
                Company settings
              </MenuItem>
              <MenuItem render={<Link href="/settings/team" />}>
                <UsersIcon aria-hidden="true" />
                Invite members
              </MenuItem>
            </>
          )}
        </MenuGroup>

        <MenuSeparator />

        <MenuGroup>
          <div className="flex items-center gap-3 px-2 py-1.5">
            <UserAvatar user={signedIn ? user : null} />
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-medium text-sm">
                {user?.name ?? (signedIn ? "Signed in" : "Not signed in")}
              </span>
              <span className="truncate text-muted-foreground text-xs">
                {user?.email ?? "Sign in to sync your books"}
              </span>
            </div>
          </div>
          <MenuItem
            render={
              <a
                href={signedIn ? `${ACCOUNTS_URL}/logout` : `${ACCOUNTS_URL}/`}
              />
            }
          >
            <LogOutIcon aria-hidden="true" />
            {signedIn ? "Log out" : "Sign in"}
          </MenuItem>
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}
