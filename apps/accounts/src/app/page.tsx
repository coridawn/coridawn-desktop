"use client";

import type { Metadata } from "next";
import { WalletIcon } from "lucide-react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { useRouter } from "next/navigation";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  const router = useRouter();
  return (
    <main className="flex min-h-dvh flex-col items-center gap-8 bg-linear-to-b from-onboarding-from to-onboarding-to px-4 py-16">
      <div className="flex items-center gap-2 font-semibold text-2xl">
        <WalletIcon aria-hidden="true" className="size-7 text-primary" />
        Indisoftpro
      </div>
      <div className="flex w-full max-w-md flex-col gap-6 rounded-2xl bg-card p-10 shadow-lg/5">
        <h1 className="font-semibold text-3xl">Sign in</h1>
        <p className="text-muted-foreground text-sm">
          Sign in with your Google account or use email OTP to continue.
        </p>
        <div className="flex flex-col gap-3">
          <Button
            onClick={() => {
              router.push("/api/auth/sign-in/google");
            }}
            variant="solid"
          >
            Sign in with Google
          </Button>
          <Button
            onClick={() => {
              router.push("/api/auth/sign-in/email");
            }}
            variant="chunky"
          >
            Sign in with email OTP
          </Button>
        </div>
      </div>
    </main>
  );
}
