import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from "@indisoftpro/ui/components/ui/card";
import { WalletIcon } from "lucide-react";
import Link from "next/link";
import { SignInForm } from "./sign-in-form";

export default function SignInPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <WalletIcon aria-hidden="true" className="size-6 text-primary" />
          <CardTitle className="text-xl">Sign in to Indisoftpro</CardTitle>
          <CardDescription>Accounting for Indian small businesses.</CardDescription>
        </CardHeader>
        <CardPanel>
          <SignInForm />
          <Link className="mt-4 block text-center text-primary text-sm hover:underline" href="/onboarding">
            Set up a new company
          </Link>
        </CardPanel>
      </Card>
    </main>
  );
}
