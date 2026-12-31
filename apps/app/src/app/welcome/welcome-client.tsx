"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { InvitationLookupResult } from "@coridawn/services";
import type { UserCompanyQuota } from "@coridawn/auth";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Card } from "@coridawn/ui/components/ui/card";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@coridawn/ui/components/ui/segmented-control";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import {
  ArrowRightIcon,
  BuildingIcon,
  SparklesIcon,
  UploadIcon,
  UserIcon,
  WalletIcon,
} from "@coridawn/ui/components/ui/icons";
import { updatePersonalProfileAction } from "@/modules/settings/account-actions";

interface ExistingCompanyItem {
  id: string;
  handle: string;
  legalName: string;
  tradeName: string | null;
  isDemo: boolean;
}

interface WelcomeClientProps {
  userName: string;
  userEmail: string;
  initialPersona: "founder" | "accountant";
  quota: UserCompanyQuota;
  pendingInvites: InvitationLookupResult[];
  existingCompanies: ExistingCompanyItem[];
  demoAllowed: boolean;
}

export function WelcomeClient({
  userName,
  userEmail,
  initialPersona,
  quota,
  pendingInvites,
  existingCompanies,
  demoAllowed,
}: WelcomeClientProps) {
  const router = useRouter();
  const [persona, setPersona] = useState<"founder" | "accountant">(
    initialPersona,
  );
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [enteringDemo, setEnteringDemo] = useState(false);
  const [savingPersona, startPersonaTransition] = useTransition();

  function selectPersona(next: "founder" | "accountant") {
    if (next === persona) return;
    setPersona(next);
    startPersonaTransition(async () => {
      const res = await updatePersonalProfileAction({
        accountPersona: next,
        defaultMode: next === "accountant" ? "ca_pro" : "founder",
      });
      if (!res.ok) {
        toastManager.add({ title: res.error, type: "error" });
      }
    });
  }

  async function acceptInvite(invitationId: string) {
    setAcceptingId(invitationId);
    try {
      const res = await fetch("/api/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitationId }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        redirectUrl?: string;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.redirectUrl) {
        toastManager.add({
          title: json.error ?? "Could not accept invitation.",
          type: "error",
        });
        return;
      }
      toastManager.add({ title: "Invitation accepted", type: "success" });
      router.push(json.redirectUrl);
    } catch {
      toastManager.add({
        title: "Network error accepting invitation.",
        type: "error",
      });
    } finally {
      setAcceptingId(null);
    }
  }

  async function enterSampleCompany() {
    setEnteringDemo(true);
    try {
      const res = await fetch("/api/demo/enter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        redirectTo?: string;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.redirectTo) {
        toastManager.add({
          title: json.error ?? "Could not open sample company.",
          type: "error",
        });
        return;
      }
      router.push(json.redirectTo);
    } catch {
      toastManager.add({
        title: "Could not reach sample workspace.",
        type: "error",
      });
    } finally {
      setEnteringDemo(false);
    }
  }

  const realCompanies = existingCompanies.filter((c) => !c.isDemo);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-10 px-6 py-12">
      {/* Calm Header with Soft Chalkhill Wash */}
      <header className="flex flex-col gap-6 rounded-3xl bg-surface-subdued p-7 md:p-9">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Badge variant="info-light">Coridawn</Badge>
            <span className="text-xs text-muted-foreground">{userEmail}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              render={<Link href="/settings/account" />}
              variant="tertiary"
              shape="pill"
              size="sm"
              className="gap-1.5"
            >
              <UserIcon className="size-3.5" aria-hidden="true" />
              <span>Account profile</span>
            </Button>
            <Button
              render={<Link href="/billing" />}
              variant="secondary"
              shape="pill"
              size="sm"
              className="gap-1.5"
            >
              <WalletIcon className="size-3.5" aria-hidden="true" />
              <span>Billing &amp; plans</span>
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground md:text-4xl">
            Welcome, {userName}
          </h1>
          <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
            Set up your first GST-ready business, migrate TallyPrime or Excel
            books, or explore realistic sample data with zero quota impact.
          </p>
        </div>

        {/* Refined Segmented Role Switcher */}
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl size="lg" aria-label="Workspace role">
            <SegmentedControlItem
              data-checked={persona === "founder" ? "" : undefined}
              aria-pressed={persona === "founder"}
              onClick={() => selectPersona("founder")}
            >
              Business Owner
            </SegmentedControlItem>
            <SegmentedControlItem
              data-checked={persona === "accountant" ? "" : undefined}
              aria-pressed={persona === "accountant"}
              onClick={() => selectPersona("accountant")}
            >
              CA / CMA Practice
            </SegmentedControlItem>
          </SegmentedControl>
          {savingPersona ? (
            <span className="text-xs text-muted-foreground">Saving...</span>
          ) : (
            <span className="text-xs text-muted-foreground">
              {persona === "founder"
                ? "Plain-English billing & GST workflows"
                : "Starts in Accountant view with full double-entry controls"}
            </span>
          )}
        </div>
      </header>

      {/* Pending Invitations */}
      {pendingInvites.length > 0 && (
        <section
          aria-labelledby="pending-invites-heading"
          className="flex flex-col gap-3"
        >
          <div className="flex items-center gap-2">
            <h2
              id="pending-invites-heading"
              className="text-sm font-semibold text-foreground"
            >
              Pending invitations
            </h2>
            <Badge variant="success-light">{pendingInvites.length}</Badge>
          </div>
          <div className="flex flex-col gap-3">
            {pendingInvites.map((invite) => (
              <Card
                key={invite.id}
                className="flex flex-col items-start justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-semibold text-foreground">
                    {invite.companyName}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Invited as{" "}
                    <span className="font-medium capitalize text-foreground">
                      {invite.role.replace("_", " ")}
                    </span>
                  </span>
                </div>
                <Button
                  variant="primary"
                  shape="pill"
                  size="sm"
                  disabled={acceptingId === invite.id}
                  onClick={() => acceptInvite(invite.id)}
                >
                  {acceptingId === invite.id ? "Joining..." : "Accept & open"}
                </Button>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Three Balanced Launch Cards */}
      <section aria-labelledby="launch-heading" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="launch-heading"
            className="text-sm font-semibold text-foreground"
          >
            Get started
          </h2>
          <span className="text-xs tabular-nums text-muted-foreground">
            {quota.ownedCount} of {quota.maxCompanies} company slot
            {quota.maxCompanies === 1 ? "" : "s"} used ({quota.planLabel})
          </span>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <Card className="cd-plan-card flex flex-col justify-between gap-8 rounded-3xl p-7">
            <div className="flex flex-col gap-4">
              <div className="flex size-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <BuildingIcon className="size-5" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-1.5">
                <h3 className="text-lg font-semibold tracking-tight text-foreground">
                  Set up my business
                </h3>
                <p className="text-sm text-muted-foreground">
                  3-step setup with optional GSTIN auto-fill and ready ledgers.
                </p>
              </div>
            </div>
            <Button
              render={<Link href="/companies/new" />}
              variant="primary"
              shape="pill"
              inlineSize="fill"
              className="cd-btn-tactile-pill h-11 gap-1.5"
            >
              <span>Create company</span>
              <ArrowRightIcon className="size-4" aria-hidden="true" />
            </Button>
          </Card>

          <Card className="cd-plan-card flex flex-col justify-between gap-8 rounded-3xl p-7">
            <div className="flex flex-col gap-4">
              <div className="flex size-11 items-center justify-center rounded-2xl bg-surface-subdued text-foreground">
                <UploadIcon className="size-5" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-1.5">
                <h3 className="text-lg font-semibold tracking-tight text-foreground">
                  Import from TallyPrime
                </h3>
                <p className="text-sm text-muted-foreground">
                  Bring masters, ledgers, and opening balances from XML or
                  Excel.
                </p>
              </div>
            </div>
            <Button
              render={<Link href="/onboarding?path=import" />}
              variant="secondary"
              shape="pill"
              inlineSize="fill"
              className="h-11 gap-1.5"
            >
              <span>Import books</span>
              <ArrowRightIcon className="size-4" aria-hidden="true" />
            </Button>
          </Card>

          <Card className="cd-plan-card flex flex-col justify-between gap-8 rounded-3xl p-7">
            <div className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex size-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <SparklesIcon className="size-5" aria-hidden="true" />
                </div>
                <Badge variant="outline">0 quota used</Badge>
              </div>
              <div className="flex flex-col gap-1.5">
                <h3 className="text-lg font-semibold tracking-tight text-foreground">
                  Explore Sample Company
                </h3>
                <p className="text-sm text-muted-foreground">
                  Test live GST invoices, inventory, and reports in a safe
                  sandbox.
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              shape="pill"
              inlineSize="fill"
              className="h-11 gap-1.5"
              disabled={!demoAllowed || enteringDemo}
              onClick={enterSampleCompany}
            >
              <span>
                {enteringDemo
                  ? "Opening sample..."
                  : demoAllowed
                    ? "Try sample data"
                    : "Unavailable"}
              </span>
              <ArrowRightIcon className="size-4" aria-hidden="true" />
            </Button>
          </Card>
        </div>
      </section>

      {/* Existing Workspaces Shortcut */}
      {realCompanies.length > 0 && (
        <section
          aria-labelledby="existing-workspaces-heading"
          className="flex flex-col gap-3"
        >
          <h2
            id="existing-workspaces-heading"
            className="text-sm font-semibold text-foreground"
          >
            Your existing workspaces
          </h2>
          <Card className="divide-y divide-border/60 rounded-2xl p-0">
            {realCompanies.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between gap-4 px-5 py-4"
              >
                <div className="flex flex-col">
                  <span className="text-sm font-medium text-foreground">
                    {c.tradeName || c.legalName}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    /c/{c.handle}
                  </span>
                </div>
                <Button
                  render={<Link href={`/c/${c.handle}`} />}
                  variant="secondary"
                  shape="pill"
                  size="sm"
                  className="gap-1"
                >
                  <span>Open</span>
                  <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}
