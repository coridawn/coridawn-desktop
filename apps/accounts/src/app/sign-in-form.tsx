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
  KeyIcon,
  LockIcon,
  MailIcon,
  PhoneIcon,
  TriangleAlertIcon,
} from "@indisoftpro/ui/components/ui/icons";

type Step = "email" | "code" | "password" | "signup";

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
  const [pending, setPending] = React.useState(false);
  const [demoLoading, setDemoLoading] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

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

  const handleSendOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!isEmailValid || pending) return;
    setError(null);
    setPending(true);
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
      setPending(false);
    }
  };

  const submitOtp = React.useCallback(
    async (codeToVerify: string) => {
      if (codeToVerify.length !== 6 || pending) return;
      setError(null);
      setPending(true);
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
        setPending(false);
      }
    },
    [email, finishAuthNavigation, pending, rememberMe],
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
    if (!isEmailValid || !password || pending) return;
    setError(null);
    setPending(true);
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
      setPending(false);
    }
  };

  const handleCompleteSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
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
      setPending(false);
    }
  };

  const handlePasskeySignIn = async () => {
    if (pending) return;
    setError(null);
    setPending(true);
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
      setPending(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    document.cookie =
      "isp_last_auth_method=google; Path=/; Max-Age=15552000; SameSite=Lax";
    await authClient.signIn.social({
      provider: "google",
      callbackURL,
    });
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
    <Card className="bg-card text-card-foreground shadow-dialog">
      <CardHeader className="gap-1">
        <CardTitle render={<h1 />} className="text-2xl tracking-tight">
          {step === "signup"
            ? "Create your account"
            : intent === "signup"
              ? "Get started"
              : "Log in"}
        </CardTitle>
        <CardDescription>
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
            <TriangleAlertIcon className="size-4" aria-hidden="true" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {step === "email" && (
          <form onSubmit={handleSendOtp} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="signin-email">Email</Label>
              <Input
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
              type="submit"
              primaryCta
              disabled={!isEmailValid || pending}
              className="w-full"
            >
              {pending ? "Sending code..." : "Continue with email"}
            </Button>

            {lastUsedMethod === "email" && (
              <div className="flex justify-center">
                <Badge variant="info-light" size="xs">
                  Last used
                </Badge>
              </div>
            )}

            <div className="relative flex items-center gap-3 py-1">
              <Separator className="flex-1" />
              <span className="text-xs text-muted-foreground">or</span>
              <Separator className="flex-1" />
            </div>

            <div className="flex flex-col items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={handlePasskeySignIn}
                className="w-full gap-2"
              >
                <KeyIcon className="size-4" aria-hidden="true" />
                <span>Sign in with passkey</span>
              </Button>
              {lastUsedMethod === "passkey" && (
                <Badge variant="info-light" size="xs">
                  Last used
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:has-[>:only-child]:grid-cols-1">
              <div className="flex flex-col items-center gap-1">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={pending}
                  onClick={handleGoogleSignIn}
                  className="w-full gap-2"
                >
                  <svg
                    aria-hidden="true"
                    className="size-4"
                    viewBox="0 0 24 24"
                  >
                    <path
                      fill="currentColor"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="currentColor"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="currentColor"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="currentColor"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  <span>Google</span>
                </Button>
                {lastUsedMethod === "google" && (
                  <Badge variant="info-light" size="xs">
                    Last used
                  </Badge>
                )}
              </div>

              {appleEnabled && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={pending}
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
                  disabled={pending}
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

            <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
              <span>
                {intent === "signup"
                  ? "Already have an account?"
                  : "New to Indisoftpro?"}
              </span>
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => {
                  setIntent((m) => (m === "login" ? "signup" : "login"));
                  setError(null);
                }}
                className="gap-1 px-0"
              >
                <span>{intent === "signup" ? "Log in" : "Get started"}</span>
                <ArrowRightIcon className="size-3.5" aria-hidden="true" />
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
                  size="xs"
                  onClick={() => {
                    setStep("email");
                    setError(null);
                  }}
                >
                  Change email
                </Button>
              </div>
              <OTPField
                id="signin-otp"
                aria-labelledby="otp-label"
                value={otpCode}
                onValueChange={handleOtpChange}
                length={6}
                disabled={pending}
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
              type="submit"
              primaryCta
              disabled={otpCode.length !== 6 || pending}
              className="w-full"
            >
              {pending ? "Verifying..." : "Verify & continue"}
            </Button>

            <div className="flex items-center justify-between text-xs">
              <Button
                type="button"
                variant="link"
                size="xs"
                disabled={cooldown > 0 || pending}
                onClick={() => void handleSendOtp()}
                className="gap-1 px-0"
              >
                <MailIcon className="size-3.5" aria-hidden="true" />
                <span>
                  {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                </span>
              </Button>

              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => {
                  setStep("password");
                  setError(null);
                }}
                className="gap-1 px-0"
              >
                <LockIcon className="size-3.5" aria-hidden="true" />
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
                  size="xs"
                  onClick={() => {
                    setStep("code");
                    setError(null);
                  }}
                >
                  Use email code instead
                </Button>
              </div>
              <Input
                id="signin-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <Button
              type="submit"
              primaryCta
              disabled={!password || pending}
              className="w-full"
            >
              {pending ? "Signing in..." : "Sign in"}
            </Button>
          </form>
        )}

        {step === "signup" && (
          <form onSubmit={handleCompleteSignup} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="signup-name">Full name</Label>
              <Input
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
              primaryCta
              disabled={fullName.trim().length < 2 || !acceptTerms || pending}
              className="w-full"
            >
              {pending ? "Creating account..." : "Create account"}
            </Button>
          </form>
        )}

        {demoEntryEnabled && step === "email" && (
          <div className="mt-1 flex flex-col gap-2 border-t border-border pt-4">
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
          </div>
        )}
      </CardContent>
    </Card>
  );
}
