"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  CheckIcon,
  ChevronDownIcon,
  UsersIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";

interface DemoPersonaItem {
  userId: string;
  name: string;
  email: string;
  role: string;
}

const DEMO_BADGE_DISMISSED_KEY = "indisoftpro_demo_badge_dismissed";

export function DemoHeaderControls({
  isDemo,
  currentUserId,
  demoSwitcherAllowed = false,
  className,
}: {
  isDemo: boolean;
  currentUserId?: string;
  demoSwitcherAllowed?: boolean;
  className?: string;
}) {
  const [badgeDismissed, setBadgeDismissed] = React.useState(false);

  React.useEffect(() => {
    try {
      setBadgeDismissed(
        window.sessionStorage.getItem(DEMO_BADGE_DISMISSED_KEY) === "1",
      );
    } catch {
      // ignore storage access issues
    }
  }, []);

  if (!isDemo) return null;

  const switcherAllowed = demoSwitcherAllowed;

  const handleDismissBadge = () => {
    setBadgeDismissed(true);
    try {
      window.sessionStorage.setItem(DEMO_BADGE_DISMISSED_KEY, "1");
    } catch {
      // ignore
    }
  };

  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      {!badgeDismissed && (
        <Badge variant="info-light" data-demo-badge="">
          <span>Demo</span>
          <Button
            type="button"
            variant="tertiary"
            size="icon"
            aria-label="Dismiss demo badge"
            onClick={handleDismissBadge}
            className="ml-0.5 text-current hover:bg-transparent transition-colors"
          >
            <XIcon className="size-3" aria-hidden="true" />
          </Button>
        </Badge>
      )}
      {switcherAllowed && (
        <DemoPersonaSwitcherPopover currentUserId={currentUserId} />
      )}
    </div>
  );
}

function DemoPersonaSwitcherPopover({
  currentUserId,
}: {
  currentUserId?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [switchingId, setSwitchingId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [personas, setPersonas] = React.useState<DemoPersonaItem[]>([]);
  const [activeId, setActiveId] = React.useState<string | undefined>(
    currentUserId,
  );

  const loadPersonas = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/demo/personas", { cache: "no-store" });
      const data = (await res.json()) as {
        ok?: boolean;
        personas?: DemoPersonaItem[];
        activeUserId?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Could not load demo personas.");
      }
      setPersonas(data.personas ?? []);
      if (data.activeUserId) setActiveId(data.activeUserId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load demo personas.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (open && personas.length === 0 && !loading) {
      void loadPersonas();
    }
  }, [open, personas.length, loading, loadPersonas]);

  const handleSelectPersona = async (targetUserId: string) => {
    if (targetUserId === activeId) {
      setOpen(false);
      return;
    }
    setSwitchingId(targetUserId);
    setError(null);
    try {
      const res = await fetch("/api/demo/switch-persona", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: targetUserId }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Could not switch persona.");
      }
      setOpen(false);
      window.location.reload();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not switch persona.",
      );
      setSwitchingId(null);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-demo-persona-switcher=""
            aria-label="Switch demo persona"
            className="gap-1.5 transition-colors"
          >
            <UsersIcon className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Switch persona</span>
            <ChevronDownIcon className="size-3.5" aria-hidden="true" />
          </Button>
        }
      />
      <PopoverContent align="end" sideOffset={6} className="w-72 p-2">
        <div className="flex flex-col gap-0.5 px-2 py-1.5">
          <span className="text-sm font-medium text-foreground">
            Demo Personas
          </span>
          <span className="text-xs text-muted-foreground">
            Switch active user role (audited)
          </span>
        </div>

        <div className="flex flex-col gap-1 pt-1">
          {loading && (
            <div className="flex flex-col gap-1.5 px-2 py-1">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          )}

          {!loading && error && (
            <div className="flex flex-col gap-2 px-2 py-2">
              <p className="text-xs text-destructive">{error}</p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void loadPersonas()}
              >
                Retry
              </Button>
            </div>
          )}

          {!loading && !error && personas.length === 0 && (
            <p className="px-2 py-2 text-xs text-muted-foreground">
              No active personas found for this demo company.
            </p>
          )}

          {!loading &&
            !error &&
            personas.map((p) => {
              const isCurrent = p.userId === activeId;
              const isSwitching = p.userId === switchingId;
              return (
                <Button
                  key={p.userId}
                  type="button"
                  variant={isCurrent ? "secondary" : "tertiary"}
                  size="sm"
                  disabled={Boolean(switchingId)}
                  onClick={() => void handleSelectPersona(p.userId)}
                  className="w-full justify-between gap-2 text-left font-normal transition-colors"
                >
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium text-foreground">
                      {p.name}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {p.role} · {p.email}
                    </span>
                  </div>
                  {isCurrent && (
                    <CheckIcon
                      className="size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                  )}
                  {isSwitching && (
                    <span className="text-xs text-muted-foreground">…</span>
                  )}
                </Button>
              );
            })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
