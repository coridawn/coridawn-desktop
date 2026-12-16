import type { Metadata } from "next";
import {
  renderUnifiedAuthPage,
  type AuthPageSearchParams,
} from "../../components/unified-auth-page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Create your account — Coridawn",
};

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<AuthPageSearchParams>;
}) {
  return renderUnifiedAuthPage({
    searchParams,
    defaultMode: "signup",
    aliasPath: "/sign-up",
  });
}
