"use client";

import * as React from "react";
import { createWebAuthnPasskeyCredential } from "@indisoftpro/auth/client";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/ui/card";
import { KeyIcon } from "@indisoftpro/ui/components/ui/icons";

export function EnrollPasskeyClient({ returnTo }: { returnTo: string }) {
  const [pendingAction, setPendingAction] = React.useState<
    "add" | "snooze" | null
  >(null);
  const [error, setError] = React.useState<string | null>(null);
  const isAnyPending = pendingAction !== null;

  const handleAddPasskey = async () => {
    if (isAnyPending) return;
    setError(null);
    setPendingAction("add");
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
        setError(optData.error ?? "Unable to prepare passkey setup.");
        return;
      }

      const credential = await createWebAuthnPasskeyCredential(optData.options);
      const saveRes = await fetch("/api/auth/passkey/register-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential }),
      });
      const saveData = (await saveRes.json()) as {
        ok?: boolean;
        error?: string;
      };
      if (!saveRes.ok || !saveData.ok) {
        setError(saveData.error ?? "Could not save passkey.");
        return;
      }
      window.location.assign(returnTo);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Passkey setup cancelled.");
    } finally {
      setPendingAction(null);
    }
  };

  const handleNotNow = async () => {
    if (isAnyPending) return;
    setPendingAction("snooze");
    try {
      await fetch("/api/auth/passkey/snooze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
    } catch {
      // proceed on best-effort snooze
    }
    window.location.assign(returnTo);
  };

  return (
    <Card className="bg-card text-card-foreground shadow-dialog">
      <CardHeader className="items-center gap-2 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-muted text-foreground">
          <KeyIcon className="size-6" aria-hidden="true" />
        </div>
        <CardTitle render={<h1 />} className="text-xl tracking-tight">
          Faster, safer login
        </CardTitle>
        <CardDescription>
          Log in faster with a passkey. Use your fingerprint, face, or screen
          lock — no password needed.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {error && (
          <Alert variant="error">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <Button
          type="button"
          primaryCta
          disabled={isAnyPending}
          loading={pendingAction === "add"}
          onClick={handleAddPasskey}
          className="w-full gap-2"
        >
          <KeyIcon className="size-4" aria-hidden="true" />
          <span>Add passkey</span>
        </Button>

        <Button
          type="button"
          variant="secondary"
          disabled={isAnyPending}
          loading={pendingAction === "snooze"}
          onClick={handleNotNow}
          className="w-full"
        >
          Not now
        </Button>
      </CardContent>
    </Card>
  );
}
