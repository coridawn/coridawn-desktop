"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@indisoftpro/ui/components/ui/empty";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  BarChart3Icon,
  SearchIcon,
  StarIcon,
  TableIcon,
  TrendingUpIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import type { DataGridFeatures } from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@indisoftpro/ui/components/reui/data-grid/data-grid-column-header";
import { RecordDataGrid } from "@/components/patterns/record-data-grid";
import { useCompanyHref } from "@/lib/company-urls";
import { SceneHeader } from "@/components/shell/scene-header";
import { useAssistantPageContext } from "@/components/shell/ai-panel-context";
import { useOptionalShell } from "@/components/shell/shell-context";
import {
  reportCatalogue,
  reportGroups,
  type ReportDefinition,
} from "@/lib/report-catalogue";

const FAVOURITES = "indisoftpro:report-favourites";
const RECENT = "indisoftpro:report-recent";
const SYNC = "indisoftpro:local-store";
const EMPTY: string[] = [];

const cache = new Map<string, { raw: string | null; ids: string[] }>();

/**
 * Favourites and recently viewed are per person on this device, so they live in
 * the browser. A stored snapshot keeps useSyncExternalStore honest: the same
 * array comes back until the raw value changes, and the server snapshot is the
 * empty list, so nothing hydrates a star the visitor has not earned yet.
 */
function readIds(key: string): string[] {
  const raw = window.localStorage.getItem(key);
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.ids;
  let ids: string[] = [];
  try {
    const parsed: unknown = JSON.parse(raw ?? "[]");
    if (Array.isArray(parsed))
      ids = parsed.filter((id) => typeof id === "string");
  } catch {
    ids = [];
  }
  cache.set(key, { raw, ids });
  return ids;
}

function writeIds(key: string, ids: string[]) {
  window.localStorage.setItem(key, JSON.stringify(ids));
  window.dispatchEvent(new Event(SYNC));
}

function subscribe(onChange: () => void) {
  const handler = () => onChange();
  window.addEventListener("storage", handler);
  window.addEventListener(SYNC, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(SYNC, handler);
  };
}

function useStoredIds(key: string): string[] {
  return useSyncExternalStore(
    subscribe,
    () => readIds(key),
    () => EMPTY,
  );
}

const kindIcon = {
  trend: TrendingUpIcon,
  table: TableIcon,
  bar: BarChart3Icon,
} as const;

function ReportTable({
  rows,
  query,
  favourites,
  recent,
  onToggleFavourite,
  onOpen,
  emptyLabel,
}: {
  rows: ReportDefinition[];
  query: string;
  favourites: string[];
  recent: string[];
  onToggleFavourite: (id: string) => void;
  onOpen: (id: string) => void;
  emptyLabel?: string;
}) {
  const hrefFor = useCompanyHref();
  const columns = useMemo<
    ColumnDef<DataGridFeatures, ReportDefinition, unknown>[]
  >(
    () => [
      {
        id: "favourite",
        header: () => <span className="sr-only">Favourite</span>,
        enableSorting: false,
        size: 48,
        cell: ({ row }) => {
          const r = row.original;
          const isFavourite = favourites.includes(r.id);
          return (
            <Button
              aria-label={
                isFavourite
                  ? `Remove ${r.name} from favourites`
                  : `Add ${r.name} to favourites`
              }
              aria-pressed={isFavourite}
              className={isFavourite ? "text-warning" : "text-muted-foreground"}
              onClick={() => onToggleFavourite(r.id)}
              size="icon"
              variant="tertiary"
            >
              <StarIcon aria-hidden="true" />
            </Button>
          );
        },
      },
      {
        id: "name",
        accessorFn: (r) => r.name,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Report" />
        ),
        meta: { cellClassName: "whitespace-normal" },
        cell: ({ row }) => {
          const r = row.original;
          const Icon = kindIcon[r.kind];
          return (
            <div className="flex items-start gap-3">
              <Icon
                aria-hidden="true"
                className="size-5 shrink-0 text-chart-1"
              />
              <div>
                <Link
                  className="font-semibold hover:underline"
                  href={hrefFor(r.href ?? `/reports/${r.id}`)}
                  onClick={() => onOpen(r.id)}
                >
                  {r.name}
                </Link>
                <p className="text-muted-foreground text-xs">
                  {r.description}
                  {recent.includes(r.id) && (
                    <span className="text-muted-foreground/70">
                      {" "}
                      · recently viewed
                    </span>
                  )}
                </p>
              </div>
            </div>
          );
        },
      },
    ],
    [favourites, recent, onToggleFavourite, onOpen, hrefFor],
  );

  return (
    <RecordDataGrid
      data={rows}
      columns={columns}
      getRowId={(r) => r.id}
      emptyMessage={emptyLabel ?? `No report matches “${query}”.`}
    />
  );
}

