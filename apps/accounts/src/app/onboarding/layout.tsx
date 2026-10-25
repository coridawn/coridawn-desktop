import { redirect } from "next/navigation";
import { auth } from "@indisoftpro/auth";

export default async function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    redirect("/");
  }

  return children;
}

async function headers() {
  const headersList = await import("next/headers");
  return headersList.headers();
}
