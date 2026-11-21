"use client";

import { useState } from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { authClient } from "@indisoftpro/auth/client";

export function SignInForm({
  callbackURL,
  demoEntryEnabled = false,
}: {
  callbackURL: string;
  demoEntryEnabled?: boolean;
}) {
  const [demoLoading, setDemoLoading] = useState<string | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    await authClient.signIn.social({
      provider: "google",
      callbackURL,
    });
  };

  const handleEmailSignIn = async () => {
    // Email OTP sign in placeholder
  };

  const handleEnterDemo = async (companySlug: string) => {
    setDemoError(null);
    setDemoLoading(companySlug);
    try {
      const res = await fetch("/api/demo/enter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companySlug }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        redirectUrl?: string;
      };
      if (!res.ok || !data.ok) {
        setDemoError(data.error ?? "Unable to enter demo company.");
        setDemoLoading(null);
        return;
      }
      window.location.assign(data.redirectUrl ?? callbackURL);
    } catch {
      setDemoError("Network error while entering demo company.");
      setDemoLoading(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <Button onClick={handleGoogleSignIn} primaryCta className="w-full">
        Sign in with Google
      </Button>
      <Button
        onClick={handleEmailSignIn}
        variant="secondary"
        className="h-11 w-full rounded-full"
      >
        Sign in with email OTP
      </Button>
      {demoEntryEnabled && (
        <div className="mt-2 flex flex-col gap-2 border-t border-border pt-4">
          <p className="text-xs font-medium text-muted-foreground">
            Local Demo Workspaces (Dev Only)
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={demoLoading !== null}
            onClick={() => handleEnterDemo("aranya-crafts")}
            className="w-full"
          >
            {demoLoading === "aranya-crafts"
              ? "Entering Aranya Crafts..."
              : "Enter Aranya Crafts (Demo Owner)"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={demoLoading !== null}
            onClick={() => handleEnterDemo("sharma-tiffin")}
            className="w-full"
          >
            {demoLoading === "sharma-tiffin"
              ? "Entering Sharma Tiffin..."
              : "Enter Sharma Tiffin (Starter Demo)"}
          </Button>
          {demoError && (
            <p className="text-xs text-destructive" role="alert">
              {demoError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
