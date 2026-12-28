import Link from "next/link";
import { accountsUrl } from "@coridawn/config/urls";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getEntitlements } from "@coridawn/services";
import { AppFrame } from "@/components/shell/app-frame";
import { loadInitialNavFavoritesBundle } from "@/lib/nav-favorites";
import { isBillingEnabled } from "@/lib/billing-flag";
import { SHELL_PREFS_COOKIE, parseShellPrefs } from "@/lib/shell-preferences";
import { resolveTenant } from "@/lib/tenant-context";
import type { BillingSummary } from "@/modules/billing/types";

const ACCOUNTS_URL = accountsUrl("", process.env);

export default async function ShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [resolution, cookieStore, hdrs] = await Promise.all([
    resolveTenant(),
    cookies(),
    headers(),
  ]);

  if (!resolution.ok) {
    if (resolution.block === "signed-out") {
      redirect(`${ACCOUNTS_URL}/sign-in`);
    }
    const pathname = hdrs.get("x-coridawn-pathname") ?? "";
    const isAccountScoped =
      pathname === "/billing" ||
      pathname.startsWith("/billing/") ||
      pathname === "/settings/account" ||
      pathname.startsWith("/settings/account/");

    if (resolution.block === "no-company" && isAccountScoped) {
      return (
        <div className="min-h-dvh w-full bg-background text-foreground">
          <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border bg-background/95 px-6 backdrop-blur">
            <Link
              href="/welcome"
              className="text-sm font-semibold tracking-tight text-foreground"
            >
              Coridawn
            </Link>
            <nav className="flex items-center gap-4 text-xs font-medium text-muted-foreground">
              <Link href="/welcome" className="hover:text-foreground">
                Welcome
              </Link>
              <Link href="/companies/new" className="hover:text-foreground">
                New company
              </Link>
              <Link href="/settings/account" className="hover:text-foreground">
                Account
              </Link>
              <Link href="/billing" className="hover:text-foreground">
                Billing
              </Link>
            </nav>
          </header>
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </div>
      );
    }
    redirect("/welcome");
  }

  const initialShellPrefs = parseShellPrefs(
    cookieStore.get(SHELL_PREFS_COOKIE)?.value,
  );

  const [initialNavFavorites, ent] = await Promise.all([
    loadInitialNavFavoritesBundle(resolution.tenant, {
      hideAdvanced: initialShellPrefs.hideAdvanced,
    }),
    isBillingEnabled()
      ? getEntitlements(resolution.tenant.companyId).catch(() => null)
      : Promise.resolve(null),
  ]);

  const initialBillingSummary: BillingSummary | null = ent
    ? {
        planName: ent.planName,
        planDisplayName: ent.planDisplayName,
        status: ent.status,
        isReadOnly: ent.isReadOnly,
        isWriteBlocked: ent.isWriteBlocked,
        isTrial: ent.isTrial,
        isDemo: Boolean(ent.isDemo),
        trialDaysLeft: ent.trialDaysLeft,
        setupDaysLeft: ent.setupDaysLeft,
      }
    : null;

  const demoSwitcherAllowed =
    process.env.NODE_ENV !== "production" &&
    process.env.NEXT_PUBLIC_ENABLE_DEMO_SWITCHER === "true";

  return (
    <AppFrame
      initialTenant={resolution.tenant}
      initialShellPrefs={initialShellPrefs}
      initialNavFavorites={initialNavFavorites}
      initialBillingSummary={initialBillingSummary}
      accountsUrl={ACCOUNTS_URL}
      demoSwitcherAllowed={demoSwitcherAllowed}
    >
      {children}
    </AppFrame>
  );
}
