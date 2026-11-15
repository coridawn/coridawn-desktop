import { redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { resolveTenant } from "@/lib/tenant-context";

const ACCOUNTS_URL =
  process.env.ACCOUNTS_URL ?? "http://localhost:3001";

export default async function ShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const resolution = await resolveTenant();

  if (!resolution.ok) {
    if (resolution.block === "signed-out") {
      redirect(`${ACCOUNTS_URL}/sign-in`);
    }
    redirect("/onboarding");
  }

  return <AppFrame initialTenant={resolution.tenant}>{children}</AppFrame>;
}
