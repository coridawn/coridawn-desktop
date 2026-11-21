"use client";

import * as React from "react";
import Link from "next/link";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/ui/card";
import {
  CheckCircleIcon,
  TriangleAlertIcon,
  UsersIcon,
  WalletIcon,
} from "@indisoftpro/ui/components/ui/icons";
import type { InvitationLookupResult } from "@indisoftpro/services";

export function InviteAcceptClient({
  token,
  invitation,
  signedInEmail,
  accountsUrl,
}: {
  token: string;
  invitation: InvitationLookupResult | null;
  signedInEmail: string | null;
  accountsUrl: string;
}) {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const handleAccept = async () => {
    setError(null);
    setPending(true);
    try {
      const res = await fetch("/api/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        redirectUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Unable to accept invitation.");
        return;
      }
      window.location.assign(data.redirectUrl ?? "/");
    } catch {
      setError("Network error while accepting invitation.");
    } finally {
      setPending(false);
    }
  };

  const signInHref = `${accountsUrl}/sign-in?return_to=${encodeURIComponent(`/invite/${token}`)}`;

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-muted/30 px-4 py-12 text-foreground">
      <div className="mb-6 flex items-center gap-2.5">
        <div className="flex size-8 items-center justify-center rounded-lg bg-brand text-white">
          <WalletIcon className="size-4.5 text-white" aria-hidden="true" />
        </div>
        <span className="text-xl font-semibold tracking-tight">
          Indisoftpro
        </span>
      </div>

      <Card className="w-full max-w-md bg-card shadow-dialog">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex size-11 items-center justify-center rounded-full bg-muted">
            <UsersIcon className="size-5 text-foreground" aria-hidden="true" />
          </div>
          <CardTitle render={<h1 />} className="text-xl">
            {invitation
              ? `Join ${invitation.companyName}`
              : "Invitation unavailable"}
          </CardTitle>
          <CardDescription>
            {invitation
              ? `You were invited to join as ${invitation.isExternalAccountant ? "External CA / Accountant" : invitation.role}.`
              : "This invitation link is invalid or no longer exists."}
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {!invitation ? (
            <Button
              render={<Link href="/" />}
              variant="outline"
              className="w-full"
            >
              Go to Indisoftpro
            </Button>
          ) : invitation.revokedAt ? (
            <Alert variant="error">
              <TriangleAlertIcon className="size-4" aria-hidden="true" />
              <AlertDescription>
                This invitation was revoked by a company administrator.
              </AlertDescription>
            </Alert>
          ) : invitation.acceptedAt ? (
            <div className="flex flex-col gap-3">
              <Alert variant="success">
                <CheckCircleIcon className="size-4" aria-hidden="true" />
                <AlertTitle>Already accepted</AlertTitle>
                <AlertDescription>
                  You already accepted this invitation.
                </AlertDescription>
              </Alert>
              <Button
                render={<Link href={`/c/${invitation.companyHandle}`} />}
                className="w-full"
              >
                Open {invitation.companyName}
              </Button>
            </div>
          ) : invitation.isExpired ? (
            <Alert variant="warning">
              <TriangleAlertIcon className="size-4" aria-hidden="true" />
              <AlertDescription>
                This invitation expired after 7 days. Ask your team admin to
                send a fresh invitation.
              </AlertDescription>
            </Alert>
          ) : !signedInEmail ? (
            <div className="flex flex-col gap-3">
              <p className="text-center text-xs text-muted-foreground">
                Sign in with <strong>{invitation.email}</strong> to join{" "}
                <strong>{invitation.companyName}</strong>.
              </p>
              <Button render={<a href={signInHref} />} className="w-full">
                Sign in to accept
              </Button>
            </div>
          ) : signedInEmail.trim().toLowerCase() !==
            invitation.email.trim().toLowerCase() ? (
            <Alert variant="warning">
              <TriangleAlertIcon className="size-4" aria-hidden="true" />
              <AlertDescription>
                You are signed in as <strong>{signedInEmail}</strong>, but this
                invitation was sent to <strong>{invitation.email}</strong>. Sign
                in with the invited email to accept.
              </AlertDescription>
            </Alert>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-xs">
                <span className="text-muted-foreground">Invited role</span>
                <Badge variant="info-light" className="capitalize">
                  {invitation.isExternalAccountant
                    ? "External CA (Free seat)"
                    : invitation.role}
                </Badge>
              </div>
              {error && (
                <Alert variant="error">
                  <TriangleAlertIcon className="size-4" aria-hidden="true" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              <Button
                type="button"
                disabled={pending}
                onClick={handleAccept}
                className="w-full"
              >
                {pending
                  ? "Joining workspace..."
                  : `Accept & open ${invitation.companyName}`}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
