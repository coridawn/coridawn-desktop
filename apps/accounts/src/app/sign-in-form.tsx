"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import { authClient } from "@indisoftpro/auth/client";

export function SignInForm({ callbackURL }: { callbackURL: string }) {
  const handleGoogleSignIn = async () => {
    await authClient.signIn.social({
      provider: "google",
      callbackURL,
    });
  };

  const handleEmailSignIn = async () => {
    // Email OTP sign in placeholder
  };

  return (
    <div className="flex flex-col gap-3">
      <Button
        onClick={handleGoogleSignIn}
        primaryCta
        className="w-full"
      >
        Sign in with Google
      </Button>
      <Button
        onClick={handleEmailSignIn}
        variant="secondary"
        className="h-11 w-full rounded-full"
      >
        Sign in with email OTP
      </Button>
    </div>
  );
}
