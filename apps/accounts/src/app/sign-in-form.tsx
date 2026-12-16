"use client";

import * as React from "react";
import {
  authClient,
  getWebAuthnPasskeyAssertion,
} from "@coridawn/auth/client";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/ui/card";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  OTPField,
  OTPFieldInput,
} from "@coridawn/ui/components/ui/otp-field";
import { Separator } from "@coridawn/ui/components/ui/separator";
import { GoogleIcon, PhoneIcon, XIcon } from "@coridawn/ui/components/ui/icons";
import {
  EnvelopeSimpleIcon,
  FingerprintIcon,
  InfoIcon,
  KeyIcon,
  LockKeyIcon,
  SparkleIcon,
  XCircleIcon,
} from "@coridawn/ui/components/ui/icons/fill";
import { CoridawnSquircleMark } from "@coridawn/ui/components/ui/icons/brand";
import { cn } from "@coridawn/ui/lib/utils";

type AuthStage = "email" | "passkey_prompt" | "otp" | "password" | "signup";
type AuthMethod = "email" | "google" | "passkey";
type PendingAction =
  | "identify"
  | "email-otp"
  | "verify-otp"
  | "resend-otp"
  | "password"
  | "signup"
  | "passkey"
  | "google"
  | null;

interface IdentifyResponse {
  ok?: boolean;
  exists?: boolean;
  hasPasskey?: boolean;
  hasGoogle?: boolean;
  hasPassword?: boolean;
  pendingInvitesCount?: number;
  preferredMethod?: AuthMethod;
  error?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LAST_METHOD_STORAGE_KEY = "coridawn_last_auth_method";
const TIP_DISMISSED_STORAGE_KEY = "coridawn_work_email_tip_dismissed";

function persistLastUsedMethod(method: AuthMethod): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAST_METHOD_STORAGE_KEY, method);
  } catch {
    // ignore storage errors
  }
  document.cookie = `isp_last_auth_method=${method}; Path=/; Max-Age=15552000; SameSite=Lax`;
}

