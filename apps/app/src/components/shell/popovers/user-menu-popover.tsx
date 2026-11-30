"use client";

import * as React from "react";
import Link from "next/link";
import { useCompanyHref } from "@/lib/company-urls";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@indisoftpro/ui/components/ui/avatar";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { Kbd } from "@indisoftpro/ui/components/ui/kbd";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  HelpCircleIcon,
  LockIcon,
  LogOutIcon,
  SlidersIcon,
  UserIcon,
  UsersIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { broadcastLogout } from "@indisoftpro/auth/client";
import { unregisterCaptureServiceWorkersAndCaches } from "@/components/pwa-register";
import { getClientAccountsUrl } from "@indisoftpro/config/urls";
import { useAiPanel } from "../ai-panel-context";

const DEFAULT_ACCOUNTS_URL = getClientAccountsUrl();

const SHORTCUTS = [
  { keys: ["Ctrl", "K"], label: "Open command search" },
  { keys: ["/"], label: "Quick focus search" },
  { keys: ["["], label: "Toggle sidebar rail" },
  { keys: ["Ctrl", "J"], label: "Toggle Indi AI side panel" },
  { keys: ["G", "H"], label: "Go to Home" },
  { keys: ["G", "S"], label: "Go to Sales" },
  { keys: ["G", "P"], label: "Go to Purchases" },
  { keys: ["G", "I"], label: "Go to Items" },
];

export function UserMenuPopover() {
  const { ask } = useAiPanel();
  const [open, setOpen] = React.useState(false);
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);
  const [user, setUser] = React.useState<{
    name: string | null;
    email: string;
    image: string | null;
  } | null>(null);
  const [accountsUrl, setAccountsUrl] = React.useState(DEFAULT_ACCOUNTS_URL);

  React.useEffect(() => {
    let active = true;
    fetch("/api/auth/session-status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((sess) => {
        if (!active) return;
        if (sess?.accountsUrl) {
          setAccountsUrl(sess.accountsUrl);
        }
        if (sess?.authenticated && sess?.email) {
          setUser({
            name: sess.name ?? null,
            email: sess.email,
            image: null,
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const hrefFor = useCompanyHref();
  const displayName = user?.name || user?.email?.split("@")[0] || "Account";
  const initials = displayName
    .split(/\s+/)
    .map((p) => p.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const handleSignOut = async () => {
    setOpen(false);
    let signInTarget = `${accountsUrl}/sign-in`;
    try {
      const res = await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (res.ok) {
        const json = (await res.json()) as { signInUrl?: string };
        if (json.signInUrl) signInTarget = json.signInUrl;
      }
    } catch {
      // ignore
    }
    await unregisterCaptureServiceWorkersAndCaches();
    broadcastLogout();
    window.location.replace(signInTarget);
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="tertiary"
              className="h-auto w-full justify-start gap-2.5 rounded-nav px-2.5 py-2 text-left font-normal transition-colors duration-fast hover:bg-shell-nav-hover-bg focus-visible:ring-2 focus-visible:ring-chrome-ring"
            />
          }
        >
          <Avatar className="size-7 shrink-0 rounded-full">
            {user?.image && <AvatarImage src={user.image} alt="" />}
            <AvatarFallback
              aria-hidden="true"
              className="bg-user-avatar text-xs font-medium text-user-avatar-foreground"
            >
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate capitalize text-xs font-semibold leading-tight text-chrome-fg">
              {displayName}
            </span>
            {user?.email && (
              <span className="truncate text-2xs leading-tight text-shell-text-muted">
                {user.email}
              </span>
            )}
          </div>
        </PopoverTrigger>

        <PopoverContent
          align="start"
          side="top"
          sideOffset={8}
          className="w-64 rounded-2xl border border-border bg-surface p-2 text-foreground shadow-dialog"
        >
          <div className="flex items-center gap-2.5 px-2.5 py-2">
            <Avatar className="size-8 shrink-0 rounded-full">
              {user?.image && (
                <AvatarImage src={user.image} alt={displayName} />
              )}
              <AvatarFallback className="bg-user-avatar text-xs font-medium text-user-avatar-foreground">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate capitalize text-sm font-semibold text-foreground">
                {displayName}
              </span>
              {user?.email && (
                <span className="truncate text-2xs text-muted-foreground">
                  {user.email}
                </span>
              )}
            </div>
          </div>

          <div className="my-1.5 h-px bg-border" />

          <div className="flex flex-col gap-0.5">
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              className="w-full justify-start gap-2.5 rounded-xl px-2.5 font-normal"
              render={
                <a
                  href={`${accountsUrl}/account`}
                  onClick={() => setOpen(false)}
                />
              }
            >
              <LockIcon
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <span>Account and security</span>
            </Button>
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              className="w-full justify-start gap-2.5 rounded-xl px-2.5 font-normal"
              render={
                <Link
                  href={hrefFor("/settings/profile")}
                  onClick={() => setOpen(false)}
                />
              }
            >
              <UserIcon
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <span>Profile</span>
            </Button>
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              className="w-full justify-start gap-2.5 rounded-xl px-2.5 font-normal"
              render={
                <a
                  href={`${accountsUrl}/sign-in`}
                  onClick={() => setOpen(false)}
                />
              }
            >
              <UsersIcon
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <span>Switch account</span>
            </Button>
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => {
                setOpen(false);
                ask(
                  "Help me get started with Indisoftpro accounting and GST workflows.",
                );
              }}
              className="w-full justify-start gap-2.5 rounded-xl px-2.5 font-normal"
            >
              <HelpCircleIcon
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <span>Help Center</span>
            </Button>
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => {
                setOpen(false);
                setShortcutsOpen(true);
              }}
              className="w-full justify-start gap-2.5 rounded-xl px-2.5 font-normal"
            >
              <SlidersIcon
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <span>Keyboard shortcuts</span>
            </Button>
          </div>

          <div className="my-1.5 h-px bg-border" />

          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={handleSignOut}
            className="w-full justify-start gap-2.5 rounded-xl px-2.5 font-normal text-foreground"
          >
            <LogOutIcon
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <span>Log out</span>
          </Button>
        </PopoverContent>
      </Popover>

      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogDescription>
              Navigate Indisoftpro quickly without leaving your keyboard.
            </DialogDescription>
          </DialogHeader>
          <div className="divide-y divide-border py-1">
            {SHORTCUTS.map((s) => (
              <div
                key={s.label}
                className="flex items-center justify-between py-2 text-sm"
              >
                <span className="text-foreground">{s.label}</span>
                <div className="flex items-center gap-1">
                  {s.keys.map((k) => (
                    <Kbd key={k}>{k}</Kbd>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
