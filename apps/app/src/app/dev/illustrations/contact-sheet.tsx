"use client";

import * as React from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Code } from "@coridawn/ui/components/ui/code";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  CheckIcon,
  ImageIcon,
  RefreshCwIcon,
  SearchIcon,
} from "@coridawn/ui/components/ui/icons";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import type { IllustrationStatusEntry } from "@/app/api/dev/illustrations/route";

type StatusFilter = "all" | "pending" | "generated" | "approved";

const STATUS_BADGE_VARIANT: Record<
  IllustrationStatusEntry["status"],
  "warning-light" | "info-light" | "success-light"
> = {
  pending: "warning-light",
  generated: "info-light",
  approved: "success-light",
};

const ACCENT_BADGE_VARIANT: Record<
  IllustrationStatusEntry["accentRamp"],
  "warning-light" | "success-light" | "info-light" | "destructive-light"
> = {
  gold: "warning-light",
  jade: "success-light",
  iris: "info-light",
  red: "destructive-light",
};

function formatFileSize(bytes: number | null): string {
  if (bytes === null) return "—";
  return `${Math.round(bytes / 1024)} KB`;
}

export function IllustrationContactSheet({
  initialEntries,
}: {
  initialEntries: IllustrationStatusEntry[];
}) {
  const [entries, setEntries] =
    React.useState<IllustrationStatusEntry[]>(initialEntries);
  const [moduleFilter, setModuleFilter] = React.useState<string>("all");
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("all");
  const [query, setQuery] = React.useState("");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const modules = React.useMemo(() => {
    const set = new Set<string>();
    for (const entry of entries) set.add(entry.module);
    return ["all", ...Array.from(set).sort()];
  }, [entries]);

  const counts = React.useMemo(() => {
    return {
      total: entries.length,
      pending: entries.filter((e) => e.status === "pending").length,
      generated: entries.filter((e) => e.status === "generated").length,
      approved: entries.filter((e) => e.status === "approved").length,
      onDisk: entries.filter((e) => e.exists).length,
    };
  }, [entries]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (moduleFilter !== "all" && entry.module !== moduleFilter) return false;
      if (statusFilter !== "all" && entry.status !== statusFilter) return false;
      if (!q) return true;
      return (
        entry.id.toLowerCase().includes(q) ||
        entry.module.toLowerCase().includes(q) ||
        entry.context.toLowerCase().includes(q) ||
        entry.metaphor.toLowerCase().includes(q)
      );
    });
  }, [entries, moduleFilter, statusFilter, query]);

  async function updateStatus(
    id: string,
    status: IllustrationStatusEntry["status"],
  ) {
    setBusyId(id);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/dev/illustrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error ?? "Failed to update illustration status");
      }
      const data = (await res.json()) as {
        ok: boolean;
        entry: IllustrationStatusEntry;
      };
      setEntries((prev) =>
        prev.map((item) => (item.id === id ? data.entry : item)),
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not update manifest",
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="min-h-screen bg-background p-4 md:p-6">
      <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 rounded-xl bg-surface p-6 max-md:p-4">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-title font-semibold tracking-tight text-foreground">
              Illustration contact sheet
            </h1>
            <p className="text-sm text-muted-foreground">
              Audit visual weight, backdrop tint, grain consistency, and accent
              ramps across all spot illustrations. Run{" "}
              <Code>pnpm illus:generate</Code> to compile pending entries.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">Total: {counts.total}</Badge>
            <Badge variant="info-light">On disk: {counts.onDisk}</Badge>
            <Badge variant="warning-light">Pending: {counts.pending}</Badge>
            <Badge variant="info-light">Generated: {counts.generated}</Badge>
            <Badge variant="success-light">Approved: {counts.approved}</Badge>
          </div>
        </header>

        {errorMsg && (
          <Alert variant="error">
            <AlertDescription>{errorMsg}</AlertDescription>
          </Alert>
        )}

        <section
          aria-label="Filter illustrations"
          className="flex flex-col gap-3"
        >
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full max-w-xs">
              <label htmlFor="illustration-search" className="sr-only">
                Search illustrations
              </label>
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="illustration-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search id, module, or metaphor..."
                className="pl-8"
              />
            </div>

            <div
              role="group"
              aria-label="Filter by status"
              className="flex flex-wrap items-center gap-1"
            >
              {(["all", "pending", "generated", "approved"] as const).map(
                (st) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={statusFilter === st ? "primary" : "secondary"}
                    onClick={() => setStatusFilter(st)}
                  >
                    {st === "all"
                      ? "All statuses"
                      : st.charAt(0).toUpperCase() + st.slice(1)}
                  </Button>
                ),
              )}
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter by module"
            className="flex flex-wrap items-center gap-1"
          >
            {modules.map((mod) => (
              <Button
                key={mod}
                size="sm"
                variant={moduleFilter === mod ? "primary" : "tertiary"}
                onClick={() => setModuleFilter(mod)}
              >
                {mod === "all" ? "All modules" : mod}
              </Button>
            ))}
          </div>
        </section>

        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-lg bg-card p-12 text-center">
            <ImageIcon
              aria-hidden="true"
              className="size-8 text-muted-foreground"
            />
            <p className="text-sm font-medium text-foreground">
              No illustrations match the current filters.
            </p>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setModuleFilter("all");
                setStatusFilter("all");
                setQuery("");
              }}
            >
              Reset filters
            </Button>
          </div>
        ) : (
          <section
            aria-label="Illustration grid"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5"
          >
            {filtered.map((entry) => {
              const isBusy = busyId === entry.id;
              return (
                <article
                  key={entry.id}
                  data-illustration-tile={entry.id}
                  className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
                >
                  <div className="flex aspect-4/3 items-center justify-center rounded-md bg-surface-secondary p-3">
                    {entry.exists ? (
                      <img
                        src={`/illustrations/${entry.id}.webp`}
                        alt={entry.context || entry.id}
                        width={184}
                        height={138}
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        className="max-h-full max-w-full object-contain cd-motion-scale-fade"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-2 text-center text-muted-foreground">
                        <ImageIcon
                          aria-hidden="true"
                          className="size-7 text-muted-foreground"
                        />
                        <span className="text-xs font-medium">
                          Pending generation
                        </span>
                        <Code className="text-xs">
                          --id {entry.id}
                        </Code>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge variant={STATUS_BADGE_VARIANT[entry.status]}>
                        {entry.status}
                      </Badge>
                      <Badge variant={ACCENT_BADGE_VARIANT[entry.accentRamp]}>
                        {entry.accentRamp}
                      </Badge>
                      {entry.seed && <Badge variant="secondary">seed</Badge>}
                    </div>

                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="truncate text-xs font-semibold text-foreground">
                        {entry.id}
                      </h2>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {formatFileSize(entry.sizeBytes)}
                      </span>
                    </div>

                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {entry.module}:
                      </span>{" "}
                      {entry.context}
                    </p>
                    <p className="line-clamp-3 text-xs text-muted-foreground">
                      {entry.metaphor}
                    </p>
                  </div>

                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={isBusy || entry.status === "pending"}
                      onClick={() => updateStatus(entry.id, "pending")}
                      aria-label={`Mark ${entry.id} for regeneration`}
                    >
                      <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                      <span>Mark for Regen</span>
                    </Button>
                    {entry.exists && entry.status !== "approved" && (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={isBusy}
                        onClick={() => updateStatus(entry.id, "approved")}
                        aria-label={`Approve ${entry.id}`}
                      >
                        <CheckIcon aria-hidden="true" className="size-3.5" />
                        <span>Approve</span>
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}
