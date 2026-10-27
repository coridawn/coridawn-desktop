"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import { authClient } from "@indisoftpro/auth/client";

export function SignInForm() {
  const handleGoogleSignIn = async () => {
    await authClient.signIn.social({
      provider: "google",
      callbackURL: "/onboarding",
    });
  };

  const handleEmailSignIn = async () => {
    // Email OTP sign in placeholder
  };

  return (
    <div className="flex flex-col gap-3">
      <Button onClick={handleGoogleSignIn} variant="solid">
        Sign in with Google
      </Button>
      <Button onClick={handleEmailSignIn} variant="chunky">
        Sign in with email OTP
      </Button>
    </div>
  );
}
