"use client";

import * as React from "react";
import Link from "next/link";
import { useCompanyHref } from "@/lib/company-urls";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@coridawn/ui/components/ui/avatar";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { Kbd } from "@coridawn/ui/components/ui/kbd";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  HelpCircleIcon,
  LockIcon,
  LogOutIcon,
  SlidersIcon,
  UserIcon,
  UsersIcon,
} from "@coridawn/ui/components/ui/icons";
import { broadcastLogout } from "@coridawn/auth/client";
import { unregisterCaptureServiceWorkersAndCaches } from "@/components/pwa-register";
import { getClientAccountsUrl } from "@coridawn/config/urls";
import { useAiPanel } from "../ai-panel-context";

const DEFAULT_ACCOUNTS_URL = getClientAccountsUrl();

const SHORTCUTS = [
  { keys: ["Ctrl", "K"], label: "Open command search" },
  { keys: ["/"], label: "Quick focus search" },
  { keys: ["["], label: "Toggle sidebar rail" },
  { keys: ["Ctrl", "J"], label: "Toggle Scout AI side panel" },
  { keys: ["G", "H"], label: "Go to Home" },
  { keys: ["G", "S"], label: "Go to Sales" },
  { keys: ["G", "P"], label: "Go to Purchases" },
  { keys: ["G", "I"], label: "Go to Items" },
];

export function UserMenuPopover({
  mode = "sidebar",
}: {
  mode?: "sidebar" | "topbar";
} = {}) {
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
        {(() => {
          const buttonNode =
            mode === "topbar" ? (
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                aria-label={`Account menu (${displayName})`}
                data-user-menu-trigger="topbar"
                className="size-8 rounded-full p-0 transition-colors duration-fast hover:bg-surface-hover"
              />
            ) : (
              <Button
                type="button"
                variant="tertiary"
                className="h-auto w-full justify-start gap-2.5 rounded-nav px-2.5 py-2 text-left font-normal transition-colors duration-fast hover:bg-shell-nav-hover-bg"
              />
            );
          const avatarChildren = (
            <>
              <Avatar
                className={
                  mode === "topbar"
                    ? "size-7 rounded-full"
                    : "size-7 shrink-0 rounded-full"
                }
              >
                {user?.image && <AvatarImage src={user.image} alt="" />}
                <AvatarFallback
                  aria-hidden="true"
                  className="bg-user-avatar text-xs font-medium text-user-avatar-foreground"
                >
                  {initials}
                </AvatarFallback>
              </Avatar>
              {mode === "sidebar" && (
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
              )}
            </>
          );
          if (mode !== "topbar") {
            return (
              <PopoverTrigger render={buttonNode}>
                {avatarChildren}
              </PopoverTrigger>
            );
          }
          return (
            <Tooltip disabled={open}>
              <PopoverTrigger render={<TooltipTrigger render={buttonNode} />}>
                {avatarChildren}
              </PopoverTrigger>
              <TooltipPopup side="bottom" sideOffset={6}>
                Account &amp; preferences ({displayName})
              </TooltipPopup>
            </Tooltip>
          );
        })()}

        <PopoverContent
          align={mode === "topbar" ? "end" : "start"}
          side={mode === "topbar" ? "bottom" : "top"}
          sideOffset={8}
          className="w-72 max-w-popover-mobile overflow-hidden rounded-2xl bg-surface p-0 text-foreground shadow-dialog"
        >
          {/* Header */}
          <div className="flex items-center gap-3 border-b border-border px-4 py-3">
            <Avatar className="size-9 shrink-0 rounded-full">
              {user?.image && (
                <AvatarImage src={user.image} alt={displayName} />
              )}
              <AvatarFallback className="bg-user-avatar text-xs font-medium text-user-avatar-foreground">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate capitalize text-sm font-semibold text-foreground">
                {displayName}
              </span>
              {user?.email && (
                <span className="truncate text-xs text-muted-foreground">
                  {user.email}
                </span>
              )}
            </div>
          </div>

          {/* Menu list */}
          <div className="max-h-80 overflow-y-auto p-1.5">
            <div className="flex flex-col gap-0.5">
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                className="h-9 w-full justify-start gap-2.5 rounded-lg px-2.5 text-sm font-medium text-foreground hover:bg-muted/60"
                render={
                  <a
                    href={`${accountsUrl}/account`}
                    onClick={() => setOpen(false)}
                  />
                }
              >
                <LockIcon
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span>Account and security</span>
              </Button>
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                className="h-9 w-full justify-start gap-2.5 rounded-lg px-2.5 text-sm font-medium text-foreground hover:bg-muted/60"
                render={
                  <Link
                    href={hrefFor("/settings/profile")}
                    onClick={() => setOpen(false)}
                  />
                }
              >
                <UserIcon
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span>Profile</span>
              </Button>
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                className="h-9 w-full justify-start gap-2.5 rounded-lg px-2.5 text-sm font-medium text-foreground hover:bg-muted/60"
                render={
                  <a
                    href={`${accountsUrl}/sign-in`}
                    onClick={() => setOpen(false)}
                  />
                }
              >
                <UsersIcon
                  className="size-4 shrink-0 text-muted-foreground"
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
                    "Help me get started with Coridawn accounting and GST workflows.",
                  );
                }}
                className="h-9 w-full justify-start gap-2.5 rounded-lg px-2.5 text-sm font-medium text-foreground hover:bg-muted/60"
              >
                <HelpCircleIcon
                  className="size-4 shrink-0 text-muted-foreground"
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
                className="h-9 w-full justify-start gap-2.5 rounded-lg px-2.5 text-sm font-medium text-foreground hover:bg-muted/60"
              >
                <SlidersIcon
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span>Keyboard shortcuts</span>
              </Button>
            </div>
          </div>

          {/* Sticky footer */}
          <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
            <span className="text-xs font-medium text-muted-foreground">
              Signed in
            </span>
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={handleSignOut}
              className="h-auto gap-1.5 px-1.5 py-0.5 text-xs font-medium text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <LogOutIcon className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Log out</span>
            </Button>
          </div>
        </PopoverContent>
      </Popover>

      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogDescription>
              Navigate Coridawn quickly without leaving your keyboard.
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
