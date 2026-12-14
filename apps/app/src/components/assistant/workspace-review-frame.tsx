"use client";

import * as React from "react";
import type { StagedWorkspaceChange } from "@coridawn/ai";
import {
  commitStagedWorkspaceChangeAction,
  type CommitStagedChangeResult,
} from "@/app/(shell)/assistant/staged-actions";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import { Card } from "@coridawn/ui/components/ui/card";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  LandmarkIcon,
  ListTreeIcon,
  PackageIcon,
  ReceiptIcon,
  UsersIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { useWorkspaceReview } from "./workspace-review-context";

const AI_INPUT_CLASS = "bg-ai-field-bg border-ai-field-border";

async function publishStagedItem(
  item: StagedWorkspaceChange,
): Promise<
  { ok: true; data: CommitStagedChangeResult } | { ok: false; error: string }
> {
  const targetId = item.persistedId ?? item.stagedId;
  if (/^[0-9a-f-]{36}$/i.test(targetId)) {
    try {
      const res = await fetch(
        `/api/ai/staged-changes/${encodeURIComponent(targetId)}/publish`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            entityType: item.entityType,
            fields: item.fields,
          }),
        },
      );
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        data?: CommitStagedChangeResult;
      };
      if (res.ok && json.ok && json.data) {
        return { ok: true, data: json.data };
      }
      if (res.status !== 404) {
        return {
          ok: false,
          error: json.error ?? "Failed to publish staged change.",
        };
      }
    } catch {
      // Fall back to Server Action if fetch unavailable
    }
  }
  return commitStagedWorkspaceChangeAction({
    entityType: item.entityType,
    fields: item.fields,
  });
}

function EntityBreadcrumbIcon({
  entityType,
}: {
  entityType: StagedWorkspaceChange["entityType"];
}) {
  switch (entityType) {
    case "stock_item":
      return (
        <PackageIcon
          className="size-4 text-muted-foreground"
          aria-hidden="true"
        />
      );
    case "stock_group":
      return (
        <ListTreeIcon
          className="size-4 text-muted-foreground"
          aria-hidden="true"
        />
      );
    case "party":
      return (
        <UsersIcon
          className="size-4 text-muted-foreground"
          aria-hidden="true"
        />
      );
    case "ledger_allocation":
      return (
        <LandmarkIcon
          className="size-4 text-muted-foreground"
          aria-hidden="true"
        />
      );
    case "draft_invoice":
    default:
      return (
        <ReceiptIcon
          className="size-4 text-muted-foreground"
          aria-hidden="true"
        />
      );
  }
}