export function ReportsIndex() {
  const hrefFor = useCompanyHref();
  const shell = useOptionalShell();
  const cpcEnabled = shell?.cpcEnabled ?? false;
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("All");
  const favourites = useStoredIds(FAVOURITES);
  const recent = useStoredIds(RECENT);

  const visibleCatalogue = useMemo(
    () => reportCatalogue.filter((r) => !r.cpcOnly || cpcEnabled),
    [cpcEnabled],
  );

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return visibleCatalogue.filter((r: ReportDefinition) => {
      if (activeCategory !== "All" && r.group !== activeCategory) return false;
      if (!needle) return true;
      return (
        r.name.toLowerCase().includes(needle) ||
        r.description.toLowerCase().includes(needle)
      );
    });
  }, [activeCategory, query, visibleCatalogue]);

  const byId = useMemo(
    () => new Map(visibleCatalogue.map((r) => [r.id, r] as const)),
    [visibleCatalogue],
  );

  useAssistantPageContext({
    pathname: "/reports",
    pageTitle: "Reports",
    module: "reports",
    visibleSummary: {
      availableReports: reportCatalogue.length,
      matchingReports: matches.length,
      ...(query ? { searchQuery: query } : {}),
    },
  });

  const toggleFavourite = (id: string) => {
    writeIds(
      FAVOURITES,
      favourites.includes(id)
        ? favourites.filter((entry) => entry !== id)
        : [...favourites, id],
    );
  };

  const openReport = (id: string) => {
    writeIds(
      RECENT,
      [id, ...recent.filter((entry) => entry !== id)].slice(0, 5),
    );
  };

  const pinned = favourites
    .map((id) => byId.get(id))
    .filter((r): r is ReportDefinition => Boolean(r))
    .filter((r) => matches.some((entry) => entry.id === r.id));
  const visited = recent
    .map((id) => byId.get(id))
    .filter((r): r is ReportDefinition => Boolean(r))
    .filter((r) => matches.some((entry) => entry.id === r.id));

  const shared = {
    query,
    favourites,
    recent,
    onToggleFavourite: toggleFavourite,
    onOpen: openReport,
  };

  return (
    <main className="flex flex-col gap-4 px-5 py-4">
      <SceneHeader
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="md"
              variant="secondary"
              render={<Link href={hrefFor("/analytics")} />}
            >
              Analytics dashboard
            </Button>
            <Button
              size="md"
              variant="secondary"
              render={<Link href={hrefFor("/analytics/live")} />}
            >
              Live view
            </Button>
            <Button
              size="md"
              variant="secondary"
              render={<Link href={hrefFor("/reports/studio")} />}
            >
              Indi Query Explorer
            </Button>
            <Button
              variant="primary"
              size="md"
              data-primary-cta=""
              render={<Link href={hrefFor("/reports/profit-loss")} />}
            >
              View profit & loss
            </Button>
          </div>
        }
        description="Statements, registers and books computed from your posted entries."
        icon={
          <BarChart3Icon aria-hidden="true" className="size-5 text-chart-1" />
        }
        title="Reports"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-xs">
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute inset-s-2.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label="Search reports"
            className="ps-8"
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search for reports"
            value={query}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            "All",
            ...reportGroups.filter(
              (g) => g !== "Cost & Profit Centres" || cpcEnabled,
            ),
          ].map((cat) => (
            <Button
              key={cat}
              type="button"
              size="sm"
              variant={activeCategory === cat ? "primary" : "secondary"}
              onClick={() => setActiveCategory(cat)}
            >
              {cat}
            </Button>
          ))}
        </div>
      </div>

      {pinned.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 font-medium text-sm">Favourites</h2>
          <ReportTable
            rows={pinned}
            emptyLabel="No favourites yet."
            {...shared}
          />
        </section>
      )}
      {visited.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 font-medium text-sm">Recently viewed</h2>
          <ReportTable
            rows={visited}
            emptyLabel="Nothing viewed yet."
            {...shared}
          />
        </section>
      )}

      {matches.length === 0 ? (
        <Empty className="rounded-xl border border-border bg-card py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchIcon className="size-4" />
            </EmptyMedia>
            <EmptyTitle>No report matches &ldquo;{query}&rdquo;</EmptyTitle>
            <EmptyDescription>
              Try a broader term like Profit, GST, Receivables, or Trial
              Balance.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button size="sm" variant="secondary" onClick={() => setQuery("")}>
              Clear search
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        reportGroups.map((group) => {
          if (group === "Cost & Profit Centres" && !cpcEnabled) return null;
          const groupRows = matches.filter((r) => r.group === group);
          if (query.trim() && groupRows.length === 0) return null;
          return (
            <section className="flex flex-col gap-2" key={group}>
              <h2 className="px-1 font-medium text-sm">{group}</h2>
              <ReportTable rows={groupRows} {...shared} />
            </section>
          );
        })
      )}
    </main>
  );
}
