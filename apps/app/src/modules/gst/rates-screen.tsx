"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatDate } from "@coridawn/i18n";
import type { TaxRateRecord } from "@coridawn/services/gst";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@coridawn/ui/components/ui/alert-dialog";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  DataTable,
  type DataTableColumn,
} from "@coridawn/ui/components/ui/data-table";
import { Button } from "@coridawn/ui/components/ui/button";
import { DateField } from "@coridawn/ui/components/ui/date-field";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  EditIcon,
  PlusIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  addTaxRateAction,
  deleteTaxRateAction,
  updateTaxRateAction,
  verifyTaxRateAction,
} from "@/app/(shell)/gst/actions";

const EMPTY = {
  label: "",
  rate: "",
  cess: "0.00",
  hsnSac: "",
  sourceUrl: "",
  effectiveFrom: new Date().toISOString().slice(0, 10),
};

export function RatesScreen({
  rates,
  canWrite,
}: {
  rates: TaxRateRecord[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState(EMPTY);
  const [editingRate, setEditingRate] = useState<TaxRateRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaxRateRecord | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const toggle = useCallback(
    (rate: TaxRateRecord) => {
      startTransition(async () => {
        const result = await verifyTaxRateAction(rate.id, !rate.verified);
        if (result.ok) {
          setNotice(
            rate.verified
              ? `"${rate.label}" is no longer marked verified.`
              : `"${rate.label}" is marked verified.`,
          );
          router.refresh();
        } else {
          setError(result.error);
        }
      });
    },
    [router, startTransition],
  );

  const unverified = rates.filter(
    (rate) => !rate.verified || rate.devPlaceholder,
  );
  const columns = useMemo<DataTableColumn<TaxRateRecord>[]>(
    () => [
      {
        id: "name",
        header: "Name",
        dataType: "text",
        sortable: true,
        sortValue: (rate) => rate.label,
        cell: (rate) => (
          <span className="text-xs font-medium text-foreground">{rate.label}</span>
        ),
      },
      {
        id: "rate",
        header: "Rate",
        dataType: "percent",
        align: "right",
        sortable: true,
        sortValue: (rate) => rate.rate,
        cell: (rate) => <span className="text-xs">{rate.rate}%</span>,
      },
      {
        id: "cess",
        header: "Cess",
        dataType: "percent",
        align: "right",
        sortable: true,
        sortValue: (rate) => rate.cess,
        cell: (rate) => <span className="text-xs">{rate.cess}%</span>,
      },
      {
        id: "hsn-sac",
        header: "HSN/SAC",
        dataType: "tax",
        sortable: true,
        sortValue: (rate) => rate.hsnSac ?? "",
        cell: (rate) => (
          <span className="tabular-nums text-xs">{rate.hsnSac ?? "—"}</span>
        ),
      },
      {
        id: "from",
        header: "From",
        dataType: "date",
        sortable: true,
        sortValue: (rate) => rate.effectiveFrom,
        cell: (rate) => (
          <span className="text-xs tabular-nums">
            {formatDate(rate.effectiveFrom)}
          </span>
        ),
      },
      {
        id: "source",
        header: "Source",
        dataType: "reference",
        cell: (rate) =>
          rate.sourceUrl ? (
            <a
              className="underline text-xs text-foreground hover:text-primary"
              href={rate.sourceUrl}
              rel="noopener noreferrer"
              target="_blank"
            >
              Official notification
            </a>
          ) : (
            "—"
          ),
      },
      {
        id: "status",
        header: "Status",
        dataType: "status",
        sortable: true,
        sortValue: (rate) =>
          rate.verified && !rate.devPlaceholder ? "Verified" : "Not verified",
        cell: (rate) =>
          rate.verified && !rate.devPlaceholder ? (
            <Badge variant="success-light">Verified</Badge>
          ) : (
            <Badge variant="warning-light">Not verified</Badge>
          ),
      },
      {
        id: "verified",
        header: "Verified",
        align: "right",
        cell: (rate) => (
          <Switch
            aria-label={`Mark ${rate.label} verified`}
            checked={rate.verified}
            disabled={!canWrite || pending}
            onCheckedChange={() => toggle(rate)}
          />
        ),
      },
      {
        id: "actions",
        header: "",
        align: "right",
        cell: (rate) =>
          canWrite ? (
            <div className="flex items-center justify-end gap-1">
              <Button
                type="button"
                size="icon"
                shape="control"
                variant="tertiary"
                aria-label={`Edit tax rate ${rate.label}`}
                disabled={pending}
                onClick={() => {
                  setError(null);
                  setEditingRate(rate);
                  setForm({
                    label: rate.label,
                    rate: rate.rate,
                    cess: rate.cess,
                    hsnSac: rate.hsnSac ?? "",
                    sourceUrl: rate.sourceUrl ?? "",
                    effectiveFrom: rate.effectiveFrom,
                  });
                  setOpen(true);
                }}
              >
                <EditIcon aria-hidden="true" className="size-3.5" />
              </Button>
              <Button
                type="button"
                size="icon"
                shape="control"
                variant="tertiary"
                aria-label={`Delete tax rate ${rate.label}`}
                disabled={pending}
                onClick={() => setDeleteTarget(rate)}
              >
                <TrashIcon aria-hidden="true" className="size-3.5" />
              </Button>
            </div>
          ) : null,
      },
    ],
    [canWrite, pending, toggle],
  );

  function save() {
    setError(null);
    startTransition(async () => {
      const payload = {
        label: form.label.trim(),
        rate: form.rate.trim(),
        cess: form.cess.trim() || "0.00",
        hsnSac: form.hsnSac.trim() || null,
        sourceUrl: form.sourceUrl.trim() || null,
        effectiveFrom: form.effectiveFrom,
      };
      const result = editingRate
        ? await updateTaxRateAction(editingRate.id, payload)
        : await addTaxRateAction(payload);
      if (result.ok) {
        setOpen(false);
        setEditingRate(null);
        setForm(EMPTY);
        setNotice(
          editingRate
            ? "Tax rate updated."
            : "The rate was added. Mark it verified once you have checked it.",
        );
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  function confirmDeleteRate() {
    if (!deleteTarget) return;
    setError(null);
    startTransition(async () => {
      const res = await deleteTaxRateAction(deleteTarget.id);
      if (!res.ok) {
        setError(res.error);
        setDeleteTarget(null);
        return;
      }
      if (res.data.blocked) {
        setError(res.data.reason ?? "This tax rate is currently in use.");
        setDeleteTarget(null);
        return;
      }
      setNotice(`Removed "${deleteTarget.label}".`);
      setDeleteTarget(null);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {unverified.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-badge-warning-border bg-badge-warning px-4 py-3 text-xs text-badge-warning-foreground">
          <AlertTriangleIcon aria-hidden="true" className="size-4 shrink-0" />
          <span>
            Rates not verified. {unverified.length} rate
            {unverified.length === 1 ? " is" : "s are"} still a placeholder or
            waiting for a check. Open the official notification and confirm the
            rate before you rely on it.
          </span>
        </div>
      )}

      {notice && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <CheckCircle2Icon aria-hidden="true" />
          {notice}
        </p>
      )}
      {error && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}

      <section className="rounded-lg border bg-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-muted/40 border-b">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider">
              Your tax rates
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              A rate is only used when a line picks it. Nothing is assumed.
            </p>
          </div>
          {canWrite && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setEditingRate(null);
                setForm(EMPTY);
                setOpen(true);
              }}
            >
              <PlusIcon aria-hidden="true" className="size-3.5" />
              Add rate
            </Button>
          )}
        </div>
        {rates.length === 0 ? (
          <EmptyState
            illustration="compliance-gst-empty"
            title="No tax rates yet"
            description="No rates yet. Add the ones that apply to you."
          />
        ) : (
          <DataTable
            embedded
            searchable
            searchPlaceholder="Search tax rates..."
            density="comfortable"
            data={rates}
            columns={columns}
            getRowId={(rate) => rate.id}
            emptyTitle="No tax rates"
            emptyDescription="Add GST/IGST rates for your company."
          />
        )}
      </section>

      <p className="text-xs text-muted-foreground">
        The placeholders are a starting point, not a claim. Check the rate and
        its effective date on the CBIC notification, then mark it verified.
      </p>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!pending && !next) {
            setOpen(false);
            setEditingRate(null);
          }
        }}
      >
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingRate ? "Edit tax rate" : "Add a tax rate"}
            </DialogTitle>
            <DialogDescription>
              Record the rate as it appears in the notification. Leave the
              source blank only when you cannot find it.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="rate-label">Name</Label>
              <Input
                id="rate-label"
                onChange={(event) =>
                  setForm({ ...form, label: event.target.value })
                }
                placeholder="GST 18%"
                value={form.label}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="rate-value">Rate %</Label>
                <Input
                  id="rate-value"
                  inputMode="decimal"
                  onChange={(event) =>
                    setForm({ ...form, rate: event.target.value })
                  }
                  placeholder="18.00"
                  value={form.rate}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="rate-cess">Cess %</Label>
                <Input
                  id="rate-cess"
                  inputMode="decimal"
                  onChange={(event) =>
                    setForm({ ...form, cess: event.target.value })
                  }
                  value={form.cess}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="rate-hsn">HSN/SAC</Label>
                <Input
                  id="rate-hsn"
                  onChange={(event) =>
                    setForm({ ...form, hsnSac: event.target.value })
                  }
                  placeholder="Optional"
                  value={form.hsnSac}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="rate-from">Effective from</Label>
                <DateField
                  id="rate-from"
                  value={form.effectiveFrom}
                  onChange={(val: string) =>
                    setForm({ ...form, effectiveFrom: val })
                  }
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="rate-source">Source link</Label>
              <Input
                id="rate-source"
                onChange={(event) =>
                  setForm({ ...form, sourceUrl: event.target.value })
                }
                placeholder="https://cbic-gst.gov.in/"
                value={form.sourceUrl}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Close
            </Button>
            <Button
              type="button"
              disabled={
                pending || form.label.trim() === "" || form.rate.trim() === ""
              }
              onClick={save}
            >
              {editingRate ? "Save changes" : "Save rate"}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(next) => {
          if (!pending && !next) setDeleteTarget(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget?.label}?</AlertDialogTitle>
            <AlertDialogDescription>
              Unused tax rates are deleted permanently. Rates referenced by
              items, vouchers, or GST documents cannot be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={pending}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              tone="critical"
              size="sm"
              disabled={pending}
              loading={pending}
              onClick={confirmDeleteRate}
            >
              Delete rate
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </div>
  );
}
