import type { Metadata } from "next";
import {
  renderUnifiedAuthPage,
  type AuthPageSearchParams,
} from "../../components/unified-auth-page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Sign in or create account — Coridawn",
};

export default async function AuthAliasPage({
  searchParams,
}: {
  searchParams: Promise<AuthPageSearchParams>;
}) {
  return renderUnifiedAuthPage({
    searchParams,
    defaultMode: "unified",
    aliasPath: "/auth",
  });
}
