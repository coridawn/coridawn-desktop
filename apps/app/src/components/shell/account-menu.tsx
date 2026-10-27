"use client";

import { Input } from "@indisoftpro/ui/components/ui/input";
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
  role: string;
  active: boolean;
}

interface Membership {
  companyId: string;
  role: string;
  isActive: boolean;
  legalName: string;
  tradeName: string | null;
}

interface User {
  name: string | null;
  email: string;
}

interface MembershipsResponse {
  activeCompanyId: string | null;
  memberships: Membership[];
}

function CompanyAvatar({
  initial,
  className,
}: {
  initial: string | null;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-sm bg-avatar font-semibold text-xs",
        className,
      )}
    >
      {initial ?? <BuildingIcon className="size-3.5" />}
    </span>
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

  const initial =
    current?.initial ??
    user?.name?.charAt(0)?.toUpperCase() ??
    user?.email?.charAt(0)?.toUpperCase() ??
    null;
  const triggerLabel = loading
    ? "Loading company…"
    : (current?.name ?? "No company");

  return (
    <Menu>
      <MenuTrigger
        aria-label={collapsed ? `Account menu: ${triggerLabel}` : undefined}
        className={cn(
          "flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 font-medium text-sm outline-none hover:bg-accent data-popup-open:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
          collapsed && "size-8 justify-center p-0",
        )}
      >
        <CompanyAvatar initial={initial} />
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
              className="flex size-5 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
              href="/onboarding"
              tabIndex={-1}
            >
              <PlusIcon aria-hidden="true" className="size-3.5" />
            </Link>
          </MenuGroupLabel>
          <MenuSub>
            <MenuSubTrigger>
              <CompanyAvatar initial={current?.initial ?? null} />
              <span className="min-w-0 flex-1 truncate">
                {current?.name ?? "No company yet"}
              </span>
            </MenuSubTrigger>
            <MenuSubPopup className="w-64">
              <div className="px-1 pb-1">
                <Input
                  aria-label="Search companies"
                  className="h-7"
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search companies…"
                  value={query}
                />
              </div>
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
                  >
                    <CompanyAvatar initial={company.initial} />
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
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-avatar font-semibold text-sm"
            >
              {initial ?? <BuildingIcon className="size-4" />}
            </span>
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
                href={
                  signedIn
                    ? `${ACCOUNTS_URL}/logout`
                    : `${ACCOUNTS_URL}/`
                }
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
