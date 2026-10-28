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
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "@indisoftpro/ui/components/ui/menu";
import {
  BuildingIcon,
  CheckIcon,
  ChevronsUpDownIcon,
  LayoutGridIcon,
  LogOutIcon,
  PlusIcon,
  SettingsIcon,
  UsersIcon,
  WalletIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

const ACCOUNTS_URL =
  process.env.NEXT_PUBLIC_ACCOUNTS_URL ?? "http://localhost:3001";

interface Company {
  id: string;
  name: string;
  initial: string;
  logoUrl: string | null;
  logoSeed: string | null;
  role: string;
  active: boolean;
}

interface Membership {
  companyId: string;
  role: string;
  isActive: boolean;
  legalName: string;
  tradeName: string | null;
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
 * Every company gets a stable GitHub-style identicon from its seed (or name) when no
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
    <Avatar className={cn("size-5 shrink-0 border rounded-xs", className)}>
      {company ? <AvatarImage alt="" src={companyIconSrc(company)} /> : null}
      <AvatarFallback className="rounded-sm bg-muted font-semibold">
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
    <Avatar className={cn("size-8 shrink-0 text-sm", className)}>
      {user?.image ? <AvatarImage alt="" src={user.image} /> : null}
      <AvatarFallback className="bg-avatar font-semibold">
        {initial ?? <BuildingIcon className="size-4" />}
      </AvatarFallback>
    </Avatar>
  );
}

/**
 * Company / account / profile switcher, modelled on the reference app's rail menu:
 * COMPANY (workspace switcher + team), ACCOUNT (billing, settings) and PROFILE (user, log out).
 */
export function AccountMenu({ collapsed = false }: { collapsed?: boolean }) {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query] = useState("");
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
      companies.find((c) => c.id === activeCompanyId) ?? companies[0] ?? null,
    [activeCompanyId, companies],
  );

  const filteredCompanies = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle
      ? companies.filter((c) => c.name.toLowerCase().includes(needle))
      : companies;
  }, [companies, query]);

  const handleSwitchCompany = async (companyId: string) => {
    const previous = activeCompanyId;
    setActiveCompanyId(companyId);
    try {
      const response = await fetch("/api/switch-company", {
        body: JSON.stringify({ companyId }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      if (!response.ok) setActiveCompanyId(previous);
    } catch {
      setActiveCompanyId(previous);
    }
  };

  const triggerLabel = loading
    ? "Loading company…"
    : (current?.name ?? "No company");

  return (
    <Menu>
      <MenuTrigger
        aria-label={collapsed ? `Account menu: ${triggerLabel}` : undefined}
        className={cn(
          "flex min-w-0 items-center gap-2 rounded-md px-1 py-1 font-medium text-sm outline-none hover:bg-muted data-popup-open:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
          collapsed && "size-8 justify-center p-0",
        )}
      >
        <CompanyAvatar company={current} />
        {!collapsed && (
          <>
            <span className="truncate">{triggerLabel}</span>
            <ChevronsUpDownIcon
              aria-hidden="true"
              className="size-3.5 shrink-0 text-muted-foreground"
            />
          </>
        )}
      </MenuTrigger>

      <MenuPopup align="start" className="w-64">
        <MenuGroup>
          <MenuGroupLabel className="flex items-center justify-between gap-2 font-semibold text-xs uppercase tracking-wide">
            Company
            <Link
              aria-label="New company"
              className="flex size-5 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
              href="/onboarding"
              tabIndex={-1}
            >
              <PlusIcon aria-hidden="true" className="size-4" />
            </Link>
          </MenuGroupLabel>
          <MenuSub>
            <MenuSubTrigger>
              <CompanyAvatar company={current} />
              <span className="min-w-0 flex-1 truncate">
                {current?.name ?? "No company yet"}
              </span>
            </MenuSubTrigger>
            <MenuSubPopup className="w-64">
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
                    <span className="min-w-0 flex-1 truncate">
                      {company.name}
                    </span>
                    {company.id === current?.id && (
                      <CheckIcon aria-hidden="true" className="size-3.5" />
                    )}
                    <span className="rounded-sm bg-muted px-1 py-0.5 text-muted-foreground text-xs capitalize">
                      {company.role}
                    </span>
                  </MenuItem>
                ))
              )}
              <MenuSeparator />
              <MenuItem render={<Link href="/onboarding" />}>
                <PlusIcon aria-hidden="true" />
                New company
              </MenuItem>
            </MenuSubPopup>
          </MenuSub>
          <MenuItem render={<Link href="/settings/members" />}>
            <UsersIcon aria-hidden="true" />
            Invite members
          </MenuItem>
          <MenuItem render={<Link href="/settings/general" />}>
            <SettingsIcon aria-hidden="true" />
            Company settings
          </MenuItem>
        </MenuGroup>

        <MenuSeparator />

        <MenuGroup>
          <MenuGroupLabel className="font-semibold text-xs uppercase tracking-wide">
            Account
          </MenuGroupLabel>
          <MenuItem disabled>
            <WalletIcon aria-hidden="true" />
            Billing &amp; usage
            <span className="ms-auto text-muted-foreground text-xs">Soon</span>
          </MenuItem>
          <MenuItem disabled>
            <LayoutGridIcon aria-hidden="true" />
            Account settings
            <span className="ms-auto text-muted-foreground text-xs">Soon</span>
          </MenuItem>
        </MenuGroup>

        <MenuSeparator />

        <MenuGroup>
          <MenuGroupLabel className="font-semibold text-xs uppercase tracking-wide">
            Profile
          </MenuGroupLabel>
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
