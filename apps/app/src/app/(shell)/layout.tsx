import { accountsUrl } from "@coridawn/config/urls";
import { cookies } from "next/headers";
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
  const [resolution, cookieStore] = await Promise.all([
    resolveTenant(),
    cookies(),
  ]);

  if (!resolution.ok) {
    if (resolution.block === "signed-out") {
      redirect(`${ACCOUNTS_URL}/sign-in`);
    }
    redirect("/onboarding");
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
