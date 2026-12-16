"use client";

import * as React from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import { CheckIcon, MailIcon, XIcon } from "@coridawn/ui/components/ui/icons";
import { toastManager } from "@coridawn/ui/components/ui/toast";

export interface PendingWorkspaceInvitation {
  id: string;
  token?: string;
  companyId: string;
  companyName: string;
  companyHandle: string;
  role: string;
  isExternalAccountant?: boolean;
  invitedByLabel?: string | null;
  expiresAt?: string | null;
}

export function PendingInvitationsBanner({
  invitations,
  onAccepted,
  onDeclined,
}: {
  invitations: PendingWorkspaceInvitation[];
  onAccepted?: (redirectUrl: string) => void;
  onDeclined?: (invitationId: string) => void;
}) {
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [dismissedIds, setDismissedIds] = React.useState<string[]>([]);

  const visible = React.useMemo(
    () => invitations.filter((inv) => !dismissedIds.includes(inv.id)),
    [invitations, dismissedIds],
  );

  if (visible.length === 0) return null;

  const handleAccept = async (inv: PendingWorkspaceInvitation) => {
    if (!inv.token) {
      toastManager.add({
        type: "info",
        title: "Open invitation link from email",
        description: `Use the invite email sent for ${inv.companyName} to join.`,
      });
      return;
    }
    setBusyId(inv.id);
    try {
      const res = await fetch("/api/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: inv.token }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        redirectUrl?: string;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        toastManager.add({
          type: "error",
          title: "Could not accept invitation",
          description: json.error ?? "Please try again or use your email link.",
        });
        return;
      }
      toastManager.add({
        type: "success",
        title: `Joined ${inv.companyName}`,
        description: "Opening your workspace…",
      });
      const target = json.redirectUrl ?? `/c/${inv.companyHandle}`;
      if (onAccepted) {
        onAccepted(target);
      } else {
        window.location.assign(target);
      }
    } catch {
      toastManager.add({
        type: "error",
        title: "Network error",
        description: "Unable to accept invitation right now.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDecline = (inv: PendingWorkspaceInvitation) => {
    setDismissedIds((prev) => [...prev, inv.id]);
    onDeclined?.(inv.id);
    toastManager.add({
      type: "info",
      title: "Invitation dismissed",
      description: `Declined workspace invite for ${inv.companyName}.`,
    });
  };

  return (
    <Frame className="bg-ai-field-bg/40">
      <FrameHeader className="flex-row items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-ai-field-bg text-ai">
            <MailIcon className="size-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <FrameTitle>
              Pending workspace{" "}
              {visible.length === 1 ? "invitation" : "invitations"}
            </FrameTitle>
            <FrameDescription>
              Join a company you&apos;ve been invited to collaborate on.
            </FrameDescription>
          </div>
        </div>
        <Badge variant="ai-light">{visible.length} pending</Badge>
      </FrameHeader>
      <FramePanel padding="none" className="divide-y divide-border">
        {visible.map((inv) => {
          const isBusy = busyId === inv.id;
          return (
            <div
              key={inv.id}
              data-testid={`pending-invite-${inv.id}`}
              className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-semibold text-foreground">
                    {inv.companyName}
                  </span>
                  <Badge variant="secondary" className="capitalize">
                    {inv.isExternalAccountant ? "External CA" : inv.role}
                  </Badge>
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  <span className="tabular-nums">/c/{inv.companyHandle}</span>
                  {inv.invitedByLabel ? ` · Invited by ${inv.invitedByLabel}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={isBusy}
                  disabled={busyId !== null}
                  onClick={() => void handleAccept(inv)}
                >
                  <CheckIcon className="size-3.5" aria-hidden="true" />
                  <span>Accept</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={busyId !== null}
                  onClick={() => handleDecline(inv)}
                >
                  <XIcon className="size-3.5" aria-hidden="true" />
                  <span>Decline</span>
                </Button>
              </div>
            </div>
          );
        })}
      </FramePanel>
    </Frame>
  );
}
