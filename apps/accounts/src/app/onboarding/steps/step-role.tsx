"use client";

import * as React from "react";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Kbd } from "@coridawn/ui/components/ui/kbd";
import {
  BriefcaseIcon as BriefcaseDuotoneIcon,
  BuildingsIcon as BuildingsDuotoneIcon,
  UsersThreeIcon as UsersThreeDuotoneIcon,
} from "@coridawn/ui/components/ui/icons/duotone";
import {
  ArrowRightIcon,
  BriefcaseIcon,
  BuildingsIcon,
  CheckCircleIcon,
  SparkleIcon,
  UsersThreeIcon,
} from "@coridawn/ui/components/ui/icons/fill";
import { cn } from "@coridawn/ui/lib/utils";
import type {
  OnboardingRoleIntent,
  PendingInvitationItem,
} from "@coridawn/services";

interface StepRoleProps {
  selectedRole: OnboardingRoleIntent | null;
  pendingInvitations: PendingInvitationItem[];
  onSelectRole: (role: OnboardingRoleIntent) => void;
  onContinue: (roleOverride?: OnboardingRoleIntent) => void;
  onAcceptInvitation: (invitationId: string) => Promise<void>;
  acceptingInviteId: string | null;
  inviteError: string | null;
}

const ROLE_CARDS: Array<{
  id: OnboardingRoleIntent;
  shortcut: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "business_owner",
    shortcut: "1",
    title: "Run my business",
    description:
      "Issue GST invoices, track stock & receivables, and stay GSTR-1/3B ready.",
    icon: BuildingsIcon,
  },
  {
    id: "ca_accountant",
    shortcut: "2",
    title: "Manage client books",
    description:
      "Set up client workspaces, import Tally/Busy ledgers, and export audit packs.",
    icon: BriefcaseIcon,
  },
  {
    id: "join_team",
    shortcut: "3",
    title: "Join my team's workspace",
    description:
      "Accept a pending team or external CA invitation sent to your email.",
    icon: UsersThreeIcon,
  },
];

export function StepRole({
  selectedRole,
  pendingInvitations,
  onSelectRole,
  onContinue,
  onAcceptInvitation,
  acceptingInviteId,
  inviteError,
}: StepRoleProps) {
  const effectiveRole: OnboardingRoleIntent = selectedRole ?? "business_owner";

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }
      if (e.key === "1") {
        e.preventDefault();
        onSelectRole("business_owner");
      } else if (e.key === "2") {
        e.preventDefault();
        onSelectRole("ca_accountant");
      } else if (e.key === "3") {
        e.preventDefault();
        onSelectRole("join_team");
      } else if (
        e.key === "Enter" &&
        effectiveRole !== "join_team" &&
        !(e.target instanceof HTMLButtonElement)
      ) {
        e.preventDefault();
        onContinue(effectiveRole);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [effectiveRole, onContinue, onSelectRole]);

  const HeaderIcon =
    effectiveRole === "ca_accountant"
      ? BriefcaseDuotoneIcon
      : effectiveRole === "join_team"
        ? UsersThreeDuotoneIcon
        : BuildingsDuotoneIcon;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="flex size-11 items-center justify-center rounded-2xl bg-sky-50 text-primary">
          <HeaderIcon className="size-9" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          How will you use Coridawn?
        </h1>
        <p className="text-sm text-muted-foreground">
          We&apos;ll tailor your chart of accounts, GST controls, and team setup.
        </p>
      </div>

      {pendingInvitations.length > 0 && effectiveRole !== "join_team" && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-ai-field-border bg-ai-field-bg/60 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-ai">
            <SparkleIcon className="size-4 shrink-0" aria-hidden="true" />
            <span>
              You have{" "}
              <strong>{pendingInvitations.length}</strong> pending team
              invitation{pendingInvitations.length > 1 ? "s" : ""}.
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onSelectRole("join_team")}
          >
            View invites
          </Button>
        </div>
      )}

      <div
        role="radiogroup"
        aria-label="How will you use Coridawn?"
        className="flex flex-col gap-2.5"
      >
        {ROLE_CARDS.map((card) => {
          const isSelected = effectiveRole === card.id;
          const Icon = card.icon;
          return (
            <Button
              key={card.id}
              type="button"
              variant="tertiary"
              role="radio"
              aria-checked={isSelected}
              onClick={() => {
                onSelectRole(card.id);
              }}
              className={cn(
                "h-auto w-full justify-start gap-3.5 rounded-2xl border p-4 text-left whitespace-normal transition-colors",
                isSelected
                  ? "border-primary bg-sky-50/70 ring-1 ring-primary hover:bg-sky-50"
                  : "border-border bg-card hover:border-border-strong hover:bg-surface-hover",
              )}
            >
              <span
                className={cn(
                  "flex size-10 shrink-0 items-center justify-center rounded-xl",
                  isSelected
                    ? "bg-primary text-primary-foreground"
                    : "bg-surface-secondary text-muted-foreground",
                )}
              >
                <Icon className="size-5" aria-hidden="true" />
              </span>

              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="font-semibold text-sm text-foreground">
                    {card.title}
                  </span>
                  {card.id === "join_team" && pendingInvitations.length > 0 && (
                    <Badge variant="ai-light" size="xs">
                      {pendingInvitations.length} invite
                      {pendingInvitations.length > 1 ? "s" : ""}
                    </Badge>
                  )}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground leading-relaxed">
                  {card.description}
                </span>
              </span>

              <span className="flex shrink-0 items-center gap-2">
                <Kbd>{card.shortcut}</Kbd>
                {isSelected && (
                  <CheckCircleIcon
                    className="size-5 text-primary"
                    aria-hidden="true"
                  />
                )}
              </span>
            </Button>
          );
        })}
      </div>

      {/* Inline invitations drawer when Join my team's workspace is selected */}
      {effectiveRole === "join_team" && (
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface-subdued p-4">
          {inviteError && (
            <Alert variant="error">
              <AlertDescription>{inviteError}</AlertDescription>
            </Alert>
          )}

          {pendingInvitations.length > 0 ? (
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold text-foreground">
                Pending invitations for your email
              </p>
              {pendingInvitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-sm text-foreground">
                      {inv.companyName}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Role:{" "}
                      <span className="font-medium text-foreground capitalize">
                        {inv.role.replace("_", " ")}
                      </span>
                      {inv.isExternalAccountant ? " · External CA" : ""}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    loading={acceptingInviteId === inv.id}
                    disabled={acceptingInviteId !== null}
                    onClick={() => void onAcceptInvitation(inv.id)}
                  >
                    Accept &amp; open
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-2 text-xs text-muted-foreground">
              <p className="font-medium text-foreground">
                No pending invitations found for this email yet.
              </p>
              <p>
                Ask your business owner or admin to invite your signed-in email
                from Settings → Team, or create your own workspace instead.
              </p>
              <div className="pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => onSelectRole("business_owner")}
                >
                  Set up a new business instead
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {effectiveRole !== "join_team" && (
        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-muted-foreground">
            Press <Kbd>1</Kbd> <Kbd>2</Kbd> <Kbd>3</Kbd> to choose
          </span>
          <Button
            type="button"
            size="md"
            variant="primary"
            onClick={() => onContinue(effectiveRole)}
            className="gap-2 rounded-xl px-6"
          >
            <span>Continue</span>
            <ArrowRightIcon className="size-4" aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}
