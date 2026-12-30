"use client";

import * as React from "react";
import Image from "next/image";
import {
  broadcastLogout,
  createWebAuthnPasskeyCredential,
} from "@coridawn/auth/client";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@coridawn/ui/components/ui/avatar";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/ui/card";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Separator } from "@coridawn/ui/components/ui/separator";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  CircleDashedIcon,
  DownloadIcon,
  HelpCircleIcon,
  KeyIcon,
  LockIcon,
  LogOutIcon,
  MailIcon,
  QrCodeIcon,
  TrashIcon,
  UsersIcon,
  WalletIcon,
} from "@coridawn/ui/components/ui/icons";
import { AuthSessionSyncGuard } from "@/components/auth-session-sync-guard";

export interface AccountSecuritySnapshot {
  user: {
    id: string;
    name: string | null;
    email: string;
    emailVerified: boolean;
    image: string | null;
    phone: string | null;
    preferredLanguage: string;
    numberFormat: string;
    timezone: string;
    defaultCompanyId: string | null;
    recoveryEmail: string | null;
    recoveryEmailVerified: boolean;
    hasPassword: boolean;
    passwordChangedAt: string | null;
    totpEnabled: boolean;
    deletionRequestedAt: string | null;
    deletionCoolingOffEndsAt: string | null;
    autoOpenSingleCompany?: boolean;
  };
  passkeys: Array<{
    id: string;
    name: string;
    deviceType: string;
    backedUp: boolean;
    createdAt: string;
    lastUsedAt: string | null;
  }>;
  socialProviders: Array<{
    id: string;
    providerId: string;
    createdAt: string;
  }>;
  devices: Array<{
    id: string;
    isCurrent: boolean;
    deviceName: string;
    ipAddress: string;
    locationHint: string;
    lastLoginAt: string;
  }>;
  companies: Array<{
    id: string;
    name: string;
  }>;
  recentEvents: Array<{
    id: string;
    eventType: string;
    ipAddress: string | null;
    createdAt: string;
  }>;
}

