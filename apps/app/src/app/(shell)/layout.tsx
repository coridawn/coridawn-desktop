import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { loadInitialNavFavoritesBundle } from "@/lib/nav-favorites";
import { SHELL_PREFS_COOKIE, parseShellPrefs } from "@/lib/shell-preferences";
import { resolveTenant } from "@/lib/tenant-context";

const ACCOUNTS_URL =
  process.env.ACCOUNTS_ORIGIN ??
  process.env.ACCOUNTS_URL ??
  "http://localhost:3001";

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

  const initialNavFavorites = await loadInitialNavFavoritesBundle(
    resolution.tenant,
    {
      hideAdvanced: initialShellPrefs.hideAdvanced,
    },
  );

  return (
    <AppFrame
      initialTenant={resolution.tenant}
      initialShellPrefs={initialShellPrefs}
      initialNavFavorites={initialNavFavorites}
      accountsUrl={ACCOUNTS_URL}
    >
      {children}
    </AppFrame>
  );
}
