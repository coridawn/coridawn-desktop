import type { Metadata } from "next";
import {
  renderUnifiedAuthPage,
  type AuthPageSearchParams,
} from "../../components/unified-auth-page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Sign in — Coridawn",
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<AuthPageSearchParams>;
}) {
  return renderUnifiedAuthPage({
    searchParams,
    defaultMode: "login",
    aliasPath: "/sign-in",
  });
}