const TIMEZONES = [
  {
    value: "Asia/Kolkata",
    label: "(GMT+05:30) Chennai, Kolkata, Mumbai, New Delhi",
  },
  { value: "Asia/Dubai", label: "(GMT+04:00) Dubai, Abu Dhabi" },
  { value: "Asia/Singapore", label: "(GMT+08:00) Singapore" },
  { value: "UTC", label: "(GMT+00:00) UTC" },
];

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function AccountSecurityClient({
  initialData,
  appUrl,
  accountsUrl,
}: {
  initialData: AccountSecuritySnapshot;
  appUrl: string;
  accountsUrl: string;
}) {
  const [data, setData] = React.useState(initialData);
  const [checklistExpanded, setChecklistExpanded] = React.useState(true);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  // Dialog states
  const [manageOpen, setManageOpen] = React.useState(false);
  const [profileName, setProfileName] = React.useState(
    initialData.user.name ?? "",
  );
  const [passwordOpen, setPasswordOpen] = React.useState(false);
  const [newPassword, setNewPassword] = React.useState("");
  const [recoveryOpen, setRecoveryOpen] = React.useState(false);
  const [recoveryEmail, setRecoveryEmail] = React.useState(
    initialData.user.recoveryEmail ?? "",
  );
  const [totpOpen, setTotpOpen] = React.useState(false);
  const [totpEnrollment, setTotpEnrollment] = React.useState<{
    secret: string;
    qrDataUrl: string;
  } | null>(null);
  const [showTotpSecret, setShowTotpSecret] = React.useState(false);
  const [totpCode, setTotpCode] = React.useState("");
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  // Step-up re-authentication state
  const [stepUpOpen, setStepUpOpen] = React.useState(false);
  const [stepUpPassword, setStepUpPassword] = React.useState("");
  const [stepUpOtp, setStepUpOtp] = React.useState("");
  const [stepUpSent, setStepUpSent] = React.useState(false);
  const [pendingRetryAction, setPendingRetryAction] = React.useState<
    (() => Promise<void>) | null
  >(null);

  const initials = (data.user.name || data.user.email || "U")
    .split(/\s+/)
    .map((p) => p.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const callAccountAction = React.useCallback(
    async (
      payload: Record<string, unknown>,
      onSuccess?: (json: Record<string, unknown>) => void,
    ) => {
      setErrorMessage(null);
      setStatusMessage(null);
      setPending(true);
      try {
        const res = await fetch("/api/account", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          code?: string;
          error?: string;
          data?: AccountSecuritySnapshot;
          signedOutCurrent?: boolean;
          [k: string]: unknown;
        };

        if (res.status === 428 && json.code === "STEP_UP_REQUIRED") {
          setPendingRetryAction(
            () => async () => callAccountAction(payload, onSuccess),
          );
          setStepUpOpen(true);
          return;
        }

        if (!res.ok || !json.ok) {
          setErrorMessage(json.error ?? "Action could not be completed.");
          return;
        }

        if (json.signedOutCurrent) {
          broadcastLogout();
          window.location.replace(`${accountsUrl}/sign-in`);
          return;
        }

        if (json.data) {
          setData(json.data);
        }
        onSuccess?.(json);
      } catch {
        setErrorMessage("Network error while updating account settings.");
      } finally {
        setPending(false);
      }
    },
    [accountsUrl],
  );

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
    } catch {
      // continue cleanup
    }
    broadcastLogout();
    window.location.replace(`${accountsUrl}/sign-in`);
  };

  const handleAddPasskey = async () => {
    setErrorMessage(null);
    setPending(true);
    try {
      const optRes = await fetch("/api/auth/passkey/register-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const optData = (await optRes.json()) as {
        ok?: boolean;
        options?: Parameters<typeof createWebAuthnPasskeyCredential>[0];
        error?: string;
      };
      if (!optRes.ok || !optData.ok || !optData.options) {
        setErrorMessage(
          optData.error ?? "Unable to prepare passkey registration.",
        );
        return;
      }
      const cred = await createWebAuthnPasskeyCredential(optData.options);
      const saveRes = await fetch("/api/auth/passkey/register-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential: cred }),
      });
      const saveData = (await saveRes.json()) as {
        ok?: boolean;
        error?: string;
      };
      if (!saveRes.ok || !saveData.ok) {
        setErrorMessage(saveData.error ?? "Failed to verify new passkey.");
        return;
      }
      const refreshRes = await fetch("/api/account", { cache: "no-store" });
      const refreshed = (await refreshRes.json()) as {
        ok?: boolean;
        data?: AccountSecuritySnapshot;
      };
      if (refreshed.ok && refreshed.data) setData(refreshed.data);
      setStatusMessage("Passkey added to your account.");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Passkey setup cancelled.",
      );
    } finally {
      setPending(false);
    }
  };

  const handleBeginTotpSetup = () => {
    setTotpEnrollment(null);
    setShowTotpSecret(false);
    setTotpCode("");
    setTotpOpen(true);
    void callAccountAction({ action: "begin_totp" }, (json) => {
      const totp = json.totp;
      if (!totp || typeof totp !== "object") {
        setErrorMessage("Could not prepare authenticator setup.");
        return;
      }
      const setup = totp as { secret?: unknown; qrDataUrl?: unknown };
      if (
        typeof setup.secret !== "string" ||
        typeof setup.qrDataUrl !== "string"
      ) {
        setErrorMessage("Could not prepare authenticator setup.");
        return;
      }
      setTotpEnrollment({
        secret: setup.secret,
        qrDataUrl: setup.qrDataUrl,
      });
    });
  };

  const handleSendStepUpOtp = async () => {
    setErrorMessage(null);
    const res = await fetch("/api/auth/email-otp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: data.user.email, purpose: "step_up" }),
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !json.ok) {
      setErrorMessage(json.error ?? "Could not send verification code.");
      return;
    }
    setStepUpSent(true);
  };

  const handleVerifyStepUp = async (e: React.FormEvent) => {
    e.preventDefault();
    await callAccountAction(
      {
        action: "verify_step_up",
        ...(stepUpPassword ? { password: stepUpPassword } : {}),
        ...(stepUpOtp ? { otpCode: stepUpOtp } : {}),
      },
      () => {
        setStepUpOpen(false);
        setStepUpPassword("");
        setStepUpOtp("");
        setStepUpSent(false);
        const retry = pendingRetryAction;
        setPendingRetryAction(null);
        if (retry) void retry();
      },
    );
  };

  const handleExportPersonalData = async () => {
    await callAccountAction({ action: "export_data" }, (json) => {
      const blob = new Blob(
        [JSON.stringify(json.exportBundle ?? {}, null, 2)],
        { type: "application/json" },
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "coridawn-account-export.json";
      a.click();
      URL.revokeObjectURL(url);
      setStatusMessage("Account personal data exported.");
    });
  };

  const hasPasskey = data.passkeys.length > 0;
  const hasRecovery = Boolean(data.user.recoveryEmail);
  const hasTotp = data.user.totpEnabled;
  const securityChecksCompleted =
    Number(hasPasskey) + Number(hasRecovery) + Number(hasTotp);
  const lowSecurity = securityChecksCompleted < 2;

  const googleProvider = data.socialProviders.find(
    (p) => p.providerId === "google",
  );

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <AuthSessionSyncGuard signInUrl={`${accountsUrl}/sign-in`} />

      {/* Top Account Header */}
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <a
              href={appUrl}
              className="flex items-center gap-2 text-sm font-semibold text-foreground"
            >
              <div className="flex size-7 items-center justify-center rounded-lg bg-brand text-brand-foreground">
                <WalletIcon
                  className="size-4 text-brand-foreground"
                  aria-hidden="true"
                />
              </div>
              <span>Coridawn</span>
            </a>
            <Button
              variant="tertiary"
              size="sm"
              render={<a href={appUrl} />}
              className="gap-1.5 text-muted-foreground"
            >
              <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
              <span>Back to workspace</span>
            </Button>
          </div>

          <Popover>
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  className="gap-2 rounded-full"
                />
              }
            >
              <Avatar className="size-6">
                {data.user.image && (
                  <AvatarImage src={data.user.image} alt="" />
                )}
                <AvatarFallback className="text-xs font-medium">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <span className="hidden text-sm font-medium sm:inline">
                {data.user.name || data.user.email}
              </span>
              <ChevronDownIcon className="size-3.5 text-muted-foreground" />
            </PopoverTrigger>
            <PopoverContent align="end" className="w-56 p-1.5">
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                className="w-full justify-start gap-2"
                render={<a href={`${accountsUrl}/sign-in`} />}
              >
                <UsersIcon className="size-4 text-muted-foreground" />
                <span>Switch account</span>
              </Button>
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={handleLogout}
                className="w-full justify-start gap-2"
              >
                <LogOutIcon className="size-4 text-muted-foreground" />
                <span>Log out</span>
              </Button>
              <Separator className="my-1" />
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                className="w-full justify-start gap-2"
                render={<a href={appUrl} />}
              >
                <HelpCircleIcon className="size-4 text-muted-foreground" />
                <span>Coridawn help center</span>
              </Button>
            </PopoverContent>
          </Popover>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Account and security
        </h1>
        <p className="text-sm text-muted-foreground">
          Passkeys protect sign-in, while authenticator codes can confirm
          sensitive account actions. These settings are personal; each company
          can set its own security recommendation.
        </p>

        {statusMessage && (
          <Alert variant="success">
            <AlertDescription>{statusMessage}</AlertDescription>
          </Alert>
        )}

        {errorMessage && (
          <Alert variant="error">
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}

        {/* Strengthen your account security card */}
        <Card className="bg-card">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              Strengthen your account security
            </CardTitle>
            <CardAction>
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                aria-label="Toggle security checklist"
                onClick={() => setChecklistExpanded((v) => !v)}
              >
                {checklistExpanded ? (
                  <ChevronUpIcon className="size-4" />
                ) : (
                  <ChevronDownIcon className="size-4" />
                )}
              </Button>
            </CardAction>
          </CardHeader>
          {checklistExpanded && (
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={handleAddPasskey}
                  className="justify-start gap-2.5 px-1 font-normal"
                >
                  {hasPasskey ? (
                    <CheckCircleIcon className="size-4 shrink-0 text-success" />
                  ) : (
                    <CircleDashedIcon className="size-4 shrink-0 text-muted-foreground" />
                  )}
                  <span>Set up a passkey for a faster and safer login</span>
                </Button>
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={() => setRecoveryOpen(true)}
                  className="justify-start gap-2.5 px-1 font-normal"
                >
                  {hasRecovery ? (
                    <CheckCircleIcon className="size-4 shrink-0 text-success" />
                  ) : (
                    <CircleDashedIcon className="size-4 shrink-0 text-muted-foreground" />
                  )}
                  <span>
                    Add a recovery email to prevent getting locked out of your
                    account
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={handleBeginTotpSetup}
                  className="justify-start gap-2.5 px-1 font-normal"
                >
                  {hasTotp ? (
                    <CheckCircleIcon className="size-4 shrink-0 text-success" />
                  ) : (
                    <CircleDashedIcon className="size-4 shrink-0 text-muted-foreground" />
                  )}
                  <span>
                    Set up authenticator verification for sensitive actions
                  </span>
                </Button>
              </div>

              <Alert variant={lowSecurity ? "info" : "success"}>
                <AlertDescription>
                  {lowSecurity
                    ? "Your account has a basic security level. Add a passkey and recovery email to protect your companies."
                    : "Your account has multiple security methods enabled."}
                </AlertDescription>
              </Alert>
            </CardContent>
          )}
        </Card>

        {/* Account details */}
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            Account details
          </h2>
          <Card className="bg-card">
            <CardContent className="flex flex-col gap-4 pt-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Avatar className="size-10">
                    {data.user.image && (
                      <AvatarImage src={data.user.image} alt="" />
                    )}
                    <AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-foreground">
                      {data.user.name || "User"}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span>{data.user.email}</span>
                      {data.user.emailVerified && (
                        <Badge variant="success-light" size="xs">
                          Verified
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setManageOpen(true)}
                >
                  Manage
                </Button>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pref-language">Preferred language</Label>
                <Select
                  value={data.user.preferredLanguage}
                  onValueChange={(v) => {
                    if (v === "en" || v === "hi") {
                      void callAccountAction({
                        action: "update_profile",
                        preferredLanguage: v,
                      });
                    }
                  }}
                >
                  <SelectTrigger id="pref-language">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value="en">English</SelectItem>
                    <SelectItem value="hi">हिन्दी (Hindi)</SelectItem>
                  </SelectPopup>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Numbers, dates, and currency are set to{" "}
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    onClick={() =>
                      void callAccountAction({
                        action: "update_profile",
                        numberFormat:
                          data.user.numberFormat === "indian"
                            ? "international"
                            : "indian",
                      })
                    }
                    className="h-auto px-0 text-xs underline"
                  >
                    {data.user.numberFormat === "indian"
                      ? "English (India · ₹1,00,000.00)"
                      : "International (₹100,000.00)"}
                  </Button>
                  .
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pref-tz">Time zone</Label>
                <Select
                  value={data.user.timezone}
                  onValueChange={(v) => {
                    if (v) {
                      void callAccountAction({
                        action: "update_profile",
                        timezone: v,
                      });
                    }
                  }}
                >
                  <SelectTrigger id="pref-tz">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {TIMEZONES.map((tz) => (
                      <SelectItem key={tz.value} value={tz.value}>
                        {tz.label}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>

              <div className="flex items-center justify-between gap-4 border-t border-border pt-3">
                <div className="flex flex-col gap-0.5">
                  <Label htmlFor="pref-auto-open">
                    Open workspace directly when you belong to one company
                  </Label>
                  <span className="text-xs text-muted-foreground">
                    Turn off to always choose your company from the Company
                    Chooser on sign-in.
                  </span>
                </div>
                <Switch
                  id="pref-auto-open"
                  checked={data.user.autoOpenSingleCompany ?? true}
                  onCheckedChange={(v) => {
                    void callAccountAction({
                      action: "update_profile",
                      autoOpenSingleCompany: Boolean(v),
                    });
                  }}
                />
              </div>
            </CardContent>
          </Card>
        </section>

        {/* Sign-in methods */}
        <section className="flex flex-col gap-2">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-sm font-semibold text-foreground">
              Sign-in and verification methods
            </h2>
            <p className="text-xs text-muted-foreground">
              Add a passkey or authenticator app for stronger account security.
            </p>
          </div>
          <Card className="bg-card">
            <CardContent className="flex flex-col divide-y divide-border pt-2">
              <div className="flex flex-col gap-2 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <KeyIcon className="size-4 text-muted-foreground" />
                    <span className="text-sm font-medium">Passkey</span>
                    <Badge variant="info-light" size="xs">
                      Recommended
                    </Badge>
                  </div>
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    onClick={handleAddPasskey}
                    disabled={pending}
                    className="gap-1 text-muted-foreground"
                  >
                    <span>
                      {data.passkeys.length > 0 ? "Add passkey" : "Not set up"}
                    </span>
                    <ChevronRightIcon className="size-4" />
                  </Button>
                </div>
                {data.passkeys.map((pk) => (
                  <div
                    key={pk.id}
                    className="ml-6 flex items-center justify-between rounded-md bg-muted/40 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-medium text-foreground">
                        {pk.name}
                      </span>
                      <span className="ml-2 text-muted-foreground">
                        Added {formatShortDate(pk.createdAt)}
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="tertiary"
                      size="icon"
                      aria-label={`Remove passkey ${pk.name}`}
                      onClick={() =>
                        void callAccountAction({
                          action: "remove_passkey",
                          passkeyId: pk.id,
                        })
                      }
                    >
                      <TrashIcon className="size-3.5 text-muted-foreground" />
                    </Button>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 py-3">
                <div className="flex items-center gap-2.5">
                  <LockIcon className="size-4 text-muted-foreground" />
                  <span className="text-sm font-medium">Password</span>
                </div>
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={() => setPasswordOpen(true)}
                  className="gap-1.5 text-muted-foreground"
                >
                  <span>
                    {data.user.hasPassword
                      ? `Last changed ${formatShortDate(data.user.passwordChangedAt)}`
                      : "Not set up"}
                  </span>
                  <ChevronRightIcon className="size-4" />
                </Button>
              </div>

              <div className="flex items-center justify-between gap-2 py-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <div className="flex items-center gap-2.5">
                    <QrCodeIcon className="size-4 text-muted-foreground" />
                    <span className="text-sm font-medium">
                      Authenticator verification
                    </span>
                    <Badge variant="info-light">Recommended</Badge>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Confirms sensitive actions; it does not change sign-in.
                  </span>
                </div>
                {data.user.totpEnabled ? (
                  <div className="flex items-center gap-2">
                    <Badge variant="success-light" size="xs">
                      On
                    </Badge>
                    <Button
                      type="button"
                      variant="tertiary"
                      size="sm"
                      onClick={() =>
                        void callAccountAction({ action: "disable_totp" })
                      }
                    >
                      Disable
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    onClick={handleBeginTotpSetup}
                    className="gap-1.5 text-muted-foreground"
                  >
                    <span>Set up authenticator</span>
                    <ChevronRightIcon className="size-4" />
                  </Button>
                )}
              </div>

              {googleProvider && (
                <div className="flex flex-col gap-2 py-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">Other methods</span>
                    <Badge variant="success-light" size="xs">
                      On
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between rounded-md bg-muted/40 px-3 py-2">
                    <div className="flex flex-col">
                      <span className="text-sm font-medium">Google login</span>
                      <span className="text-xs text-muted-foreground">
                        Social login · Created on{" "}
                        {formatShortDate(googleProvider.createdAt)}
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="tertiary"
                      size="icon"
                      aria-label="Remove Google login"
                      onClick={() =>
                        void callAccountAction({
                          action: "unlink_social",
                          providerId: "google",
                        })
                      }
                    >
                      <TrashIcon className="size-4 text-muted-foreground" />
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        {/* Recovery methods */}
        <section className="flex flex-col gap-2">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-sm font-semibold text-foreground">
              Recovery methods
            </h2>
            <p className="text-xs text-muted-foreground">
              Use this if you have lost access to your account or sign-in
              method.
            </p>
          </div>
          <Card className="bg-card">
            <CardContent className="flex items-center justify-between pt-5">
              <div className="flex items-center gap-2.5">
                <MailIcon className="size-4 text-muted-foreground" />
                <span className="text-sm font-medium">Recovery email</span>
                <Badge variant="info-light" size="xs">
                  Recommended
                </Badge>
              </div>
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={() => setRecoveryOpen(true)}
                className="gap-1.5 text-muted-foreground"
              >
                <span>{data.user.recoveryEmail || "Not set up"}</span>
                <ChevronRightIcon className="size-4" />
              </Button>
            </CardContent>
          </Card>
        </section>

        {/* Devices */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Devices</h2>
            {data.devices.length > 1 && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  void callAccountAction({ action: "revoke_other_sessions" })
                }
              >
                Sign out all other devices
              </Button>
            )}
          </div>
          <Card className="bg-card">
            <CardContent className="flex flex-col divide-y divide-border pt-2">
              {data.devices.map((dev) => (
                <div
                  key={dev.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-foreground">
                      {dev.deviceName}
                    </span>
                    {dev.isCurrent && (
                      <Badge variant="neutral" size="xs">
                        This device
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span>
                      Last login: {formatDateTime(dev.lastLoginAt)} ·{" "}
                      {dev.locationHint}
                    </span>
                    <Button
                      type="button"
                      variant="tertiary"
                      size="icon"
                      aria-label={`Sign out ${dev.deviceName}`}
                      onClick={() =>
                        void callAccountAction({
                          action: "revoke_session",
                          sessionId: dev.id,
                        })
                      }
                    >
                      <LogOutIcon className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>

        {/* Data & Privacy */}
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            Data & privacy
          </h2>
          <Card className="bg-card">
            <CardContent className="flex flex-col gap-4 pt-5">
              {data.user.deletionRequestedAt && (
                <Alert variant="warning">
                  <AlertTitle>Account deletion scheduled</AlertTitle>
                  <AlertDescription>
                    Cooling-off period ends{" "}
                    {formatShortDate(data.user.deletionCoolingOffEndsAt)}. Sign
                    in or contact support before that date to cancel.
                  </AlertDescription>
                </Alert>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">
                    Export personal account data
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Download your profile, passkey metadata, memberships, and
                    security log (India DPDP Act aligned).
                  </span>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleExportPersonalData}
                  className="gap-1.5"
                >
                  <DownloadIcon className="size-3.5" />
                  <span>Export JSON</span>
                </Button>
              </div>
              <Separator />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium text-destructive">
                    Request account deletion
                  </span>
                  <span className="text-xs text-muted-foreground">
                    14-day cooling-off window; statutory accounting ledgers are
                    retained as required under Indian tax law.
                  </span>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  tone="critical"
                  size="sm"
                  onClick={() => setDeleteOpen(true)}
                >
                  Request deletion
                </Button>
              </div>
            </CardContent>
          </Card>
        </section>
      </main>

      {/* Manage Profile Dialog */}
      <Dialog open={manageOpen} onOpenChange={setManageOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>Manage account details</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void callAccountAction(
                { action: "update_profile", name: profileName },
                () => {
                  setManageOpen(false);
                  setStatusMessage("Account profile updated.");
                },
              );
            }}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="acct-name">Display name</Label>
              <Input
                id="acct-name"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setManageOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                Save changes
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>

      {/* Password Dialog */}
      <Dialog open={passwordOpen} onOpenChange={setPasswordOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {data.user.hasPassword ? "Change password" : "Set a password"}
            </DialogTitle>
            <DialogDescription>
              Use at least 10 characters as an optional fallback sign-in method.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void callAccountAction(
                { action: "set_password", newPassword },
                () => {
                  setPasswordOpen(false);
                  setNewPassword("");
                  setStatusMessage("Password updated.");
                },
              );
            }}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new-password">New password</Label>
              <Input
                id="new-password"
                type="password"
                minLength={10}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setPasswordOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={newPassword.length < 10 || pending}
              >
                Save password
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>

      {/* Recovery Email Dialog */}
      <Dialog open={recoveryOpen} onOpenChange={setRecoveryOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>Recovery email</DialogTitle>
            <DialogDescription>
              Add a secondary email address to regain access if locked out.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void callAccountAction(
                { action: "set_recovery_email", recoveryEmail },
                () => {
                  setRecoveryOpen(false);
                  setStatusMessage("Recovery email saved.");
                },
              );
            }}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="recovery-email-input">Recovery email</Label>
              <Input
                id="recovery-email-input"
                type="email"
                value={recoveryEmail}
                onChange={(e) => setRecoveryEmail(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setRecoveryOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                Save recovery email
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>

      {/* TOTP Dialog */}
      <Dialog open={totpOpen} onOpenChange={setTotpOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>Set up authenticator verification</DialogTitle>
            <DialogDescription>
              Use authenticator codes to confirm sensitive account actions. This
              does not add a code challenge when you sign in.
            </DialogDescription>
          </DialogHeader>
          {errorMessage && (
            <Alert variant="error" role="alert">
              <AlertDescription>{errorMessage}</AlertDescription>
              {!totpEnrollment && (
                <AlertAction>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={pending}
                    onClick={handleBeginTotpSetup}
                  >
                    Retry setup
                  </Button>
                </AlertAction>
              )}
            </Alert>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void callAccountAction(
                { action: "confirm_totp", code: totpCode },
                () => {
                  setTotpOpen(false);
                  setTotpCode("");
                  setStatusMessage("Authenticator verification enabled.");
                },
              );
            }}
            className="flex flex-col gap-4"
          >
            {totpEnrollment ? (
              <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
                <Image
                  src={totpEnrollment.qrDataUrl}
                  alt="Authenticator setup QR code"
                  width={192}
                  height={192}
                  unoptimized
                  className="size-48 bg-card p-1"
                />
                <div className="flex min-w-0 flex-col gap-2">
                  <p className="text-sm text-muted-foreground">
                    Scan with Google Authenticator, 1Password, Authy, or another
                    TOTP app.
                  </p>
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    aria-expanded={showTotpSecret}
                    aria-controls="totp-manual-key"
                    onClick={() => setShowTotpSecret((visible) => !visible)}
                    className="w-fit"
                  >
                    {showTotpSecret
                      ? "Hide manual setup key"
                      : "Can't scan? Use a setup key"}
                  </Button>
                  {showTotpSecret && (
                    <div
                      id="totp-manual-key"
                      className="flex flex-col gap-1 bg-muted p-3"
                    >
                      <span className="text-xs font-medium text-muted-foreground">
                        Enter this key in your authenticator app
                      </span>
                      <code className="break-all font-medium text-foreground">
                        {totpEnrollment.secret}
                      </code>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              !errorMessage && (
                <div
                  aria-label="Preparing authenticator setup"
                  aria-live="polite"
                  className="flex flex-col items-center gap-3 sm:flex-row sm:items-start"
                  role="status"
                >
                  <Skeleton className="size-48" />
                  <p className="text-sm text-muted-foreground">
                    Preparing your secure QR code...
                  </p>
                </div>
              )
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="totp-code-input">Six-digit code</Label>
              <Input
                id="totp-code-input"
                inputMode="numeric"
                maxLength={6}
                autoComplete="one-time-code"
                aria-describedby="totp-code-help"
                value={totpCode}
                onChange={(e) =>
                  setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                required
              />
              <p id="totp-code-help" className="text-xs text-muted-foreground">
                Enter the current code shown in your authenticator app.
              </p>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setTotpOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={pending || !totpEnrollment || totpCode.length !== 6}
              >
                Confirm and enable
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>

      {/* Account Deletion Dialog */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>Request account deletion</DialogTitle>
            <DialogDescription>
              Your personal account will enter a 14-day cooling-off period
              before deletion. Statutory company accounting records remain
              archived as required by law.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              tone="critical"
              disabled={pending}
              onClick={() =>
                void callAccountAction({ action: "request_deletion" }, () => {
                  setDeleteOpen(false);
                  setStatusMessage(
                    "Account deletion scheduled (14-day cooling-off).",
                  );
                })
              }
            >
              Confirm deletion request
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Step-up Re-authentication Dialog */}
      <Dialog open={stepUpOpen} onOpenChange={setStepUpOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm your identity</DialogTitle>
            <DialogDescription>
              Re-authenticate to complete this sensitive security change.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleVerifyStepUp} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="stepup-otp">6-digit email code</Label>
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={() => void handleSendStepUpOtp()}
                >
                  {stepUpSent ? "Code sent" : "Send code to email"}
                </Button>
              </div>
              <Input
                id="stepup-otp"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={stepUpOtp}
                onChange={(e) => setStepUpOtp(e.target.value)}
              />
            </div>
            {data.user.hasPassword && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="stepup-pwd">Or enter your password</Label>
                <Input
                  id="stepup-pwd"
                  type="password"
                  value={stepUpPassword}
                  onChange={(e) => setStepUpPassword(e.target.value)}
                />
              </div>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setStepUpOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={pending || (!stepUpOtp && !stepUpPassword)}
              >
                Verify & continue
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