export function WorkspaceReviewFrame() {
  const {
    stagedChanges,
    activeReviewId,
    selectReviewItem,
    closeReview,
    updateStagedFields,
    markSaved,
    discardChange,
  } = useWorkspaceReview();

  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [seeAllOpen, setSeeAllOpen] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<Record<string, boolean>>(
    {},
  );

  const pendingItems = React.useMemo(
    () =>
      stagedChanges.filter(
        (c) => c.status === "ready" || c.status === "in_review",
      ),
    [stagedChanges],
  );

  const activeItem = React.useMemo(
    () => stagedChanges.find((c) => c.stagedId === activeReviewId) ?? null,
    [activeReviewId, stagedChanges],
  );

  React.useEffect(() => {
    setError(null);
  }, [activeReviewId]);

  React.useEffect(() => {
    setSelectedIds((prev) => {
      const next: Record<string, boolean> = {};
      for (const item of pendingItems) {
        next[item.stagedId] = prev[item.stagedId] ?? true;
      }
      return next;
    });
    if (pendingItems.length <= 1) {
      setSeeAllOpen(false);
    }
  }, [pendingItems]);

  if (!activeItem) return null;

  const isBatch = pendingItems.length > 1;
  const activeIdx = Math.max(
    0,
    pendingItems.findIndex((i) => i.stagedId === activeItem.stagedId),
  );
  const selectedPending = pendingItems.filter(
    (item) => selectedIds[item.stagedId] !== false,
  );
  const fields = activeItem.fields;

  const setField = (key: string, value: unknown) => {
    updateStagedFields(activeItem.stagedId, { [key]: value });
  };

  const handlePublishSingle = async () => {
    setError(null);
    setSaving(true);
    try {
      const res = await publishStagedItem(activeItem);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      markSaved(activeItem.stagedId, {
        entityId: res.data.entityId,
        href: res.data.href,
        entityName: res.data.entityName,
        verificationText: res.data.verificationText,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not publish staged workspace change.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePublishSelectedBatch = async () => {
    if (selectedPending.length === 0) {
      setError("Select at least one staged change to publish.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      for (let i = 0; i < selectedPending.length; i++) {
        const item = selectedPending[i]!;
        const res = await publishStagedItem(item);
        if (!res.ok) {
          setError(`${item.label}: ${res.error}`);
          selectReviewItem(item.stagedId);
          setSeeAllOpen(false);
          return;
        }
        const isLastItem = i === selectedPending.length - 1;
        markSaved(
          item.stagedId,
          {
            entityId: res.data.entityId,
            href: res.data.href,
            entityName: res.data.entityName,
            verificationText: res.data.verificationText,
          },
          { skipAutoVerify: !isLastItem },
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed while publishing batch changes.",
      );
    } finally {
      setSaving(false);
    }
  };

  const primaryCtaLabel = isBatch
    ? seeAllOpen
      ? `Publish all (${selectedPending.length})`
      : "Looks good"
    : activeItem.entityType === "draft_invoice"
      ? "Save Draft"
      : "Publish";

  const breadcrumbLabel =
    activeItem.entityType === "stock_item"
      ? "Items"
      : activeItem.entityType === "stock_group"
        ? "Stock Groups"
        : activeItem.entityType === "party"
          ? "Parties"
          : activeItem.entityType === "ledger_allocation"
            ? "Cost & Profit Centres"
            : "Draft Vouchers";

  return (
    <section
      aria-label="Workspace change review overlay"
      data-testid="workspace-review-frame"
      className="absolute inset-0 z-30 flex min-h-0 flex-col bg-page-bg text-foreground"
    >
      {/* Sticky Iris-Tinted Review Top Bar (border-b only, no shadow combined with border) */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-ai-field-border bg-ai-surface px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="Close review overlay"
            disabled={saving}
            onClick={closeReview}
          >
            <XIcon aria-hidden="true" />
          </Button>
          {isBatch && !seeAllOpen && (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label="Previous staged change"
                disabled={saving || activeIdx <= 0}
                onClick={() => {
                  const prev = pendingItems[activeIdx - 1];
                  if (prev) selectReviewItem(prev.stagedId);
                }}
              >
                <ChevronLeftIcon aria-hidden="true" />
              </Button>
              <span className="text-xs font-medium tabular-nums text-foreground">
                {activeIdx + 1} of {pendingItems.length}
              </span>
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label="Next staged change"
                disabled={saving || activeIdx >= pendingItems.length - 1}
                onClick={() => {
                  const next = pendingItems[activeIdx + 1];
                  if (next) selectReviewItem(next.stagedId);
                }}
              >
                <ChevronRightIcon aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>

        <p className="min-w-0 truncate text-center text-xs font-medium text-foreground">
          {isBatch
            ? "Preview a few changes before reviewing the full list."
            : "Check the change, then publish when it looks good."}
        </p>

        <div className="flex shrink-0 items-center gap-2">
          {isBatch && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={saving}
              data-testid="workspace-review-see-all-btn"
              onClick={() => setSeeAllOpen((prev) => !prev)}
            >
              {seeAllOpen ? "Preview item" : "See all"}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="primary"
            loading={saving}
            disabled={saving}
            data-testid="workspace-review-save-btn"
            onClick={() =>
              void (isBatch
                ? seeAllOpen
                  ? handlePublishSelectedBatch()
                  : setSeeAllOpen(true)
                : handlePublishSingle())
            }
          >
            {primaryCtaLabel}
          </Button>
        </div>
      </div>

      {/* Scrollable Review Workspace */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-6">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
          {error && (
            <Alert variant="error">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {activeItem.validationWarnings &&
            activeItem.validationWarnings.length > 0 && (
              <Alert variant="warning">
                <AlertDescription>
                  {activeItem.validationWarnings.join(" ")}
                </AlertDescription>
              </Alert>
            )}

          {isBatch && seeAllOpen ? (
            <Card className="gap-3 p-4">
              <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-sm font-semibold tracking-tight text-foreground">
                    All staged changes ({pendingItems.length})
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Select which proposals to publish into your Coridawn books.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const allSelected =
                      selectedPending.length === pendingItems.length;
                    const next: Record<string, boolean> = {};
                    for (const item of pendingItems) {
                      next[item.stagedId] = !allSelected;
                    }
                    setSelectedIds(next);
                  }}
                >
                  {selectedPending.length === pendingItems.length
                    ? "Deselect all"
                    : "Select all"}
                </Button>
              </div>

              <div className="flex flex-col divide-y divide-border/60">
                {pendingItems.map((item) => {
                  const checked = selectedIds[item.stagedId] !== false;
                  return (
                    <div
                      key={item.stagedId}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(val) =>
                            setSelectedIds((prev) => ({
                              ...prev,
                              [item.stagedId]: Boolean(val),
                            }))
                          }
                          aria-label={`Select ${item.label}`}
                        />
                        <EntityBreadcrumbIcon entityType={item.entityType} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-medium text-foreground">
                              {item.label}
                            </span>
                            <Badge className="bg-badge-ai text-badge-ai-foreground border-badge-ai-border">
                              Added
                            </Badge>
                          </div>
                          <p className="truncate text-xs text-muted-foreground">
                            {item.summary}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="tertiary"
                          onClick={() => {
                            selectReviewItem(item.stagedId);
                            setSeeAllOpen(false);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="tertiary"
                          onClick={() => discardChange(item.stagedId)}
                        >
                          Discard
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : (
            <div className="flex flex-col gap-4">
              {/* Entity Breadcrumb & Status */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <EntityBreadcrumbIcon entityType={activeItem.entityType} />
                  <span>{breadcrumbLabel}</span>
                  <ChevronRightIcon
                    className="size-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span>{activeItem.label}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge className="bg-badge-ai text-badge-ai-foreground border-badge-ai-border">
                    AI suggested
                  </Badge>
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    disabled={saving}
                    onClick={() => discardChange(activeItem.stagedId)}
                  >
                    Discard item
                  </Button>
                </div>
              </div>

              {activeItem.entityType === "stock_item" && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                  <Card className="gap-4 p-4 lg:col-span-2">
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="review-item-name">Item title *</Label>
                      <Input
                        id="review-item-name"
                        value={String(fields.name ?? "")}
                        onChange={(e) => setField("name", e.target.value)}
                        className={AI_INPUT_CLASS}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="review-item-desc">Description</Label>
                      <Textarea
                        id="review-item-desc"
                        rows={3}
                        value={String(fields.description ?? "")}
                        onChange={(e) =>
                          setField("description", e.target.value)
                        }
                        className={AI_INPUT_CLASS}
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="review-item-sell">
                          Selling Price (₹)
                        </Label>
                        <Input
                          id="review-item-sell"
                          value={String(fields.sellingPrice ?? "")}
                          onChange={(e) =>
                            setField("sellingPrice", e.target.value)
                          }
                          className={`${AI_INPUT_CLASS} tabular-nums`}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="review-item-buy">
                          Buying / Cost Rate (₹)
                        </Label>
                        <Input
                          id="review-item-buy"
                          value={String(fields.buyingPrice ?? "")}
                          onChange={(e) =>
                            setField("buyingPrice", e.target.value)
                          }
                          className={`${AI_INPUT_CLASS} tabular-nums`}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="review-item-gst">GST Rate (%)</Label>
                        <Select
                          value={String(fields.gstRate ?? "18")}
                          onValueChange={(v) => {
                            if (v) setField("gstRate", v);
                          }}
                        >
                          <SelectTrigger
                            id="review-item-gst"
                            className={AI_INPUT_CLASS}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectPopup>
                            {["0", "5", "12", "18", "28", "40"].map((rate) => (
                              <SelectItem key={rate} value={rate}>
                                {rate}% GST
                              </SelectItem>
                            ))}
                          </SelectPopup>
                        </Select>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="review-item-open-qty">
                          Opening Quantity
                        </Label>
                        <Input
                          id="review-item-open-qty"
                          value={String(fields.openingQuantity ?? "")}
                          onChange={(e) =>
                            setField("openingQuantity", e.target.value)
                          }
                          className={`${AI_INPUT_CLASS} tabular-nums`}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="review-item-open-rate">
                          Opening Rate (₹)
                        </Label>
                        <Input
                          id="review-item-open-rate"
                          value={String(fields.openingRate ?? "")}
                          onChange={(e) =>
                            setField("openingRate", e.target.value)
                          }
                          className={`${AI_INPUT_CLASS} tabular-nums`}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="review-item-unit">Base Unit</Label>
                        <Input
                          id="review-item-unit"
                          value={String(fields.unitSymbol ?? "Nos")}
                          onChange={(e) =>
                            setField("unitSymbol", e.target.value)
                          }
                          className={AI_INPUT_CLASS}
                        />
                      </div>
                    </div>
                  </Card>

                  <Card className="gap-4 p-4">
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="review-item-type">Type</Label>
                      <Select
                        value={String(fields.itemType ?? "stock")}
                        onValueChange={(v) => {
                          if (v) setField("itemType", v);
                        }}
                      >
                        <SelectTrigger
                          id="review-item-type"
                          className={AI_INPUT_CLASS}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectPopup>
                          <SelectItem value="stock">Goods (Stock)</SelectItem>
                          <SelectItem value="service">Service (SAC)</SelectItem>
                        </SelectPopup>
                      </Select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="review-item-hsn">HSN / SAC</Label>
                      <Input
                        id="review-item-hsn"
                        value={String(fields.hsnSac ?? "")}
                        onChange={(e) => setField("hsnSac", e.target.value)}
                        className={`${AI_INPUT_CLASS} tabular-nums`}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="review-item-group">Stock Group</Label>
                      <Input
                        id="review-item-group"
                        value={String(fields.stockGroupName ?? "")}
                        placeholder="Primary"
                        onChange={(e) =>
                          setField("stockGroupName", e.target.value)
                        }
                        className={AI_INPUT_CLASS}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="review-item-sku">SKU / Item Code</Label>
                      <Input
                        id="review-item-sku"
                        value={String(fields.sku ?? "")}
                        onChange={(e) => setField("sku", e.target.value)}
                        className={AI_INPUT_CLASS}
                      />
                    </div>
                  </Card>
                </div>
              )}

              {activeItem.entityType === "stock_group" && (
                <Card className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1 sm:col-span-2">
                    <Label htmlFor="review-group-name">Group name *</Label>
                    <Input
                      id="review-group-name"
                      value={String(fields.name ?? "")}
                      onChange={(e) => setField("name", e.target.value)}
                      className={AI_INPUT_CLASS}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="review-group-parent">Parent group</Label>
                    <Input
                      id="review-group-parent"
                      value={String(fields.parentName ?? "")}
                      placeholder="Primary / None"
                      onChange={(e) => setField("parentName", e.target.value)}
                      className={AI_INPUT_CLASS}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="review-group-gst">
                      Default GST Rate (%)
                    </Label>
                    <Input
                      id="review-group-gst"
                      value={String(fields.defaultGstRate ?? "")}
                      onChange={(e) =>
                        setField("defaultGstRate", e.target.value)
                      }
                      className={`${AI_INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                  <div className="flex flex-col gap-1 sm:col-span-2">
                    <Label htmlFor="review-group-hsn">Default HSN / SAC</Label>
                    <Input
                      id="review-group-hsn"
                      value={String(fields.defaultHsnSac ?? "")}
                      onChange={(e) =>
                        setField("defaultHsnSac", e.target.value)
                      }
                      className={`${AI_INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                  <label className="flex items-center justify-between gap-3 rounded-control border border-ai-field-border bg-ai-field-bg px-3 py-2 sm:col-span-2">
                    <span className="text-sm font-medium text-foreground">
                      Sum item quantities in stock reports
                    </span>
                    <Switch
                      checked={fields.shouldQuantitiesBeAdded !== false}
                      onCheckedChange={(checked) =>
                        setField("shouldQuantitiesBeAdded", checked)
                      }
                    />
                  </label>
                </Card>
              )}

              {activeItem.entityType === "party" && (
                <Card className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1 sm:col-span-2">
                    <Label htmlFor="review-party-name">Party name *</Label>
                    <Input
                      id="review-party-name"
                      value={String(fields.name ?? "")}
                      onChange={(e) => setField("name", e.target.value)}
                      className={AI_INPUT_CLASS}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="review-party-role">Role</Label>
                    <Select
                      value={String(fields.role ?? "customer")}
                      onValueChange={(v) => {
                        if (v) setField("role", v);
                      }}
                    >
                      <SelectTrigger
                        id="review-party-role"
                        className={AI_INPUT_CLASS}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        <SelectItem value="customer">Customer</SelectItem>
                        <SelectItem value="supplier">Supplier</SelectItem>
                      </SelectPopup>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="review-party-gstin">GSTIN</Label>
                    <Input
                      id="review-party-gstin"
                      value={String(fields.gstin ?? "")}
                      onChange={(e) =>
                        setField("gstin", e.target.value.toUpperCase())
                      }
                      className={`${AI_INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="review-party-state">State code</Label>
                    <Input
                      id="review-party-state"
                      value={String(fields.stateCode ?? "")}
                      onChange={(e) => setField("stateCode", e.target.value)}
                      className={`${AI_INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="review-party-phone">Phone</Label>
                    <Input
                      id="review-party-phone"
                      value={String(fields.phone ?? "")}
                      onChange={(e) => setField("phone", e.target.value)}
                      className={`${AI_INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                </Card>
              )}

              {activeItem.entityType === "draft_invoice" && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                  <Card className="gap-4 p-4 lg:col-span-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        Line item
                      </span>
                      <Badge className="bg-badge-ai text-badge-ai-foreground border-badge-ai-border">
                        Added
                      </Badge>
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="review-inv-item">Item / Service *</Label>
                      <Input
                        id="review-inv-item"
                        value={String(fields.itemName ?? "")}
                        onChange={(e) => setField("itemName", e.target.value)}
                        className={AI_INPUT_CLASS}
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="review-inv-qty">Quantity</Label>
                        <Input
                          id="review-inv-qty"
                          value={String(fields.quantity ?? "1")}
                          onChange={(e) => setField("quantity", e.target.value)}
                          className={`${AI_INPUT_CLASS} tabular-nums`}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="review-inv-rate">Rate (₹)</Label>
                        <Input
                          id="review-inv-rate"
                          value={String(fields.rate ?? "0.00")}
                          onChange={(e) => setField("rate", e.target.value)}
                          className={`${AI_INPUT_CLASS} tabular-nums`}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="review-inv-gst">GST (%)</Label>
                        <Input
                          id="review-inv-gst"
                          value={String(fields.gstRate ?? "18")}
                          onChange={(e) => setField("gstRate", e.target.value)}
                          className={`${AI_INPUT_CLASS} tabular-nums`}
                        />
                      </div>
                    </div>
                  </Card>

                  <Card className="gap-4 p-4">
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="review-inv-party">
                        Customer / Supplier
                      </Label>
                      <Input
                        id="review-inv-party"
                        value={String(fields.partyName ?? "")}
                        placeholder="Search or leave blank for Draft"
                        onChange={(e) => setField("partyName", e.target.value)}
                        className={AI_INPUT_CLASS}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="review-inv-date">Voucher Date</Label>
                      <Input
                        id="review-inv-date"
                        value={String(fields.date ?? "")}
                        onChange={(e) => setField("date", e.target.value)}
                        className={`${AI_INPUT_CLASS} tabular-nums`}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="review-inv-notes">Notes</Label>
                      <Textarea
                        id="review-inv-notes"
                        rows={3}
                        value={String(fields.notes ?? "")}
                        onChange={(e) => setField("notes", e.target.value)}
                        className={AI_INPUT_CLASS}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Saved strictly as Draft (nothing posted or backdated).
                    </p>
                  </Card>
                </div>
              )}

              {activeItem.entityType === "ledger_allocation" && (
                <Card className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="review-alloc-ledger">Ledger</Label>
                    <Input
                      id="review-alloc-ledger"
                      value={String(fields.ledgerName ?? "")}
                      readOnly
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="review-alloc-amount">Amount (₹)</Label>
                    <Input
                      id="review-alloc-amount"
                      value={String(fields.lineAmount ?? "0.00")}
                      readOnly
                      className="tabular-nums"
                    />
                  </div>
                  <div className="flex flex-col gap-1 sm:col-span-2">
                    <Label htmlFor="review-alloc-pc">Profit Centre</Label>
                    <Input
                      id="review-alloc-pc"
                      value={String(
                        fields.profitCentreName || fields.profitCentreId || "",
                      )}
                      onChange={(e) =>
                        setField("profitCentreName", e.target.value)
                      }
                      className={AI_INPUT_CLASS}
                    />
                  </div>
                  <div className="flex flex-col gap-1 sm:col-span-2">
                    <Label htmlFor="review-alloc-reason">
                      Allocation Reason
                    </Label>
                    <Input
                      id="review-alloc-reason"
                      value={String(fields.reason ?? "")}
                      onChange={(e) => setField("reason", e.target.value)}
                      className={AI_INPUT_CLASS}
                    />
                  </div>
                </Card>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