export function SignInForm({
  callbackURL,
  lastUsedMethod = null,
  initialMode = "unified",
  initialEmail = "",
  googleEnabled = true,
  passkeyEnabled = true,
  demoEntryEnabled = false,
  appleEnabled = false,
  phoneOtpEnabled = false,
}: {
  callbackURL: string;
  accountsUrl?: string;
  lastUsedMethod?: string | null;
  initialMode?: "unified" | "login" | "signup";
  initialEmail?: string;
  googleEnabled?: boolean;
  passkeyEnabled?: boolean;
  demoEntryEnabled?: boolean;
  appleEnabled?: boolean;
  phoneOtpEnabled?: boolean;
}) {
  const [stage, setStage] = React.useState<AuthStage>("email");
  const [email, setEmail] = React.useState(initialEmail);
  const [tipDismissed, setTipDismissed] = React.useState(false);
  const [storedLastMethod, setStoredLastMethod] = React.useState<string | null>(
    lastUsedMethod,
  );
  const [identifyInfo, setIdentifyInfo] = React.useState<IdentifyResponse | null>(
    null,
  );
  const [otpCode, setOtpCode] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [signupToken, setSignupToken] = React.useState("");
  const [fullName, setFullName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [acceptTerms, setAcceptTerms] = React.useState(true);
  const [rememberMe, setRememberMe] = React.useState(true);
  const [cooldown, setCooldown] = React.useState(0);
  const [pendingAction, setPendingAction] = React.useState<PendingAction>(null);
  const [demoLoading, setDemoLoading] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const emailInputRef = React.useRef<HTMLInputElement>(null);
  const otpContainerRef = React.useRef<HTMLDivElement>(null);

  const isAnyPending = pendingAction !== null || demoLoading !== null;
  const isEmailValid = EMAIL_RE.test(email.trim());

  React.useEffect(() => {
    try {
      const savedMethod = window.localStorage.getItem(LAST_METHOD_STORAGE_KEY);
      if (savedMethod) {
        setStoredLastMethod(savedMethod);
      }
      if (window.localStorage.getItem(TIP_DISMISSED_STORAGE_KEY) === "1") {
        setTipDismissed(true);
      }
    } catch {
      // ignore storage access errors
    }
  }, []);

  React.useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  React.useEffect(() => {
    if (stage === "otp") {
      const firstInput = otpContainerRef.current?.querySelector("input");
      if (firstInput instanceof HTMLInputElement) {
        window.setTimeout(() => firstInput.focus(), 60);
      }
    }
  }, [stage]);

  const dismissTip = () => {
    setTipDismissed(true);
    try {
      window.localStorage.setItem(TIP_DISMISSED_STORAGE_KEY, "1");
    } catch {
      // ignore
    }
  };

  const resetToEmail = () => {
    setStage("email");
    setOtpCode("");
    setPassword("");
    setIdentifyInfo(null);
    setError(null);
    window.setTimeout(() => emailInputRef.current?.focus(), 40);
  };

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

  const sendOtpCode = React.useCallback(
    async (action: "email-otp" | "resend-otp" = "email-otp") => {
      if (!isEmailValid) return false;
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
          return false;
        }
        setOtpCode("");
        setCooldown(data.cooldownSeconds ?? 30);
        setStage("otp");
        return true;
      } catch {
        setError("Network error while sending verification code.");
        return false;
      } finally {
        setPendingAction(null);
      }
    },
    [email, isEmailValid],
  );

  const handleEmailContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEmailValid || isAnyPending) return;
    setError(null);
    setPendingAction("identify");
    try {
      const idRes = await fetch("/api/auth/identify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const idData = (await idRes.json()) as IdentifyResponse;
      if (!idRes.ok || !idData.ok) {
        setError(idData.error ?? "Could not verify email status.");
        setPendingAction(null);
        return;
      }
      setIdentifyInfo(idData);

      if (idData.hasPasskey && passkeyEnabled) {
        setStage("passkey_prompt");
        setPendingAction(null);
        return;
      }

      setPendingAction(null);
      await sendOtpCode("email-otp");
    } catch {
      setError("Network error while checking your account.");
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
        persistLastUsedMethod("email");
        setStoredLastMethod("email");
        if (data.mode === "needs_signup" && data.signupToken) {
          setSignupToken(data.signupToken);
          setStage("signup");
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

  const handleOtpPaste = (e: React.ClipboardEvent) => {
    const pasted = e.clipboardData.getData("text");
    const digits = pasted.replace(/\D+/g, "").slice(0, 6);
    if (digits.length === 6) {
      e.preventDefault();
      setOtpCode(digits);
      void submitOtp(digits);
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
      persistLastUsedMethod("email");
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
      persistLastUsedMethod("email");
      finishAuthNavigation(false);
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
      persistLastUsedMethod("passkey");
      setStoredLastMethod("passkey");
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
    persistLastUsedMethod("google");
    setStoredLastMethod("google");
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

  const headingText =
    stage === "signup"
      ? "Finish creating your account"
      : initialMode === "signup"
        ? "Create your workspace"
        : "Sign in or create your account";

  const hasSecondaryProviders =
    googleEnabled || passkeyEnabled || appleEnabled || phoneOtpEnabled;

  return (
    <Card className="rounded-3xl border-0 bg-card px-2 py-2 text-card-foreground shadow-dialog">
      <CardHeader className="items-center gap-2 pb-2 text-center">
        <CoridawnSquircleMark size="lg" className="mb-1" />
        <p className="text-xs font-medium text-muted-foreground">
          Coridawn: your AI GST &amp; accounting workspace.
        </p>
        <CardTitle
          render={<h1 />}
          className="text-2xl font-bold tracking-tight text-foreground"
        >
          {headingText}
        </CardTitle>
        {stage !== "email" && (
          <CardDescription className="text-xs text-muted-foreground">
            {stage === "otp" && `Enter the 6-digit code sent to ${email.trim()}`}
            {stage === "passkey_prompt" &&
              `Passkey ready for ${email.trim()}`}
            {stage === "password" && `Enter password for ${email.trim()}`}
            {stage === "signup" && `Set up your profile for ${email.trim()}`}
          </CardDescription>
        )}
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {error && (
          <Alert variant="error">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Email field (always visible in email/otp/passkey_prompt stages for inline transparency) */}
        {stage !== "signup" && (
          <form onSubmit={handleEmailContinue} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="signin-email" className="text-xs font-medium">
                  Work or business email
                </Label>
                {stage !== "email" && (
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    onClick={resetToEmail}
                    className="h-auto px-1.5 py-0.5 text-xs text-primary"
                  >
                    Change email
                  </Button>
                )}
              </div>

              <div className="relative flex items-center">
                <Input
                  ref={emailInputRef}
                  size="lg"
                  id="signin-email"
                  name="email"
                  type="email"
                  autoComplete="username webauthn"
                  placeholder="name@company.in"
                  value={email}
                  readOnly={stage !== "email"}
                  onChange={(e) => setEmail(e.target.value)}
                  className={cn(
                    "w-full pr-10",
                    stage !== "email" && "bg-surface-subdued text-muted-foreground",
                  )}
                  required
                />
                {stage === "email" && email.length > 0 && (
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon"
                    aria-label="Clear email"
                    onClick={() => {
                      setEmail("");
                      setError(null);
                      emailInputRef.current?.focus();
                    }}
                    className="absolute right-1.5 size-7 rounded-full text-muted-foreground hover:text-foreground"
                  >
                    <XCircleIcon className="size-4" aria-hidden="true" />
                  </Button>
                )}
              </div>

              {stage === "email" && !tipDismissed && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-sky-50 px-2.5 py-1.5 text-xs text-sky-900">
                  <span className="flex items-center gap-1.5">
                    <InfoIcon
                      className="size-3.5 shrink-0 text-sky-600"
                      aria-hidden="true"
                    />
                    <span>
                      Use your business or CA email so team invites link
                      automatically.
                    </span>
                  </span>
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon"
                    aria-label="Dismiss tip"
                    onClick={dismissTip}
                    className="size-5 shrink-0 rounded-full text-sky-700 hover:bg-sky-100"
                  >
                    <XIcon className="size-3" aria-hidden="true" />
                  </Button>
                </div>
              )}
            </div>

            {stage === "email" && (
              <div className="relative flex flex-col items-center gap-1.5">
                <Button
                  size="md"
                  variant="primary"
                  type="submit"
                  disabled={!isEmailValid || isAnyPending}
                  loading={
                    pendingAction === "identify" ||
                    pendingAction === "email-otp"
                  }
                  className="w-full rounded-lg font-medium"
                >
                  <EnvelopeSimpleIcon className="size-4" aria-hidden="true" />
                  <span>Continue with email</span>
                </Button>
                {storedLastMethod === "email" && (
                  <Badge variant="info-light" size="xs">
                    Last used
                  </Badge>
                )}
              </div>
            )}
          </form>
        )}

        {/* Inline Passkey prompt when identified user has a passkey */}
        {stage === "passkey_prompt" && (
          <div className="flex flex-col gap-3 rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 transition-[opacity,transform] duration-200 ease-standard motion-reduce:transition-none">
            <div className="flex items-start gap-2.5">
              <FingerprintIcon
                className="mt-0.5 size-5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1 text-xs">
                <p className="font-semibold text-foreground">
                  Sign in faster with your Passkey
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  Use Face ID, Touch ID, or Windows Hello for {email.trim()}.
                </p>
              </div>
            </div>

            <Button
              type="button"
              size="md"
              variant="primary"
              disabled={isAnyPending}
              loading={pendingAction === "passkey"}
              onClick={handlePasskeySignIn}
              className="w-full rounded-lg"
            >
              <KeyIcon className="size-4" aria-hidden="true" />
              <span>Sign in with passkey</span>
            </Button>

            <div className="flex items-center justify-between text-xs">
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                disabled={isAnyPending}
                loading={pendingAction === "email-otp"}
                onClick={() => void sendOtpCode("email-otp")}
                className="px-0 text-primary"
              >
                Send 6-digit email code instead
              </Button>
              {identifyInfo?.hasGoogle && googleEnabled && (
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  disabled={isAnyPending}
                  onClick={handleGoogleSignIn}
                  className="px-0 text-muted-foreground hover:text-foreground"
                >
                  Use Google
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Inline 6-digit OTP expansion */}
        {stage === "otp" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitOtp(otpCode);
            }}
            className="flex flex-col gap-3.5 rounded-xl border border-border bg-surface-subdued/60 p-3.5 transition-[opacity,transform] duration-200 ease-standard motion-reduce:transition-none"
          >
            {identifyInfo?.hasGoogle && googleEnabled && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs text-sky-900">
                <span className="truncate">
                  You previously signed in with Google.
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isAnyPending}
                  onClick={handleGoogleSignIn}
                  className="shrink-0"
                >
                  Use Google
                </Button>
              </div>
            )}

            {Boolean(identifyInfo?.pendingInvitesCount) && (
              <div className="flex items-center gap-2 rounded-lg border border-ai-field-border bg-ai-field-bg px-2.5 py-1.5 text-xs text-ai">
                <SparkleIcon className="size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {identifyInfo?.pendingInvitesCount} workspace invite(s)
                  waiting for this email.
                </span>
              </div>
            )}

            <div className="flex flex-col gap-2" ref={otpContainerRef}>
              <Label id="otp-label" htmlFor="signin-otp" className="text-xs">
                6-digit verification code
              </Label>
              <div onPaste={handleOtpPaste}>
                <OTPField
                  size="lg"
                  id="signin-otp"
                  aria-labelledby="otp-label"
                  value={otpCode}
                  onValueChange={handleOtpChange}
                  length={6}
                  disabled={isAnyPending}
                  className="justify-between"
                >
                  {[0, 1, 2, 3, 4, 5].map((idx) => (
                    <OTPFieldInput
                      key={idx}
                      aria-label={idx === 0 ? undefined : `Digit ${idx + 1}`}
                    />
                  ))}
                </OTPField>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Checkbox
                checked={rememberMe}
                onCheckedChange={(v) => setRememberMe(Boolean(v))}
              />
              <span>Keep this device signed in for 30 days</span>
            </label>

            <Button
              size="md"
              variant="primary"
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
                variant="tertiary"
                size="sm"
                disabled={cooldown > 0 || isAnyPending}
                loading={pendingAction === "resend-otp"}
                onClick={() => void sendOtpCode("resend-otp")}
                className="gap-1 px-0"
              >
                <EnvelopeSimpleIcon className="size-3.5" aria-hidden="true" />
                <span>
                  {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                </span>
              </Button>

              {identifyInfo?.hasPassword && (
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={() => {
                    setStage("password");
                    setError(null);
                  }}
                  className="gap-1 px-0"
                >
                  <LockKeyIcon className="size-3.5" aria-hidden="true" />
                  <span>Use password</span>
                </Button>
              )}
            </div>
          </form>
        )}

        {/* Password fallback stage */}
        {stage === "password" && (
          <form onSubmit={handlePasswordLogin} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="signin-password">Password</Label>
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={() => {
                    setStage("otp");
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
              size="md"
              variant="primary"
              type="submit"
              disabled={!password || isAnyPending}
              loading={pendingAction === "password"}
              className="w-full rounded-lg"
            >
              Sign in
            </Button>
          </form>
        )}

        {/* Inline profile completion for brand-new OTP accounts */}
        {stage === "signup" && (
          <form onSubmit={handleCompleteSignup} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="signup-name">Full name</Label>
              <Input
                size="lg"
                id="signup-name"
                type="text"
                autoComplete="name"
                autoFocus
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
                I agree to Coridawn&apos;s Terms of Service and Privacy Policy.
              </span>
            </label>

            <Button
              type="submit"
              size="md"
              variant="primary"
              disabled={
                fullName.trim().length < 2 || !acceptTerms || isAnyPending
              }
              loading={pendingAction === "signup"}
              className="w-full rounded-lg"
            >
              Create account &amp; continue
            </Button>
          </form>
        )}

        {/* Configured provider tile grid */}
        {stage === "email" && hasSecondaryProviders && (
          <>
            <div className="relative flex items-center gap-3 py-1">
              <Separator className="flex-1" />
              <span className="text-xs font-medium text-muted-foreground">
                or continue with
              </span>
              <Separator className="flex-1" />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:has-[>:only-child]:grid-cols-1">
              {googleEnabled && (
                <div className="flex flex-col items-center gap-1">
                  <Button
                    size="md"
                    variant="secondary"
                    type="button"
                    disabled={isAnyPending}
                    loading={pendingAction === "google"}
                    onClick={handleGoogleSignIn}
                    className="w-full rounded-lg border border-border bg-surface shadow-none hover:bg-surface-hover"
                  >
                    <GoogleIcon className="size-4" aria-hidden="true" />
                    <span>Sign in with Google</span>
                  </Button>
                  {storedLastMethod === "google" && (
                    <Badge variant="info-light" size="xs">
                      Last used
                    </Badge>
                  )}
                </div>
              )}

              {passkeyEnabled && (
                <div className="flex flex-col items-center gap-1">
                  <Button
                    size="md"
                    variant="secondary"
                    type="button"
                    disabled={isAnyPending}
                    loading={pendingAction === "passkey"}
                    onClick={handlePasskeySignIn}
                    className="w-full rounded-lg border border-border bg-surface shadow-none hover:bg-surface-hover"
                  >
                    <FingerprintIcon className="size-4" aria-hidden="true" />
                    <span>Passkey</span>
                  </Button>
                  {storedLastMethod === "passkey" && (
                    <Badge variant="info-light" size="xs">
                      Last used
                    </Badge>
                  )}
                </div>
              )}

              {appleEnabled && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isAnyPending}
                  onClick={() =>
                    setError("Apple sign-in is not enabled in this region.")
                  }
                  className="w-full rounded-lg border border-border bg-surface shadow-none"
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
                      "WhatsApp/SMS OTP is currently in preview for invited accounts.",
                    )
                  }
                  className="w-full gap-2 rounded-lg border border-border bg-surface shadow-none"
                >
                  <PhoneIcon className="size-4" aria-hidden="true" />
                  <span>Phone OTP</span>
                </Button>
              )}
            </div>
          </>
        )}

        {demoEntryEnabled && stage === "email" && (
          <div className="mt-1 flex flex-col gap-2 border-t border-border pt-3">
            <p className="text-xs font-medium text-muted-foreground">
              Local Demo Workspaces (Dev Only)
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isAnyPending}
                loading={demoLoading === "aranya-crafts"}
                onClick={() => handleEnterDemo("aranya-crafts")}
              >
                Aranya Crafts (Demo)
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isAnyPending}
                loading={demoLoading === "sharma-tiffin"}
                onClick={() => handleEnterDemo("sharma-tiffin")}
              >
                Sharma Tiffin (Starter)
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
