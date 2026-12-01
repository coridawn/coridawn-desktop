"use client";

import * as React from "react";
import Link from "next/link";
import type {
  HomeQuickFixSummaryDto,
  QuickFixItemDto,
  QuickFixRecordGroup,
} from "@indisoftpro/services/quick-fix";
import { useCompanyHref } from "@/lib/company-urls";
import {
  applyQuickFixAction,
  getHomeQuickFixesAction,
  suggestAiQuickFixAction,
} from "@/app/(shell)/quick-fix-actions";
import {
  resolveQuickFixItemInSummary,
  restoreQuickFixItemInSummary,
  type UndoQuickFixEntry,
} from "./home-quick-fix-state";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  ChevronRightIcon,
  LightbulbIcon,
  RefreshCwIcon,
  SparklesIcon,
  UndoIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";

const DISMISS_STORAGE_KEY = "coridawn:home-quick-fix-dismissed";
const COLLAPSE_STORAGE_KEY = "coridawn:home-quick-fix-collapsed";

const PROVENANCE_LABEL: Record<"rule" | "history" | "ai", string> = {
  rule: "Rule",
  history: "History",
  ai: "AI suggestion",
};

export interface HomeQuickFixCardProps {
  initialSummary: HomeQuickFixSummaryDto;
  canWrite?: boolean;
}

