"use client";

import * as React from "react";
import { commitStagedWorkspaceChangeAction } from "@/app/(shell)/assistant/staged-actions";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { SparklesIcon } from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { useWorkspaceReview } from "./workspace-review-context";

export function WorkspaceReviewFrame() {
  const {
    stagedChanges,
    activeReviewId,
    closeReview,
    updateStagedFields,
    markSaved,
    discardChange,
  } = useWorkspaceReview();

  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const activeItem = React.useMemo(
    () => stagedChanges.find((c) => c.stagedId === activeReviewId) ?? null,
    [activeReviewId, stagedChanges],
  );

  React.useEffect(() => {
    setError(null);
  }, [activeReviewId]);

  if (!activeItem) return null;

  const fields = activeItem.fields;
  const setField = (key: string, value: unknown) => {
    updateStagedFields(activeItem.stagedId, { [key]: value });
  };

  const handleSave = async () => {
    setError(null);
    setSaving(true);
    try {
      const res = await commitStagedWorkspaceChangeAction({
        entityType: activeItem.entityType,
        fields: activeItem.fields,
      });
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
          : "Could not save staged workspace change.",
      );
    } finally {
      setSaving(false);
    }
  };

  const entityHeading =
    activeItem.entityType === "stock_item"
      ? "Preview Stock Item / Service"
      : activeItem.entityType === "stock_group"
        ? "Preview Stock Group"
        : activeItem.entityType === "party"
          ? "Preview Party (Customer / Supplier)"
          : "Preview Draft Invoice / Bill";

  return (
    <Dialog
      open={Boolean(activeItem)}
      onOpenChange={(open) => {
        if (!open && !saving) closeReview();
      }}
    >
      <DialogPopup
        data-testid="workspace-review-frame"
        className="max-w-xl border-2 border-ai/40 bg-card shadow-popover"
      >
        <div className="flex items-center justify-between gap-2 border-b border-ai/25 bg-ai/10 px-5 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <SparklesIcon
              className="size-4 shrink-0 text-ai"
              aria-hidden="true"
            />
            <span className="truncate text-xs font-medium text-foreground">
              Check the change, then save when it looks good.
            </span>
          </div>
          <Badge variant="info-light" className="shrink-0">
            Proposed
          </Badge>
        </div>

        <DialogHeader>
          <DialogTitle>{entityHeading}</DialogTitle>
        </DialogHeader>

        <DialogPanel className="flex flex-col gap-4">
          {error && (
            <Alert variant="error">
              <AlertDescription className="text-xs">{error}</AlertDescription>
            </Alert>
          )}

          {activeItem.entityType === "stock_item" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1 sm:col-span-2">
                <Label htmlFor="review-item-name">Name *</Label>
                <Input
                  id="review-item-name"
                  value={String(fields.name ?? "")}
                  onChange={(e) => setField("name", e.target.value)}
                  className="border-ai/40"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="review-item-type">Type</Label>
                <Select
                  value={String(fields.itemType ?? "stock")}
                  onValueChange={(v) => {
                    if (v) setField("itemType", v);
                  }}
                >
                  <SelectTrigger id="review-item-type" className="border-ai/40">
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
                  className="border-ai/40 tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="review-item-gst">GST Rate (%)</Label>
                <Input
                  id="review-item-gst"
                  value={String(fields.gstRate ?? "18")}
                  onChange={(e) => setField("gstRate", e.target.value)}
                  className="border-ai/40 tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="review-item-unit">Unit</Label>
                <Input
                  id="review-item-unit"
                  value={String(fields.unitSymbol ?? "Nos")}
                  onChange={(e) => setField("unitSymbol", e.target.value)}
                  className="border-ai/40"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="review-item-sell">Selling Price (₹)</Label>
                <Input
                  id="review-item-sell"
                  value={String(fields.sellingPrice ?? "")}
                  onChange={(e) => setField("sellingPrice", e.target.value)}
                  className="border-ai/40 tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="review-item-buy">Buying Rate (₹)</Label>
                <Input
                  id="review-item-buy"
                  value={String(fields.buyingPrice ?? "")}
                  onChange={(e) => setField("buyingPrice", e.target.value)}
                  className="border-ai/40 tabular-nums"
                />
              </div>
            </div>
          )}

          {activeItem.entityType === "stock_group" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1 sm:col-span-2">
                <Label htmlFor="review-group-name">Group name *</Label>
                <Input
                  id="review-group-name"
                  value={String(fields.name ?? "")}
                  onChange={(e) => setField("name", e.target.value)}
                  className="border-ai/40"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="review-group-parent">Parent group</Label>
                <Input
                  id="review-group-parent"
                  value={String(fields.parentName ?? "")}
                  placeholder="Primary / None"
                  onChange={(e) => setField("parentName", e.target.value)}
                  className="border-ai/40"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="review-group-gst">Default GST Rate (%)</Label>
                <Input
                  id="review-group-gst"
                  value={String(fields.defaultGstRate ?? "")}
                  onChange={(e) => setField("defaultGstRate", e.target.value)}
                  className="border-ai/40 tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1 sm:col-span-2">
                <Label htmlFor="review-group-hsn">Default HSN / SAC</Label>
                <Input
                  id="review-group-hsn"
                  value={String(fields.defaultHsnSac ?? "")}
                  onChange={(e) => setField("defaultHsnSac", e.target.value)}
                  className="border-ai/40 tabular-nums"
                />
              </div>
              <label className="flex items-center justify-between gap-3 rounded-control border border-ai/30 px-3 py-2 sm:col-span-2">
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
            </div>
          )}

          {activeItem.entityType === "party" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1 sm:col-span-2">
                <Label htmlFor="review-party-name">Party name *</Label>
                <Input
                  id="review-party-name"
                  value={String(fields.name ?? "")}
                  onChange={(e) => setField("name", e.target.value)}
                  className="border-ai/40"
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
                  <SelectTrigger id="review-party-role" className="border-ai/40">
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
                  className="border-ai/40 tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="review-party-state">State code</Label>
                <Input
                  id="review-party-state"
                  value={String(fields.stateCode ?? "")}
                  onChange={(e) => setField("stateCode", e.target.value)}
                  className="border-ai/40 tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="review-party-phone">Phone</Label>
                <Input
                  id="review-party-phone"
                  value={String(fields.phone ?? "")}
                  onChange={(e) => setField("phone", e.target.value)}
                  className="border-ai/40 tabular-nums"
                />
              </div>
            </div>
          )}

          {activeItem.entityType === "draft_invoice" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1 sm:col-span-2">
                <Label htmlFor="review-inv-party">Party *</Label>
                <Input
                  id="review-inv-party"
                  value={String(fields.partyName ?? "")}
                  onChange={(e) => setField("partyName", e.target.value)}
                  className="border-ai/40"
                />
              </div>
              <div className="flex flex-col gap-1 sm:col-span-2">
                <Label htmlFor="review-inv-item">Item / Service *</Label>
                <Input
                  id="review-inv-item"
                  value={String(fields.itemName ?? "")}
                  onChange={(e) => setField("itemName", e.target.value)}
                  className="border-ai/40"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="review-inv-qty">Quantity</Label>
                <Input
                  id="review-inv-qty"
                  value={String(fields.quantity ?? "1")}
                  onChange={(e) => setField("quantity", e.target.value)}
                  className="border-ai/40 tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="review-inv-rate">Rate (₹)</Label>
                <Input
                  id="review-inv-rate"
                  value={String(fields.rate ?? "0.00")}
                  onChange={(e) => setField("rate", e.target.value)}
                  className="border-ai/40 tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="review-inv-date">Voucher Date</Label>
                <Input
                  id="review-inv-date"
                  value={String(fields.date ?? "")}
                  onChange={(e) => setField("date", e.target.value)}
                  className="border-ai/40 tabular-nums"
                />
              </div>
              <div className="flex items-end pb-2 text-xs text-muted-foreground">
                Saves strictly as Draft (nothing auto-posted).
              </div>
            </div>
          )}
        </DialogPanel>

        <DialogFooter>
          <Button
            type="button"
            variant="tertiary"
            disabled={saving}
            onClick={() => discardChange(activeItem.stagedId)}
          >
            Discard
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={saving}
            onClick={closeReview}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={saving}
            disabled={saving}
            data-testid="workspace-review-save-btn"
            onClick={() => void handleSave()}
          >
            Save / Confirm
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
