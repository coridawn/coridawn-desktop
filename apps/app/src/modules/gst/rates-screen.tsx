"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { formatDate } from "@indisoftpro/i18n";
import type { TaxRateRecord } from "@indisoftpro/services/gst";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@indisoftpro/ui/components/ui/alert-dialog";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridTable } from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { DateField } from "@indisoftpro/ui/components/ui/date-field";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  EditIcon,
  PlusIcon,
  TrashIcon,
} from "@indisoftpro/ui/components/ui/icons";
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
  const columns = useMemo<
    ColumnDef<DataGridFeatures, TaxRateRecord, unknown>[]
  >(
    () => [
      {
        id: "name",
        accessorFn: (rate) => rate.label,
        header: "Name",
        cell: ({ row }) => (
          <span className="text-xs font-medium">{row.original.label}</span>
        ),
      },
      {
        id: "rate",
        accessorFn: (rate) => rate.rate,
        header: "Rate",
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        cell: ({ row }) => (
          <span className="text-xs">{row.original.rate}%</span>
        ),
      },
      {
        id: "cess",
        accessorFn: (rate) => rate.cess,
        header: "Cess",
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        cell: ({ row }) => (
          <span className="text-xs">{row.original.cess}%</span>
        ),
      },
      {
        id: "hsn-sac",
        accessorFn: (rate) => rate.hsnSac ?? "",
        header: "HSN/SAC",
        cell: ({ row }) => (
          <span className="tabular-nums text-xs">
            {row.original.hsnSac ?? "—"}
          </span>
        ),
      },
      {
        id: "from",
        accessorFn: (rate) => rate.effectiveFrom,
        header: "From",
        cell: ({ row }) => (
          <span className="text-xs">
            {formatDate(row.original.effectiveFrom)}
          </span>
        ),
      },
      {
        id: "source",
        accessorFn: (rate) => rate.sourceUrl ?? "",
        header: "Source",
        cell: ({ row }) =>
          row.original.sourceUrl ? (
            <a
              className="underline text-xs"
              href={row.original.sourceUrl}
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
        accessorFn: (rate) =>
          rate.verified && !rate.devPlaceholder ? "Verified" : "Not verified",
        header: "Status",
        cell: ({ row }) =>
          row.original.verified && !row.original.devPlaceholder ? (
            <Badge variant="success">Verified</Badge>
          ) : (
            <Badge variant="warning">Not verified</Badge>
          ),
      },
      {
        id: "verified",
        accessorFn: (rate) => rate.verified,
        header: "Verified",
        meta: { headerClassName: "text-right", cellClassName: "text-right" },
        cell: ({ row }) => (
          <Switch
            aria-label={`Mark ${row.original.label} verified`}
            checked={row.original.verified}
            disabled={!canWrite || pending}
            onCheckedChange={() => toggle(row.original)}
          />
        ),
        enableSorting: false,
      },
      {
        id: "actions",
        header: "",
        meta: { headerClassName: "text-right", cellClassName: "text-right" },
        enableSorting: false,
        cell: ({ row }) =>
          canWrite ? (
            <div className="flex items-center justify-end gap-1">
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label={`Edit tax rate ${row.original.label}`}
                disabled={pending}
                onClick={() => {
                  setError(null);
                  setEditingRate(row.original);
                  setForm({
                    label: row.original.label,
                    rate: row.original.rate,
                    cess: row.original.cess,
                    hsnSac: row.original.hsnSac ?? "",
                    sourceUrl: row.original.sourceUrl ?? "",
                    effectiveFrom: row.original.effectiveFrom,
                  });
                  setOpen(true);
                }}
              >
                <EditIcon aria-hidden="true" className="size-3.5" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label={`Delete tax rate ${row.original.label}`}
                disabled={pending}
                onClick={() => setDeleteTarget(row.original)}
              >
                <TrashIcon aria-hidden="true" className="size-3.5" />
              </Button>
            </div>
          ) : null,
      },
    ],
    [canWrite, pending, toggle],
  );
  const table = useTable({
    features: dataGridFeatures,
    data: rates,
    columns,
    getRowId: (rate) => rate.id,
  });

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
          <CheckCircle2Icon aria-hidden="true" className="size-4" />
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
          <p className="px-4 py-6 text-xs text-muted-foreground">
            No rates yet. Add the ones that apply to you.
          </p>
        ) : (
          <DataGrid table={table} recordCount={rates.length}>
            <DataGridContainer>
              <DataGridScrollArea>
                <DataGridTable />
              </DataGridScrollArea>
            </DataGridContainer>
          </DataGrid>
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
              variant="primary" tone="critical"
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