export function HomeQuickFixCard({
  initialSummary,
  canWrite = true,
}: HomeQuickFixCardProps) {
  const hrefFor = useCompanyHref();
  const [summary, setSummary] =
    React.useState<HomeQuickFixSummaryDto>(initialSummary);
  const [selectedGroup, setSelectedGroup] = React.useState<
    QuickFixRecordGroup | "all"
  >("all");
  const [collapsed, setCollapsed] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(false);
  const [editingItemId, setEditingItemId] = React.useState<string | null>(null);
  const [inlineDrafts, setInlineDrafts] = React.useState<
    Record<string, Record<string, string>>
  >({});
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [aiBusyId, setAiBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [undoEntry, setUndoEntry] = React.useState<UndoQuickFixEntry | null>(
    null,
  );
  const [refreshing, setRefreshing] = React.useState(false);

  React.useEffect(() => {
    setSummary(initialSummary);
  }, [initialSummary]);

  React.useEffect(() => {
    try {
      if (window.localStorage.getItem(DISMISS_STORAGE_KEY) === "1") {
        setDismissed(true);
      }
      if (window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === "1") {
        setCollapsed(true);
      }
    } catch {
      // ignore storage unavailability
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, "1");
    } catch {
      // ignore
    }
  };

  const handleRestoreCard = () => {
    setDismissed(false);
    try {
      window.localStorage.removeItem(DISMISS_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const refreshSummary = React.useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await getHomeQuickFixesAction();
      if (res.ok) {
        setSummary(res.data);
      } else {
        setError(res.error);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  const handleApplyPatch = async (
    item: QuickFixItemDto,
    patch: Record<string, unknown>,
  ) => {
    if (!canWrite) return;
    setError(null);
    setBusyId(item.id);
    try {
      const res = await applyQuickFixAction({
        group: item.group,
        recordId: item.recordId,
        patch,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (res.data.appliedFields.length > 0) {
        setSummary((prev) =>
          resolveQuickFixItemInSummary(
            prev,
            item.group,
            item.recordId,
            res.data.appliedFields,
          ),
        );
        setUndoEntry({
          group: item.group,
          recordId: item.recordId,
          recordTitle: item.recordTitle,
          appliedFields: res.data.appliedFields,
          undoPatch: res.data.undoPatch,
          previousItem: item,
        });
        setEditingItemId((cur) => (cur === item.id ? null : cur));
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleUndo = async () => {
    if (!undoEntry || !canWrite) return;
    const entry = undoEntry;
    setError(null);
    setBusyId(entry.previousItem.id);
    try {
      const res = await applyQuickFixAction({
        group: entry.group,
        recordId: entry.recordId,
        patch: entry.undoPatch,
        isUndo: true,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setSummary((prev) =>
        restoreQuickFixItemInSummary(prev, entry.previousItem),
      );
      setUndoEntry(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleAskAi = async (item: QuickFixItemDto) => {
    setError(null);
    setAiBusyId(item.id);
    try {
      const res = await suggestAiQuickFixAction({
        group: item.group,
        recordId: item.recordId,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (!res.data) {
        setError(
          `No automatic suggestion matched "${item.recordTitle}". Use Inline fill to type the missing detail.`,
        );
        return;
      }
      const nextSuggestion = res.data;
      setSummary((prev) => ({
        ...prev,
        groups: prev.groups.map((bucket) =>
          bucket.group !== item.group
            ? bucket
            : {
                ...bucket,
                items: bucket.items.map((it) =>
                  it.recordId === item.recordId
                    ? { ...it, suggestion: nextSuggestion }
                    : it,
                ),
              },
        ),
      }));
    } finally {
      setAiBusyId(null);
    }
  };

  const visibleItems: QuickFixItemDto[] = React.useMemo(() => {
    if (selectedGroup === "all") {
      return summary.groups.flatMap((g) => g.items).slice(0, 6);
    }
    const bucket = summary.groups.find((g) => g.group === selectedGroup);
    return (bucket?.items ?? []).slice(0, 6);
  }, [summary.groups, selectedGroup]);

  if (dismissed) {
    if (summary.totalRecordsNeedingAttention === 0) return null;
    return (
      <div
        data-testid="home-quick-fix-dismissed"
        className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-dashed border-border bg-card/70 px-4 py-2.5 text-xs text-muted-foreground"
      >
        <span>
          Quick-Fix hidden ({summary.totalRecordsNeedingAttention} records with
          optional suggestions).
        </span>
        <Button
          type="button"
          size="sm"
          variant="tertiary"
          onClick={handleRestoreCard}
        >
          Show Quick-Fix
        </Button>
      </div>
    );
  }

  return (
    <section
      aria-label="Quick-Fix optional details"
      data-testid="home-quick-fix-card"
      className="rounded-card bg-card p-4 shadow-container"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label={collapsed ? "Expand Quick-Fix" : "Collapse Quick-Fix"}
            onClick={toggleCollapsed}
          >
            {collapsed ? (
              <ChevronRightIcon className="size-4" aria-hidden="true" />
            ) : (
              <ChevronDownIcon className="size-4" aria-hidden="true" />
            )}
          </Button>
          <LightbulbIcon className="size-4 text-info" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-foreground">Quick-Fix</h2>
          <Badge
            variant={
              summary.totalRecordsNeedingAttention > 0
                ? "info-light"
                : "success-light"
            }
          >
            {summary.totalRecordsNeedingAttention > 0
              ? `${summary.totalRecordsNeedingAttention} optional updates`
              : "All caught up"}
          </Badge>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="tertiary"
            disabled={refreshing}
            onClick={() => void refreshSummary()}
          >
            <RefreshCwIcon
              className={refreshing ? "size-3.5 animate-spin" : "size-3.5"}
              aria-hidden="true"
            />
            Refresh
          </Button>
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="Dismiss Quick-Fix card"
            onClick={handleDismiss}
          >
            <XIcon className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {!collapsed && (
        <div className="flex flex-col gap-3">
          <p className="text-xs text-muted-foreground">
            Helpful optional fields like GSTIN, HSN codes, and payment terms.
            Nothing here ever blocks billing or saving.
          </p>

          {undoEntry && (
            <Alert variant="info">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <AlertDescription>
                  Updated <strong>{undoEntry.recordTitle}</strong> (
                  {undoEntry.appliedFields.join(", ")}).
                </AlertDescription>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busyId === undoEntry.previousItem.id}
                  onClick={() => void handleUndo()}
                >
                  <UndoIcon className="size-3.5" aria-hidden="true" />
                  Undo
                </Button>
              </div>
            </Alert>
          )}

          {error && (
            <Alert variant="warning">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <AlertDescription>{error}</AlertDescription>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void refreshSummary()}
                >
                  Retry
                </Button>
              </div>
            </Alert>
          )}

          {summary.groups.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={selectedGroup === "all" ? "secondary" : "tertiary"}
                onClick={() => setSelectedGroup("all")}
              >
                All ({summary.totalRecordsNeedingAttention})
              </Button>
              {summary.groups.map((g) => (
                <Button
                  key={g.group}
                  type="button"
                  size="sm"
                  variant={selectedGroup === g.group ? "secondary" : "tertiary"}
                  onClick={() => setSelectedGroup(g.group)}
                >
                  {g.label} ({g.count})
                </Button>
              ))}
            </div>
          )}

          {visibleItems.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <CheckCircle2Icon
                  className="size-4 text-success"
                  aria-hidden="true"
                />
                <span>
                  Your business profile, parties, and items look complete for
                  GST and reminders.
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {visibleItems.map((item) => {
                const isEditing = editingItemId === item.id;
                const isBusy = busyId === item.id;
                const isAiBusy = aiBusyId === item.id;
                const draft = inlineDrafts[item.id] ?? {};

                return (
                  <div
                    key={item.id}
                    data-quickfix-item={item.id}
                    className="flex flex-col gap-2 rounded-lg border border-border bg-surface-secondary/50 px-3 py-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={hrefFor(item.href)}
                            className="truncate text-sm font-medium text-foreground hover:underline"
                          >
                            {item.recordTitle}
                          </Link>
                          <span className="text-xs text-muted-foreground">
                            {item.recordSubtitle}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.missingFields.slice(0, 4).map((f) => (
                            <Badge
                              key={f.field}
                              variant={
                                f.impact === "high"
                                  ? "warning-light"
                                  : "secondary"
                              }
                              size="xs"
                            >
                              Missing {f.label}
                            </Badge>
                          ))}
                          {item.missingFields.length > 4 && (
                            <span className="text-xs text-muted-foreground">
                              +{item.missingFields.length - 4} more
                            </span>
                          )}
                        </div>
                        {item.suggestion && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-xs text-muted-foreground">
                            <Badge variant="info-light" size="xs">
                              {PROVENANCE_LABEL[item.suggestion.provenance]} ·{" "}
                              {Math.round(item.suggestion.confidence * 100)}%
                            </Badge>
                            <span className="text-foreground">
                              {item.suggestion.displaySummary}
                            </span>
                            <span>— {item.suggestion.reason}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {item.suggestion && canWrite && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={isBusy}
                            onClick={() =>
                              void handleApplyPatch(
                                item,
                                item.suggestion!.fields,
                              )
                            }
                          >
                            <SparklesIcon
                              className="size-3.5"
                              aria-hidden="true"
                            />
                            {isBusy ? "Applying…" : item.suggestion.label}
                          </Button>
                        )}
                        {!item.suggestion &&
                          (item.group === "item" || item.group === "party") && (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={isAiBusy || isBusy}
                              onClick={() => void handleAskAi(item)}
                            >
                              <SparklesIcon
                                className="size-3.5"
                                aria-hidden="true"
                              />
                              {isAiBusy ? "Checking…" : "Suggest with AI"}
                            </Button>
                          )}
                        {canWrite && (
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            onClick={() =>
                              setEditingItemId((cur) =>
                                cur === item.id ? null : item.id,
                              )
                            }
                          >
                            {isEditing ? "Close" : "Fill inline"}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="tertiary"
                          render={<Link href={hrefFor(item.href)} />}
                        >
                          Open
                          <ArrowRightIcon
                            className="size-3.5"
                            aria-hidden="true"
                          />
                        </Button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="flex flex-col gap-2 border-t border-border pt-2">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {item.missingFields.map((f) => {
                            const sugVal = item.suggestion?.fields[f.field];
                            const val =
                              draft[f.field] ??
                              (sugVal !== undefined && sugVal !== null
                                ? String(sugVal)
                                : "");
                            return (
                              <div
                                key={f.field}
                                className="flex flex-col gap-1"
                              >
                                <Label
                                  htmlFor={`qf-${item.id}-${f.field}`}
                                  className="text-xs font-medium"
                                >
                                  {f.label}
                                </Label>
                                {f.inputType === "select" && f.options ? (
                                  <Select
                                    value={val}
                                    onValueChange={(nextVal) =>
                                      setInlineDrafts((prev) => ({
                                        ...prev,
                                        [item.id]: {
                                          ...(prev[item.id] ?? {}),
                                          [f.field]: nextVal ?? "",
                                        },
                                      }))
                                    }
                                  >
                                    <SelectTrigger
                                      id={`qf-${item.id}-${f.field}`}
                                    >
                                      <SelectValue placeholder="Choose…" />
                                    </SelectTrigger>
                                    <SelectPopup>
                                      {f.options.map((opt) => (
                                        <SelectItem
                                          key={opt.value}
                                          value={opt.value}
                                        >
                                          {opt.label}
                                        </SelectItem>
                                      ))}
                                    </SelectPopup>
                                  </Select>
                                ) : (
                                  <Input
                                    id={`qf-${item.id}-${f.field}`}
                                    type={
                                      f.inputType === "number"
                                        ? "number"
                                        : "text"
                                    }
                                    value={val}
                                    onChange={(e) =>
                                      setInlineDrafts((prev) => ({
                                        ...prev,
                                        [item.id]: {
                                          ...(prev[item.id] ?? {}),
                                          [f.field]: e.target.value,
                                        },
                                      }))
                                    }
                                    placeholder={f.hint}
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            onClick={() => setEditingItemId(null)}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => {
                              const patch: Record<string, unknown> = {};
                              for (const f of item.missingFields) {
                                const sugVal = item.suggestion?.fields[f.field];
                                const raw =
                                  draft[f.field] ??
                                  (sugVal !== undefined && sugVal !== null
                                    ? String(sugVal)
                                    : "");
                                const trimmed = raw.trim();
                                if (trimmed) {
                                  patch[f.field] =
                                    f.inputType === "number" &&
                                    f.field === "creditPeriodDays"
                                      ? Number(trimmed)
                                      : trimmed;
                                }
                              }
                              if (Object.keys(patch).length > 0) {
                                void handleApplyPatch(item, patch);
                              }
                            }}
                          >
                            {isBusy ? "Saving…" : "Save details"}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
