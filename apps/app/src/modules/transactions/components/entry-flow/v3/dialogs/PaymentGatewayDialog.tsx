"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@indisoftpro/ui/components/ui/dialog";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  CreditCardIcon,
  CheckIcon,
  Loader2Icon,
  LockIcon,
  CopyIcon,
  AlertTriangleIcon,
  TerminalIcon,
} from "@indisoftpro/ui/components/ui/icons";
import type { OnlinePaymentConfig } from "../../types";
import { testCashfreeConnectionAction } from "@/app/(shell)/vouchers/flow-actions";

export interface PaymentGatewayDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: OnlinePaymentConfig;
  onConfigUpdated: (updated: OnlinePaymentConfig) => void;
}

export function PaymentGatewayDialog({
  open,
  onOpenChange,
  config,
  onConfigUpdated,
}: PaymentGatewayDialogProps) {
  const [appId, setAppId] = React.useState(config.cashfreeAppId || "");
  const [secretKey, setSecretKey] = React.useState("");
  const [environment, setEnvironment] = React.useState<"sandbox" | "production">(
    config.environment || "sandbox",
  );
  const [verifiedStatus, setVerifiedStatus] = React.useState<
    "not_connected" | "sandbox_verified" | "live_verified"
  >("not_connected");
  const [verifiedAt, setVerifiedAt] = React.useState<string | null>(null);

  const [isTesting, setIsTesting] = React.useState(false);
  const [testResult, setTestResult] = React.useState<{ ok: boolean; message: string } | null>(
    null,
  );
  const [isSaving, setIsSaving] = React.useState(false);
  const [copiedWebhook, setCopiedWebhook] = React.useState(false);
  const [copiedTunnel, setCopiedTunnel] = React.useState(false);

  const webhookUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/vouchers/webhook/cashfree`
      : "https://app.indisoftpro.com/api/vouchers/webhook/cashfree";

  const isLocalhost =
    webhookUrl.includes("localhost") || webhookUrl.includes("127.0.0.1");

  React.useEffect(() => {
    if (open) {
      setAppId(config.cashfreeAppId || "");
      setSecretKey("");
      setEnvironment(config.environment || "sandbox");
      setTestResult(null);
      // Status is NEVER 'active' or 'live' by default without verification
      setVerifiedStatus("not_connected");
      setVerifiedAt(null);
    }
  }, [open, config]);

  const isAppIdEmail = appId.includes("@");

  const handleTestConnection = async () => {
    if (!appId || !secretKey) {
      setTestResult({
        ok: false,
        message: "Please enter both your Cashfree App ID and Secret Key to verify.",
      });
      return;
    }

    if (isAppIdEmail) {
      setTestResult({
        ok: false,
        message: "App ID cannot be an email address. Use your Cashfree Client ID.",
      });
      return;
    }

    setIsTesting(true);
    setTestResult(null);

    try {
      const res = await testCashfreeConnectionAction({
        appId: appId.trim(),
        secretKey: secretKey.trim(),
        environment,
      });

      if (res.ok) {
        setTestResult({ ok: true, message: res.data.message });
        setVerifiedStatus(
          environment === "production" ? "live_verified" : "sandbox_verified",
        );
        setVerifiedAt(res.data.timestamp);
      } else {
        setTestResult({ ok: false, message: res.error });
        setVerifiedStatus("not_connected");
        setVerifiedAt(null);
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : "Connection test failed. Verify network and keys.",
      });
      setVerifiedStatus("not_connected");
      setVerifiedAt(null);
    } finally {
      setIsTesting(false);
    }
  };

  const handleCopyWebhook = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    }
  };

  const handleCopyTunnel = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText("cloudflared tunnel --url http://localhost:3000");
      setCopiedTunnel(true);
      setTimeout(() => setCopiedTunnel(false), 2000);
    }
  };

  const handleSave = () => {
    setIsSaving(true);
    try {
      const isVerified =
        verifiedStatus === "sandbox_verified" ||
        verifiedStatus === "live_verified";

      const updated: OnlinePaymentConfig = {
        ...config,
        cashfreeConfigured: Boolean(appId && isVerified),
        cashfreeAppId: appId.trim(),
        environment,
        enabled: Boolean(appId && isVerified),
      };
      onConfigUpdated(updated);
      onOpenChange(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl p-6">
        <DialogHeader className="pr-10">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="flex size-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                <CreditCardIcon className="size-4.5" />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold">
                  Cashfree Payment Gateway (BYO Keys)
                </DialogTitle>
                <p className="text-[11px] text-muted-foreground">
                  Direct merchant collections via UPI, Credit/Debit cards &amp; Netbanking
                </p>
              </div>
            </div>

            {/* Honest verification status badge */}
            <Badge
              variant={
                verifiedStatus === "live_verified"
                  ? "default"
                  : verifiedStatus === "sandbox_verified"
                  ? "secondary"
                  : "outline"
              }
              className="shrink-0 text-[11px] px-2 py-0.5"
            >
              {verifiedStatus === "live_verified"
                ? `Live verified · ${new Date(verifiedAt!).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                : verifiedStatus === "sandbox_verified"
                ? `Sandbox verified · ${new Date(verifiedAt!).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                : "Not connected"}
            </Badge>
          </div>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-3 text-xs">
          {/* Regulatory Trust Callout */}
          <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200/80 bg-emerald-50/50 p-3 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/20 dark:text-emerald-300">
            <LockIcon className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
            <div className="text-[11px] leading-relaxed">
              <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                Direct Merchant Settlement (RBI DPSS.CO.PD.No.1810)
              </p>
              <p className="mt-0.5 text-emerald-800/80 dark:text-emerald-400/90">
                Customer funds flow directly into your verified bank account. Indisoftpro charges 0% platform fee and never pools merchant funds.
              </p>
            </div>
          </div>

          {/* Environment Selection */}
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs font-medium">Gateway Environment</Label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEnvironment("sandbox");
                  setVerifiedStatus("not_connected");
                  setTestResult(null);
                }}
                className={`h-auto p-2.5 flex flex-col items-start text-left whitespace-normal rounded-lg border transition-colors ${
                  environment === "sandbox"
                    ? "border-blue-600 bg-blue-50/40 text-blue-950 dark:border-blue-500 dark:bg-blue-950/20 dark:text-blue-200 font-medium"
                    : "border-slate-200 hover:bg-slate-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50 text-zinc-600 dark:text-zinc-400"
                }`}
              >
                <span className="text-xs font-semibold">Sandbox (Test Mode)</span>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Test UPI &amp; mock payments without real money
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEnvironment("production");
                  setVerifiedStatus("not_connected");
                  setTestResult(null);
                }}
                className={`h-auto p-2.5 flex flex-col items-start text-left whitespace-normal rounded-lg border transition-colors ${
                  environment === "production"
                    ? "border-blue-600 bg-blue-50/40 text-blue-950 dark:border-blue-500 dark:bg-blue-950/20 dark:text-blue-200 font-medium"
                    : "border-slate-200 hover:bg-slate-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50 text-zinc-600 dark:text-zinc-400"
                }`}
              >
                <span className="text-xs font-semibold">Production (Live Collections)</span>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Live merchant payments from real customers
                </span>
              </Button>
            </div>
          </div>

          {/* Credentials Inputs */}
          <div className="grid grid-cols-1 gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="cf_merchant_appid" className="text-xs font-medium">
                Cashfree App ID (Client ID)
              </Label>
              <Input
                id="cf_merchant_appid"
                name="cf_merchant_appid"
                type="text"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                value={appId}
                onChange={(e) => {
                  setAppId(e.target.value.trim());
                  setVerifiedStatus("not_connected");
                  setTestResult(null);
                }}
                placeholder="e.g. CF123456... or TEST..."
                className={`h-8.5 text-xs tabular-nums ${isAppIdEmail ? "border-rose-500 focus-visible:ring-rose-500" : ""}`}
              />
              {isAppIdEmail && (
                <p className="text-[11px] text-rose-600 font-medium mt-0.5">
                  ⚠️ App ID cannot be an email address. Enter your Cashfree Client ID from the Cashfree Merchant Dashboard.
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <Label htmlFor="cf_merchant_secret" className="text-xs font-medium">
                Cashfree Secret Key
              </Label>
              <Input
                id="cf_merchant_secret"
                name="cf_merchant_secret"
                type="password"
                autoComplete="new-password"
                autoCorrect="off"
                spellCheck={false}
                value={secretKey}
                onChange={(e) => {
                  setSecretKey(e.target.value.trim());
                  setVerifiedStatus("not_connected");
                  setTestResult(null);
                }}
                placeholder="Paste your secret key (never shared or logged)"
                className="h-8.5 text-xs tabular-nums"
              />
            </div>
          </div>

          {/* Test Connection Button & Status */}
          <div className="flex items-center justify-between rounded-lg bg-slate-50 p-3 border border-slate-200/80 dark:bg-zinc-800/60 dark:border-zinc-700/80">
            <div className="flex flex-col gap-1 w-full">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={handleTestConnection}
                  disabled={isTesting || !appId || !secretKey || isAppIdEmail}
                  className="h-7 text-xs font-medium"
                >
                  {isTesting ? (
                    <>
                      <Loader2Icon className="size-3 animate-spin mr-1" />
                      Testing credentials...
                    </>
                  ) : (
                    "Test Connection"
                  )}
                </Button>
                {testResult && (
                  <span
                    className={`text-[11px] font-medium ${
                      testResult.ok
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {testResult.message}
                  </span>
                )}
              </div>
              <p className="text-[10px] text-muted-foreground">
                Performs an authenticated ping to the Cashfree {environment} endpoint to verify your API credentials.
              </p>
            </div>
          </div>

          {/* Webhook Configuration & Localhost Warning */}
          <div className="rounded-lg border border-slate-200/90 p-3 dark:border-zinc-800 space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Webhook Notification URL
              </Label>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={handleCopyWebhook}
                className="h-6 text-[11px] gap-1"
              >
                {copiedWebhook ? (
                  <>
                    <CheckIcon className="size-3 text-emerald-600" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <CopyIcon className="size-3" />
                    <span>Copy URL</span>
                  </>
                )}
              </Button>
            </div>
            <p className="text-[11px] text-zinc-500">
              Register this URL in Cashfree Merchant Dashboard &gt; Developers &gt; Webhooks for automated invoice reconciliation.
            </p>
            <div className="rounded bg-slate-100/80 px-2 py-1.5 text-[11px] text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 tabular-nums break-all select-all">
              {webhookUrl}
            </div>

            {/* Localhost Warning Callout */}
            {isLocalhost && (
              <div className="rounded-md border border-amber-300/80 bg-amber-50/70 p-2.5 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-200">
                <div className="flex items-center gap-1.5 font-semibold text-xs text-amber-900 dark:text-amber-300">
                  <AlertTriangleIcon className="size-3.5 shrink-0 text-amber-600" />
                  <span>Cashfree can&apos;t reach localhost</span>
                </div>
                <p className="mt-1 text-[11px] text-amber-800/90 dark:text-amber-400">
                  Use a tunnel (cloudflared / ngrok) or deploy to test live webhooks:
                </p>
                <div className="mt-1.5 flex items-center justify-between gap-2 rounded bg-amber-100/70 px-2 py-1 text-[11px] tabular-nums text-amber-950 dark:bg-amber-900/40 dark:text-amber-200">
                  <span className="truncate">cloudflared tunnel --url http://localhost:3000</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={handleCopyTunnel}
                    className="h-6 shrink-0 text-amber-700 hover:text-amber-900 dark:text-amber-300 text-[10px] font-sans font-medium flex items-center gap-1 px-1.5"
                  >
                    {copiedTunnel ? <CheckIcon className="size-3" /> : <TerminalIcon className="size-3" />}
                    <span>{copiedTunnel ? "Copied" : "Copy"}</span>
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0 pt-2 border-t border-border/80">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSave}
            disabled={isSaving || isAppIdEmail}
            className="gap-1.5"
          >
            {isSaving ? (
              <Loader2Icon className="size-3.5 animate-spin" />
            ) : (
              <CheckIcon className="size-3.5" />
            )}
            <span>Save Credentials</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
