"use client";

import { useState, useTransition } from "react";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import type { GateResult } from "@/lib/tenant-gate";
import {
  createFiscalYearAction,
  setFiscalYearClosedAction,
  type FiscalYearSettingsData,
} from "@/app/(shell)/settings/[[...section]]/actions";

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

  function createYear() {
    setError(null);
    startTransition(async () => {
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
    });
  }

  function updateYearStatus() {
    if (!statusChange) return;
    setError(null);
    startTransition(async () => {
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
    });
  }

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

      <section className="rounded-lg border bg-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">
            Financial years
          </h2>
        </div>
        <div>
          {years.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-th">Name</TableHead>
                  <TableHead className="text-th">Start date</TableHead>
                  <TableHead className="text-th">End date</TableHead>
                  <TableHead className="text-th">Status</TableHead>
                  {canManage && (
                    <TableHead className="text-th text-end">Actions</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {years.map((year) => (
                  <TableRow key={year.id}>
                    <TableCell className="font-medium text-table">
                      {year.name}
                    </TableCell>
                    <TableCell className="tabular-nums text-table">
                      {year.startDate}
                    </TableCell>
                    <TableCell className="tabular-nums text-table">
                      {year.endDate}
                    </TableCell>
                    <TableCell className="text-table">
                      {year.isClosed ? "Closed" : "Open"}
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-end">
                        <Button
                          aria-label={`${year.isClosed ? "Reopen" : "Close"} ${year.name}`}
                          disabled={pending}
                          onClick={() => setStatusChange(year)}
                          size="sm"
                          variant={year.isClosed ? "outline" : "ghost"}
                        >
                          {year.isClosed ? "Reopen" : "Close"}
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">
              No financial years are configured for this company.
            </p>
          )}
        </div>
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
                variant="outline"
              >
                {pending ? "Creating…" : "Create financial year"}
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
              disabled={pending}
              onClick={() => setStatusChange(null)}
              size="sm"
              variant="outline"
            >
              Cancel
            </Button>
            <Button
              disabled={pending}
              onClick={updateYearStatus}
              size="sm"
              variant={statusChange?.isClosed ? "default" : "destructive"}
            >
              {pending
                ? "Saving…"
                : statusChange?.isClosed
                  ? "Reopen financial year"
                  : "Close financial year"}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
