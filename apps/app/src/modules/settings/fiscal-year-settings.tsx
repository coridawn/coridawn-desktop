"use client";

import { useMemo, useState, useTransition } from "react";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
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
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@indisoftpro/ui/components/reui/data-grid/data-grid-column-header";
import { DataGridPagination } from "@indisoftpro/ui/components/reui/data-grid/data-grid-pagination";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import type { GateResult } from "@/lib/tenant-gate";
import {
  closeAndRolloverFiscalYearAction,
  createFiscalYearAction,
  setFiscalYearClosedAction,
  type FiscalYearRow,
  type FiscalYearSettingsData,
} from "@/app/(shell)/settings/[[...section]]/actions";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";

type YearStatusChange = {
  id: string;
  name: string;
  isClosed: boolean;
};

export function FiscalYearSettings({
  initial,
}: {
  initial: GateResult<FiscalYearSettingsData>;
}) {
  const [pending, startTransition] = useTransition();
  const [years, setYears] = useState(initial.ok ? initial.data.years : []);
  const canManage = initial.ok && initial.data.canManage;
  const [statusChange, setStatusChange] = useState<YearStatusChange | null>(
    null,
  );
  const [form, setForm] = useState({
    name: "",
    startDate: "",
    endDate: "",
  });
  const [error, setError] = useState(initial.ok ? null : initial.error);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<
    "create" | "close-transfer" | "status" | null
  >(null);

  function createYear() {
    setError(null);
    setPendingAction("create");
    startTransition(async () => {
      try {
        const result = await createFiscalYearAction(form);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setYears((current) =>
          [...current, result.data].sort((a, b) =>
            a.startDate.localeCompare(b.startDate),
          ),
        );
        setForm({ name: "", startDate: "", endDate: "" });
      } finally {
        setPendingAction(null);
      }
    });
  }

  function updateYearStatus(withClosingTransfer = false) {
    if (!statusChange) return;
    setError(null);
    setNotice(null);
    setPendingAction(
      withClosingTransfer && !statusChange.isClosed
        ? "close-transfer"
        : "status",
    );
    startTransition(async () => {
      try {
        if (withClosingTransfer && !statusChange.isClosed) {
          const res = await closeAndRolloverFiscalYearAction(statusChange.id);
          if (!res.ok) {
            setError(res.error);
            return;
          }
          setYears((current) =>
            current.map((year) =>
              year.id === res.data.closedYear.id ? res.data.closedYear : year,
            ),
          );
          setNotice(
            res.data.closingVoucherNumber
              ? `Closed ${res.data.closedYear.name} and posted P&L transfer ${res.data.closingVoucherNumber} (Net: ₹${res.data.netProfitOrLoss}).`
              : `Closed ${res.data.closedYear.name} (zero P&L movement). Next FY is ready.`,
          );
          setStatusChange(null);
          return;
        }

        const result = await setFiscalYearClosedAction({
          id: statusChange.id,
          isClosed: !statusChange.isClosed,
        });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setYears((current) =>
          current.map((year) =>
            year.id === result.data.id ? result.data : year,
          ),
        );
        setStatusChange(null);
      } finally {
        setPendingAction(null);
      }
    });
  }

  const columns = useMemo<
    ColumnDef<DataGridFeatures, FiscalYearRow, unknown>[]
  >(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Name" />
        ),
      },
      {
        accessorKey: "startDate",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Start date" />
        ),
      },
      {
        accessorKey: "endDate",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="End date" />
        ),
      },
      {
        accessorKey: "isClosed",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Status" />
        ),
        cell: ({ row }) => (row.original.isClosed ? "Closed" : "Open"),
      },
      ...(canManage
        ? [
            {
              id: "actions",
              header: "Actions",
              enableSorting: false,
              cell: ({ row }) => (
                <Button
                  type="button"
                  aria-label={`${row.original.isClosed ? "Reopen" : "Close"} ${row.original.name}`}
                  disabled={pending}
                  onClick={() => setStatusChange(row.original)}
                  size="sm"
                  variant={row.original.isClosed ? "secondary" : "tertiary"}
                >
                  {row.original.isClosed ? "Reopen" : "Close"}
                </Button>
              ),
            } satisfies ColumnDef<DataGridFeatures, FiscalYearRow, unknown>,
          ]
        : []),
    ],
    [canManage, pending],
  );
  const table = useTable({
    features: dataGridFeatures,
    data: years,
    columns,
    getRowId: (year) => year.id,
  });

  if (!initial.ok) {
    return (
      <p className="text-sm text-destructive" role="alert">
        {error}
      </p>
    );
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="text-sm text-foreground" role="status">
          {notice}
        </p>
      )}

      <section className="rounded-lg border bg-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">
            Financial years
          </h2>
        </div>
        <DataGrid
          table={table}
          recordCount={years.length}
          emptyMessage="No financial years are configured for this company."
          tableLayout={{
            ...RECORD_TABLE_LAYOUT,
            columnsResizable: true,
            columnsVisibility: false,
          }}
        >
          <DataGridContainer>
            <DataGridScrollArea>
              <DataGridTable />
            </DataGridScrollArea>
          </DataGridContainer>
          <div className="border-t border-border px-3.5">
            <DataGridPagination />
          </div>
        </DataGrid>
      </section>

      {canManage && (
        <section className="rounded-lg border bg-card p-4">
          <div className="mb-3">
            <h2 className="text-sm font-semibold tracking-tight text-foreground">
              Add financial year
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="fiscal-year-name">Name</Label>
              <Input
                autoComplete="off"
                id="fiscal-year-name"
                maxLength={100}
                placeholder="FY 2026-27"
                onChange={(event) =>
                  setForm({ ...form, name: event.target.value })
                }
                value={form.name}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="fiscal-year-start-date">Start date</Label>
              <DateField
                id="fiscal-year-start-date"
                label="Start date"
                onChange={(val: string) =>
                  setForm((prev) => ({ ...prev, startDate: val }))
                }
                value={form.startDate}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="fiscal-year-end-date">End date</Label>
              <DateField
                id="fiscal-year-end-date"
                label="End date"
                onChange={(val: string) =>
                  setForm((prev) => ({ ...prev, endDate: val }))
                }
                value={form.endDate}
              />
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-3">
              Enter the exact period for this company. Dates must not overlap an
              existing financial year.
            </p>
            <div className="sm:col-span-3">
              <Button
                disabled={
                  pending ||
                  !form.name.trim() ||
                  !form.startDate ||
                  !form.endDate
                }
                onClick={createYear}
                size="sm"
                variant="secondary"
                loading={pendingAction === "create"}
              >
                Create financial year
              </Button>
            </div>
          </div>
        </section>
      )}

      <Dialog
        open={Boolean(statusChange)}
        onOpenChange={(open) => {
          if (!open) setStatusChange(null);
        }}
      >
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {statusChange
                ? `${statusChange.isClosed ? "Reopen" : "Close"} financial year?`
                : "Update financial year"}
            </DialogTitle>
            <DialogDescription>
              {statusChange
                ? statusChange.isClosed
                  ? `${statusChange.name} will accept transactions again.`
                  : `${statusChange.name} will be locked against new drafts, edits, and posting. No closing entries or balance carry-forward will be generated.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              disabled={pending}
              onClick={() => setStatusChange(null)}
              size="sm"
              variant="secondary"
            >
              Cancel
            </Button>
            {statusChange && !statusChange.isClosed && (
              <Button
                type="button"
                disabled={pending}
                onClick={() => updateYearStatus(true)}
                size="sm"
                variant="secondary"
                loading={pendingAction === "close-transfer"}
              >
                Close & transfer P&L
              </Button>
            )}
            <Button
              type="button"
              disabled={pending}
              onClick={() => updateYearStatus(false)}
              size="sm"
              variant="primary"
              tone={statusChange?.isClosed ? "neutral" : "critical"}
              loading={pendingAction === "status"}
            >
              {statusChange?.isClosed
                ? "Reopen financial year"
                : "Lock period only"}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
