"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import type { AccountPersonalProfile } from "@coridawn/services";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Card } from "@coridawn/ui/components/ui/card";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  LockIcon,
  WalletIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { updatePersonalProfileAction } from "./account-actions";

interface AccountProfilePanelProps {
  profile: AccountPersonalProfile;
  accountsUrl: string;
  companyProfileHref?: string;
}

export function AccountProfilePanel({
  profile,
  accountsUrl,
  companyProfileHref,
}: AccountProfilePanelProps) {
  const [name, setName] = useState(profile.name ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [persona, setPersona] = useState<"founder" | "accountant">(
    profile.accountPersona ?? "founder",
  );
  const [defaultMode, setDefaultMode] = useState<"founder" | "ca_pro">(
    profile.defaultMode ?? "founder",
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const initials = (name || profile.email).trim().slice(0, 2).toUpperCase();
  const isDirty =
    name.trim() !== (profile.name ?? "").trim() ||
    phone.trim() !== (profile.phone ?? "").trim() ||
    persona !== (profile.accountPersona ?? "founder") ||
    defaultMode !== (profile.defaultMode ?? "founder");

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await updatePersonalProfileAction({
        name: name.trim(),
        phone: phone.trim(),
        accountPersona: persona,
        defaultMode,
      });
      if (!res.ok) {
        setError(res.error);
        toastManager.add({ title: res.error, type: "error" });
        return;
      }
      toastManager.add({ title: "Personal profile saved", type: "success" });
    });
  }

  return (
    <form onSubmit={handleSave} className="flex flex-col gap-8">
      {/* Section 1: Personal Identity (Shopify 2-column settings layout) */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-12">
        <div className="flex flex-col gap-1 md:col-span-4">
          <h2 className="text-sm font-semibold text-foreground">
            Personal identity
          </h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Your name, contact details, and role across every company you own or
            advise.
          </p>
        </div>

        <Card className="flex flex-col gap-5 rounded-2xl p-6 md:col-span-8">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                aria-hidden="true"
                className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-foreground"
              >
                {initials}
              </div>
              <div className="flex flex-col">
                <span className="text-sm font-semibold text-foreground">
                  {name.trim() || "Account holder"}
                </span>
                <span className="text-xs text-muted-foreground">
                  {profile.email}
                </span>
              </div>
            </div>
            <Badge variant="outline">Account</Badge>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="acct-name">Full name</Label>
              <Input
                id="acct-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your full name"
                required
                aria-invalid={Boolean(error)}
                className="h-10 rounded-xl"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="acct-email">Email address</Label>
              <Input
                id="acct-email"
                type="email"
                value={profile.email}
                disabled
                readOnly
                className="h-10 rounded-xl"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="acct-phone">Phone number</Label>
              <Input
                id="acct-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="h-10 rounded-xl tabular-nums"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="acct-persona">Role</Label>
              <Select
                value={persona}
                onValueChange={(v) =>
                  setPersona(v === "accountant" ? "accountant" : "founder")
                }
              >
                <SelectTrigger
                  id="acct-persona"
                  className="h-10 w-full rounded-xl"
                >
                  <SelectValue placeholder="Select role" />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="founder">
                    Business owner / Founder
                  </SelectItem>
                  <SelectItem value="accountant">
                    CA / CMA / Accountant
                  </SelectItem>
                </SelectPopup>
              </Select>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            Looking for legal name, GSTIN, or business address?{" "}
            {companyProfileHref ? (
              <Link
                href={companyProfileHref}
                className="font-medium text-primary hover:underline"
              >
                Open Company profile
              </Link>
            ) : (
              <span>Select a company to edit its legal details.</span>
            )}
          </p>
        </Card>
      </section>

      {/* Section 2: Workspace Preference */}
      <section className="grid grid-cols-1 gap-6 border-t border-border/60 pt-8 md:grid-cols-12">
        <div className="flex flex-col gap-1 md:col-span-4">
          <h2 className="text-sm font-semibold text-foreground">
            Workspace preference
          </h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Choose the default interface mode when opening a company.
          </p>
        </div>

        <Card className="flex flex-col gap-4 rounded-2xl p-6 md:col-span-8">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Button
              type="button"
              variant={defaultMode === "founder" ? "secondary" : "tertiary"}
              onClick={() => setDefaultMode("founder")}
              aria-pressed={defaultMode === "founder"}
              className={cn(
                "h-auto w-full justify-start rounded-2xl p-4 text-left",
                defaultMode === "founder"
                  ? "bg-primary/10 text-foreground ring-1 ring-primary"
                  : "bg-surface-subdued text-foreground",
              )}
            >
              <span className="flex w-full items-start justify-between gap-2 whitespace-normal">
                <span className="flex flex-col gap-0.5 text-left">
                  <span className="text-sm font-semibold text-foreground">
                    Business view
                  </span>
                  <span className="text-xs font-normal text-muted-foreground">
                    Plain-English invoicing, cashflow, and quick GST filing.
                  </span>
                </span>
                {defaultMode === "founder" && (
                  <CheckCircle2Icon
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                )}
              </span>
            </Button>

            <Button
              type="button"
              variant={defaultMode === "ca_pro" ? "secondary" : "tertiary"}
              onClick={() => setDefaultMode("ca_pro")}
              aria-pressed={defaultMode === "ca_pro"}
              className={cn(
                "h-auto w-full justify-start rounded-2xl p-4 text-left",
                defaultMode === "ca_pro"
                  ? "bg-primary/10 text-foreground ring-1 ring-primary"
                  : "bg-surface-subdued text-foreground",
              )}
            >
              <span className="flex w-full items-start justify-between gap-2 whitespace-normal">
                <span className="flex flex-col gap-0.5 text-left">
                  <span className="text-sm font-semibold text-foreground">
                    Accountant view
                  </span>
                  <span className="text-xs font-normal text-muted-foreground">
                    Full debit/credit journals, trial balance, and audit trails.
                  </span>
                </span>
                {defaultMode === "ca_pro" && (
                  <CheckCircle2Icon
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                )}
              </span>
            </Button>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {error}
            </p>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            <span className="text-xs text-muted-foreground">
              {isDirty ? "You have unsaved changes." : "All changes saved."}
            </span>
            <Button
              type="submit"
              variant="primary"
              shape="pill"
              size="md"
              disabled={isPending}
              className="cd-btn-tactile-pill"
            >
              {isPending ? "Saving..." : "Save changes"}
            </Button>
          </div>
        </Card>
      </section>

      {/* Section 3: Security & Billing Shortcuts */}
      <section className="grid grid-cols-1 gap-6 border-t border-border/60 pt-8 md:grid-cols-12">
        <div className="flex flex-col gap-1 md:col-span-4">
          <h2 className="text-sm font-semibold text-foreground">
            Account links
          </h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Security credentials and annual subscription billing are shared
            across your account.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:col-span-8">
          <Card className="flex flex-col justify-between gap-4 rounded-2xl p-5">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <LockIcon className="size-4 text-primary" aria-hidden="true" />
                <span className="text-sm font-semibold text-foreground">
                  Password &amp; security
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Passkeys, 2FA, password, and active login sessions.
              </p>
            </div>
            <Button
              render={
                <a
                  href={`${accountsUrl.replace(/\/$/, "")}/account`}
                  rel="noreferrer"
                />
              }
              variant="secondary"
              shape="pill"
              size="sm"
              className="w-fit gap-1.5"
            >
              <span>Manage security</span>
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
            </Button>
          </Card>

          <Card className="flex flex-col justify-between gap-4 rounded-2xl p-5">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <WalletIcon
                  className="size-4 text-primary"
                  aria-hidden="true"
                />
                <span className="text-sm font-semibold text-foreground">
                  Billing &amp; subscriptions
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Annual plans, company slots, GST invoices, and Cashfree mandate.
              </p>
            </div>
            <Button
              render={<Link href="/billing" />}
              variant="secondary"
              shape="pill"
              size="sm"
              className="w-fit gap-1.5"
            >
              <span>Open Billing</span>
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
            </Button>
          </Card>
        </div>
      </section>
    </form>
  );
}
