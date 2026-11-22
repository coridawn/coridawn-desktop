"use client";

import * as React from "react";
import {
  authClient,
  getWebAuthnPasskeyAssertion,
} from "@indisoftpro/auth/client";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/ui/card";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  OTPField,
  OTPFieldInput,
} from "@indisoftpro/ui/components/ui/otp-field";
import { Separator } from "@indisoftpro/ui/components/ui/separator";
import {
  ArrowRightIcon,
  UserRoundKeyIcon,
  LockIcon,
  MailIcon,
  PhoneIcon,
  TriangleAlertIcon,
  GoogleIcon,
} from "@indisoftpro/ui/components/ui/icons";

type Step = "email" | "code" | "password" | "signup";
type PendingAction =
  | "email-otp"
  | "verify-otp"
  | "resend-otp"
  | "password"
  | "signup"
  | "passkey"
  | "google"
  | null;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SignInForm({
  callbackURL,
  lastUsedMethod = null,
  initialMode = "login",
  demoEntryEnabled = false,
  appleEnabled = false,
  phoneOtpEnabled = false,
}: {
  callbackURL: string;
  accountsUrl?: string;
  lastUsedMethod?: string | null;
  initialMode?: "login" | "signup";
  demoEntryEnabled?: boolean;
  appleEnabled?: boolean;
  phoneOtpEnabled?: boolean;
}) {
  const [intent, setIntent] = React.useState<"login" | "signup">(initialMode);
  const [step, setStep] = React.useState<Step>("email");
  const [email, setEmail] = React.useState("");
  const [otpCode, setOtpCode] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [signupToken, setSignupToken] = React.useState("");
  const [fullName, setFullName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [acceptTerms, setAcceptTerms] = React.useState(false);
  const [rememberMe, setRememberMe] = React.useState(true);
  const [cooldown, setCooldown] = React.useState(0);
  const [pendingAction, setPendingAction] = React.useState<PendingAction>(null);
  const [demoLoading, setDemoLoading] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const isAnyPending = pendingAction !== null || demoLoading !== null;
  const isEmailValid = EMAIL_RE.test(email.trim());

  React.useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  const finishAuthNavigation = React.useCallback(
    (needsPasskeyNudge?: boolean) => {
      if (needsPasskeyNudge) {
        const nextUrl = new URL("/enroll-passkey", window.location.origin);
        nextUrl.searchParams.set("return_to", callbackURL);
        window.location.assign(nextUrl.toString());
        return;
      }
      window.location.assign(callbackURL);
    },
    [callbackURL],
  );

  const handleSendOtp = async (
    e?: React.FormEvent,
    action: "email-otp" | "resend-otp" = "email-otp",
  ) => {
    e?.preventDefault();
    if (!isEmailValid || isAnyPending) return;
    setError(null);
    setPendingAction(action);
    try {
      const res = await fetch("/api/auth/email-otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), purpose: "login" }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        cooldownSeconds?: number;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Could not send verification code.");
        return;
      }
      setOtpCode("");
      setCooldown(data.cooldownSeconds ?? 30);
      setStep("code");
    } catch {
      setError("Network error while sending verification code.");
    } finally {
      setPendingAction(null);
    }
  };

  const submitOtp = React.useCallback(
    async (codeToVerify: string) => {
      if (codeToVerify.length !== 6 || isAnyPending) return;
      setError(null);
      setPendingAction("verify-otp");
      try {
        const res = await fetch("/api/auth/email-otp/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: email.trim(),
            code: codeToVerify,
            rememberMe,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          mode?: "signed_in" | "needs_signup";
          signupToken?: string;
          needsPasskeyNudge?: boolean;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          setError(data.error ?? "Invalid verification code.");
          return;
        }
        if (data.mode === "needs_signup" && data.signupToken) {
          setSignupToken(data.signupToken);
          setStep("signup");
          return;
        }
        finishAuthNavigation(data.needsPasskeyNudge);
      } catch {
        setError("Network error while verifying code.");
      } finally {
        setPendingAction(null);
      }
    },
    [email, finishAuthNavigation, isAnyPending, rememberMe],
  );

  const handleOtpChange = (val: string) => {
    const clean = val.replace(/\D+/g, "").slice(0, 6);
    setOtpCode(clean);
    if (clean.length === 6) {
      void submitOtp(clean);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEmailValid || !password || isAnyPending) return;
    setError(null);
    setPendingAction("password");
    try {
      const res = await fetch("/api/auth/password/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          rememberMe,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        needsPasskeyNudge?: boolean;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Invalid email or password.");
        return;
      }
      finishAuthNavigation(data.needsPasskeyNudge);
    } catch {
      setError("Network error while signing in.");
    } finally {
      setPendingAction(null);
    }
  };

  const handleCompleteSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAnyPending) return;
    setError(null);
    setPendingAction("signup");
    try {
      const res = await fetch("/api/auth/email-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signupToken,
          name: fullName.trim(),
          phone: phone.trim() || null,
          acceptTerms,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Could not create your account.");
        return;
      }
      finishAuthNavigation(true);
    } catch {
      setError("Network error while creating account.");
    } finally {
      setPendingAction(null);
    }
  };

  const handlePasskeySignIn = async () => {
    if (isAnyPending) return;
    setError(null);
    setPendingAction("passkey");
    try {
      const optRes = await fetch("/api/auth/passkey/login-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: isEmailValid ? email.trim() : "",
        }),
      });
      const optData = (await optRes.json()) as {
        ok?: boolean;
        challengeId?: string;
        options?: Parameters<typeof getWebAuthnPasskeyAssertion>[0];
        error?: string;
      };
      if (
        !optRes.ok ||
        !optData.ok ||
        !optData.challengeId ||
        !optData.options
      ) {
        setError(optData.error ?? "Could not start passkey sign-in.");
        return;
      }

      const credential = await getWebAuthnPasskeyAssertion(optData.options);
      const verifyRes = await fetch("/api/auth/passkey/login-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeId: optData.challengeId,
          credential,
        }),
      });
      const verifyData = (await verifyRes.json()) as {
        ok?: boolean;
        error?: string;
      };
      if (!verifyRes.ok || !verifyData.ok) {
        setError(verifyData.error ?? "Passkey authentication failed.");
        return;
      }
      finishAuthNavigation(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Passkey authentication cancelled.",
      );
    } finally {
      setPendingAction(null);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isAnyPending) return;
    setError(null);
    setPendingAction("google");
    document.cookie =
      "isp_last_auth_method=google; Path=/; Max-Age=15552000; SameSite=Lax";
    try {
      await authClient.signIn.social({
        provider: "google",
        callbackURL,
      });
    } catch {
      setError("Could not start Google sign-in.");
      setPendingAction(null);
    }
  };

  const handleEnterDemo = async (companySlug: string) => {
    setError(null);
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
        setError(data.error ?? "Unable to enter demo company.");
        setDemoLoading(null);
        return;
      }
      window.location.assign(data.redirectUrl ?? callbackURL);
    } catch {
      setError("Network error while entering demo company.");
      setDemoLoading(null);
    }
  };

  return (
    <Card className="bg-card rounded-3xl px-4 py-3 text-card-foreground shadow-dialog">
      <CardHeader className="pb-2! gap-0.5">
        <CardTitle
          render={<h1 />}
          className="text-3xl font-bold tracking-tight"
        >
          {step === "signup"
            ? "Create your account"
            : intent === "signup"
              ? "Get started"
              : "Log in"}
        </CardTitle>
        <CardDescription className="font-medium">
          {step === "code"
            ? `Enter the 6-digit code sent to ${email}`
            : step === "password"
              ? `Enter password for ${email}`
              : step === "signup"
                ? `Complete profile for ${email}`
                : "Continue to Indisoftpro"}
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {error && (
          <Alert variant="error">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {step === "email" && (
          <form onSubmit={handleSendOtp} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="signin-email">Email</Label>
              <Input
                size="lg"
                id="signin-email"
                name="email"
                type="email"
                autoComplete="username webauthn"
                placeholder="name@company.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <Button
              size="xl"
              variant="solid"
              type="submit"
              disabled={isAnyPending}
              loading={pendingAction === "email-otp"}
              className="w-full rounded-lg"
            >
              Continue with email
            </Button>

            {lastUsedMethod === "email" && (
              <span className="z-10 rounded-full pointer-events-none -mt-2 px-2 py-0.5 font-medium bg-sky-100 text-sky-800 border border-white text-2xs">
                Last used
              </span>
            )}

            <div className="relative flex items-center gap-3 px-4 py-1">
              <Separator className="flex-1" />
              <span className="text-sm font-medium text-muted-foreground">
                or
              </span>
              <Separator className="flex-1" />
            </div>

            <div className="flex flex-col items-center gap-1.5">
              <Button
                size="xl"
                variant="secondary"
                type="button"
                disabled={isAnyPending}
                loading={pendingAction === "passkey"}
                onClick={handlePasskeySignIn}
                className="w-full rounded-lg"
              >
                <UserRoundKeyIcon className="size-4" aria-hidden="true" />
                <span>Sign in with passkey</span>
              </Button>
              {lastUsedMethod === "passkey" && (
                <span className="z-10 rounded-full pointer-events-none -mt-2 px-2 py-0.5 font-medium bg-sky-100 text-sky-800 border border-white text-2xs">
                  Last used
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:has-[>:only-child]:grid-cols-1">
              <div className="flex flex-col items-center">
                <Button
                  size="xl"
                  variant="secondary"
                  type="button"
                  disabled={isAnyPending}
                  loading={pendingAction === "google"}
                  onClick={handleGoogleSignIn}
                  className="w-full rounded-lg"
                >
                  <GoogleIcon className="size-4" aria-hidden="true" />
                  <span>Sign in with Google</span>
                </Button>
                {lastUsedMethod === "google" && (
                  <span className="z-10 rounded-full pointer-events-none -mt-2 px-2 py-0.5 font-medium bg-sky-100 text-sky-800 border border-white text-2xs">
                    Last used
                  </span>
                )}
              </div>

              {appleEnabled && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isAnyPending}
                  onClick={() =>
                    setError("Apple sign-in requires deployment configuration.")
                  }
                  className="w-full"
                >
                  Apple
                </Button>
              )}

              {phoneOtpEnabled && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isAnyPending}
                  onClick={() =>
                    setError(
                      "WhatsApp/SMS OTP is running in console sink mode when enabled.",
                    )
                  }
                  className="w-full gap-2"
                >
                  <PhoneIcon className="size-4" aria-hidden="true" />
                  <span>Phone OTP</span>
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2 pt-2 text-sm text-muted-foreground">
              <span className="font-medium">
                {intent === "signup"
                  ? "Already have an account?"
                  : "New to Indisoftpro?"}
              </span>
              <Button
                type="button"
                variant="link-2"
                size="sm"
                onClick={() => {
                  setIntent((m) => (m === "login" ? "signup" : "login"));
                  setError(null);
                }}
                className="font-semibold px-0"
              >
                <span>{intent === "signup" ? "Log in" : "Get started"}</span>
                <ArrowRightIcon className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </form>
        )}

        {step === "code" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitOtp(otpCode);
            }}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label id="otp-label" htmlFor="signin-otp">
                  6-digit code
                </Label>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={() => {
                    setStep("email");
                    setError(null);
                  }}
                >
                  Change email
                </Button>
              </div>
              <OTPField
                size="lg"
                id="signin-otp"
                aria-labelledby="otp-label"
                value={otpCode}
                onValueChange={handleOtpChange}
                length={6}
                disabled={isAnyPending}
              >
                {[0, 1, 2, 3, 4, 5].map((idx) => (
                  <OTPFieldInput
                    key={idx}
                    aria-label={idx === 0 ? undefined : `Digit ${idx + 1}`}
                  />
                ))}
              </OTPField>
            </div>

            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Checkbox
                checked={rememberMe}
                onCheckedChange={(v) => setRememberMe(Boolean(v))}
              />
              <span>Keep this device signed in for 30 days</span>
            </label>

            <Button
              size="xl"
              variant="solid"
              type="submit"
              disabled={otpCode.length !== 6 || isAnyPending}
              loading={pendingAction === "verify-otp"}
              className="w-full rounded-lg"
            >
              Verify &amp; continue
            </Button>

            <div className="flex items-center justify-between text-xs">
              <Button
                type="button"
                variant="link"
                size="sm"
                disabled={cooldown > 0 || isAnyPending}
                loading={pendingAction === "resend-otp"}
                onClick={() => void handleSendOtp(undefined, "resend-otp")}
                className="gap-1 px-0"
              >
                <MailIcon className="size-4" aria-hidden="true" />
                <span>
                  {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                </span>
              </Button>

              <Button
                type="button"
                variant="link"
                size="sm"
                onClick={() => {
                  setStep("password");
                  setError(null);
                }}
                className="gap-1 px-0"
              >
                <LockIcon className="size-4" aria-hidden="true" />
                <span>Use password instead</span>
              </Button>
            </div>
          </form>
        )}

        {step === "password" && (
          <form onSubmit={handlePasswordLogin} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="signin-password">Password</Label>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={() => {
                    setStep("code");
                    setError(null);
                  }}
                >
                  Use email code instead
                </Button>
              </div>
              <Input
                size="lg"
                id="signin-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <Button
              size="xl"
              variant="solid"
              type="submit"
              disabled={!password || isAnyPending}
              loading={pendingAction === "password"}
              className="w-full rounded-lg"
            >
              Sign in
            </Button>
          </form>
        )}

        {step === "signup" && (
          <form onSubmit={handleCompleteSignup} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="signup-name">Full name</Label>
              <Input
                size="lg"
                id="signup-name"
                type="text"
                autoComplete="name"
                placeholder="Arjun Mehta"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="signup-phone">Phone (optional)</Label>
              <Input
                size="lg"
                id="signup-phone"
                type="tel"
                autoComplete="tel"
                placeholder="+91 98XXXXXXXX"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>

            <label className="flex items-start gap-2 pt-1 text-xs text-muted-foreground">
              <Checkbox
                checked={acceptTerms}
                onCheckedChange={(v) => setAcceptTerms(Boolean(v))}
              />
              <span>
                I agree to the Indisoftpro Terms of Service and Privacy Policy.
              </span>
            </label>

            <Button
              type="submit"
              size="lg"
              variant="solid"
              disabled={
                fullName.trim().length < 2 || !acceptTerms || isAnyPending
              }
              loading={pendingAction === "signup"}
              className="w-full rounded-lg"
            >
              Create account
            </Button>
          </form>
        )}

        {demoEntryEnabled && step === "email" && (
          <div className="mt-1 flex flex-col gap-2">
            <p className="text-xs font-medium text-muted-foreground">
              Local Demo Workspaces (Dev Only)
            </p>
            <Button
              type="button"
              variant="outline"
              disabled={isAnyPending}
              loading={demoLoading === "aranya-crafts"}
              onClick={() => handleEnterDemo("aranya-crafts")}
            >
              Enter Aranya Crafts (Demo Owner)
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isAnyPending}
              loading={demoLoading === "sharma-tiffin"}
              onClick={() => handleEnterDemo("sharma-tiffin")}
            >
              Enter Sharma Tiffin (Starter Demo)
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
