"use client";

import { useState, useTransition } from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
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

      <section className="rounded-lg border bg-card">
        <div className="border-b bg-muted/40 px-4 py-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider">
            Financial years
          </h2>
        </div>
        <div className="p-4">
          {years.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Start date</TableHead>
                  <TableHead>End date</TableHead>
                  <TableHead>Status</TableHead>
                  {canManage && (
                    <TableHead className="text-end">Actions</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {years.map((year) => (
                  <TableRow key={year.id}>
                    <TableCell className="font-medium">{year.name}</TableCell>
                    <TableCell className="font-mono">
                      {year.startDate}
                    </TableCell>
                    <TableCell className="font-mono">{year.endDate}</TableCell>
                    <TableCell>{year.isClosed ? "Closed" : "Open"}</TableCell>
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
        <section className="rounded-lg border bg-card">
          <div className="border-b bg-muted/40 px-4 py-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider">
              Add financial year
            </h2>
          </div>
          <div className="grid gap-4 p-4 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="fiscal-year-name">Name</Label>
              <Input
                autoComplete="off"
                id="fiscal-year-name"
                maxLength={100}
                onChange={(event) =>
                  setForm({ ...form, name: event.target.value })
                }
                value={form.name}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="fiscal-year-start">Start date</Label>
              <Input
                id="fiscal-year-start"
                onChange={(event) =>
                  setForm({ ...form, startDate: event.target.value })
                }
                type="date"
                value={form.startDate}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="fiscal-year-end">End date</Label>
              <Input
                id="fiscal-year-end"
                onChange={(event) =>
                  setForm({ ...form, endDate: event.target.value })
                }
                type="date"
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
