"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";

export function SignInForm() {
  const handleGoogleSignIn = () => {
    // Better Auth uses the catch-all route for all auth operations
    // OAuth requires full page redirect to Google's servers
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/api/auth/sign-in/google";
  };

  const handleEmailSignIn = () => {
    // Better Auth uses the catch-all route for all auth operations
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/api/auth/sign-in/email";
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
