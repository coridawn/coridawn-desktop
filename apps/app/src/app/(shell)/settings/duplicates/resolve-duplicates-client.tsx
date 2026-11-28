"use client";

import * as React from "react";
import Link from "next/link";
import type { DuplicateEntityType } from "@indisoftpro/services/duplicates";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/patterns";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  EditIcon,
  ExternalLinkIcon,
  RefreshCwIcon,
  TrashIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  getCompanyDuplicatesAction,
  resolveCompanyDuplicateAction,
  type CompanyDuplicatesSummary,
} from "./actions";

const ENTITY_LABELS: Record<DuplicateEntityType, string> = {
  stock_item: "Stock Items",
  stock_group: "Stock Groups",
  stock_category: "Stock Categories",
  unit: "Units",
  godown: "Godowns",
  party: "Parties",
  ledger: "Ledgers",
  cost_centre: "Cost Centres",
  profit_centre: "Profit Centres",
};

export function ResolveDuplicatesClient({
  initial,
}: {
  initial: CompanyDuplicatesSummary;
}) {
  const [summary, setSummary] = React.useState(initial);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [renameDrafts, setRenameDrafts] = React.useState<
    Record<string, string>
  >({});
  const [editingRecordId, setEditingRecordId] = React.useState<string | null>(
    null,
  );

  const reload = React.useCallback(async () => {
    setRefreshing(true);
    setError(null);
    const res = await getCompanyDuplicatesAction();
    setRefreshing(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSummary(res.data);
  }, []);

  const runAction = async (
    key: string,
    payload: {
      entity: DuplicateEntityType;
      action: "rename" | "deactivate" | "merge";
      targetId: string;
      sourceId?: string;
      newName?: string;
    },
  ) => {
    setBusyId(key);
    setError(null);
    setStatusMessage(null);
    const res = await resolveCompanyDuplicateAction(payload);
    setBusyId(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setStatusMessage(res.data.message);
    setEditingRecordId(null);
    await reload();
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Resolve Duplicates
          </h1>
          <p className="text-sm text-muted-foreground">
            Clean up pre-existing duplicate records and verify active unique
            indexes across your masters.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={refreshing}
          onClick={() => void reload()}
        >
          <RefreshCwIcon aria-hidden="true" className="size-3.5" />
          <span>{refreshing ? "Refreshing…" : "Refresh"}</span>
        </Button>
      </div>

      {error && (
        <Alert variant="error" role="alert">
          <AlertTitle>Action could not complete</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void reload()}
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {statusMessage && (
        <Alert variant="success" role="status">
          <AlertDescription>{statusMessage}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Unique Index Status</CardTitle>
          <CardDescription>
            Database partial unique constraints protecting active master keys.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {summary.indexStatuses.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Index health metrics will appear after database initialization.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {summary.indexStatuses.map((idx) => {
                const isActive = idx.status === "active";
                return (
                  <div
                    key={idx.indexName}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-foreground">
                        {idx.entity}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {idx.indexName}
                      </div>
                    </div>
                    {isActive ? (
                      <Badge variant="success-light">
                        <CheckCircleIcon
                          aria-hidden="true"
                          className="size-3"
                        />
                        <span>Active</span>
                      </Badge>
                    ) : (
                      <Badge variant="warning-light">
                        <AlertTriangleIcon
                          aria-hidden="true"
                          className="size-3"
                        />
                        <span>Needs Cleanup</span>
                      </Badge>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Duplicate Groups</CardTitle>
          <CardDescription>
            Records colliding on the same normalized key within your company.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {summary.groups.length === 0 ? (
            <div className="flex flex-col items-start gap-2 rounded-lg border border-border bg-surface p-6">
              <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                <CheckCircleIcon
                  aria-hidden="true"
                  className="size-4 text-success-foreground"
                />
                <span>No duplicates found</span>
              </div>
              <p className="text-sm text-muted-foreground">
                All active stock items, units, groups, godowns, parties, and
                ledgers are unique.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {summary.groups.map((group) => {
                const primaryRecord = group.records[0];
                const supportsMerge =
                  group.entity === "ledger" || group.entity === "party";
                return (
                  <div
                    key={group.groupKey}
                    className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">
                          {ENTITY_LABELS[group.entity] ?? group.entity}
                        </Badge>
                        <span className="text-sm font-semibold text-foreground">
                          {group.keyField}: {group.normalizedValue}
                        </span>
                      </div>
                      <Badge variant="warning-light">
                        {group.records.length} colliding records
                      </Badge>
                    </div>

                    <div className="flex flex-col gap-2">
                      {group.records.map((rec, idx) => {
                        const isRenaming = editingRecordId === rec.id;
                        const draft = renameDrafts[rec.id] ?? rec.label;
                        return (
                          <div
                            key={rec.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-background p-3"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-medium text-foreground">
                                  {rec.label}
                                </span>
                                {rec.subLabel && (
                                  <span className="text-xs text-muted-foreground">
                                    {rec.subLabel}
                                  </span>
                                )}
                                {typeof rec.usageCount === "number" && (
                                  <Badge variant="secondary">
                                    {rec.usageCount} linked
                                  </Badge>
                                )}
                              </div>
                              {isRenaming && (
                                <div className="mt-2 flex flex-wrap items-center gap-2">
                                  <Input
                                    size="sm"
                                    value={draft}
                                    aria-label={`Rename ${rec.label}`}
                                    onChange={(e) =>
                                      setRenameDrafts((prev) => ({
                                        ...prev,
                                        [rec.id]: e.target.value,
                                      }))
                                    }
                                    className="max-w-xs"
                                  />
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={busyId !== null || !draft.trim()}
                                    onClick={() =>
                                      void runAction(`rename:${rec.id}`, {
                                        entity: group.entity,
                                        action: "rename",
                                        targetId: rec.id,
                                        newName: draft.trim(),
                                      })
                                    }
                                  >
                                    Save name
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="tertiary"
                                    onClick={() => setEditingRecordId(null)}
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                href={rec.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-2 hover:underline"
                              >
                                <span>Open</span>
                                <ExternalLinkIcon
                                  aria-hidden="true"
                                  className="size-3"
                                />
                              </Link>
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={busyId !== null}
                                onClick={() => {
                                  setRenameDrafts((prev) => ({
                                    ...prev,
                                    [rec.id]: rec.label,
                                  }));
                                  setEditingRecordId(rec.id);
                                }}
                              >
                                <EditIcon
                                  aria-hidden="true"
                                  className="size-3.5"
                                />
                                <span>Rename</span>
                              </Button>
                              {supportsMerge &&
                                idx > 0 &&
                                primaryRecord &&
                                primaryRecord.id !== rec.id && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    disabled={busyId !== null}
                                    onClick={() =>
                                      void runAction(`merge:${rec.id}`, {
                                        entity: group.entity,
                                        action: "merge",
                                        targetId: primaryRecord.id,
                                        sourceId: rec.id,
                                      })
                                    }
                                  >
                                    Merge into first
                                  </Button>
                                )}
                              <Button
                                type="button"
                                size="sm"
                                variant="tertiary"
                                disabled={busyId !== null}
                                onClick={() =>
                                  void runAction(`deactivate:${rec.id}`, {
                                    entity: group.entity,
                                    action: "deactivate",
                                    targetId: rec.id,
                                  })
                                }
                              >
                                <TrashIcon
                                  aria-hidden="true"
                                  className="size-3.5"
                                />
                                <span>Deactivate</span>
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
