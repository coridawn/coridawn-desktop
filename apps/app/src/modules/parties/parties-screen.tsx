"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import type {
  PartyInput,
  PartyRow,
  PartySide,
} from "@indisoftpro/services/parties";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { EditIcon } from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { SavedViewTabs } from "@indisoftpro/ui/components/patterns/saved-view-tabs";
import { DataToolbar } from "@indisoftpro/ui/components/patterns/data-toolbar";
import {
  checkGstinAction,
  createPartyAction,
  importPartiesAction,
  previewPartiesAction,
  savePartyAction,
  type GstinCheck,
} from "@/app/(shell)/parties/actions";

type PartyUpload = { name: string; text?: string; base64?: string };

function readPartyFile(file: File): Promise<PartyUpload> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(reader.error ?? new Error("The file could not be read."));
    if (/\.xlsx$/i.test(file.name)) {
      reader.onload = () => {
        const value = String(reader.result ?? "");
        resolve({
          name: file.name,
          base64: value.includes(",")
            ? value.slice(value.indexOf(",") + 1)
            : value,
        });
      };
      reader.readAsDataURL(file);
    } else {
      reader.onload = () =>
        resolve({ name: file.name, text: String(reader.result ?? "") });
      reader.readAsText(file);
    }
  });
}

export function PartiesScreen({
  rows,
  side,
  search: initialSearch,
  asOf: _asOf,
  canWrite,
}: {
  rows: PartyRow[];
  side: PartySide | "all";
  search: string;
  asOf: string;
  canWrite: boolean;
}) {
  const [editing, setEditing] = useState<PartyRow | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [search, setSearch] = useState(initialSearch);
  const [density, setDensity] = useState<"comfortable" | "compact">(
    "comfortable",
  );
  const [activeTab, setActiveTab] = useState<string>(
    side === "debtor" ? "customers" : side === "creditor" ? "suppliers" : "all",
  );

  const customerCount = rows.filter((r) => r.side === "debtor").length;
  const supplierCount = rows.filter((r) => r.side === "creditor").length;
  const overdueCount = rows.filter((r) =>
    new Decimal(r.overdue).greaterThan(0),
  ).length;

  const tabs = [
    { id: "customers", label: "Customers", count: customerCount },
    { id: "suppliers", label: "Suppliers", count: supplierCount },
    { id: "all", label: "All", count: rows.length },
    { id: "overdue", label: "Overdue", count: overdueCount },
  ];

  const filteredRows = rows.filter((r) => {
    if (activeTab === "customers" && r.side !== "debtor") return false;
    if (activeTab === "suppliers" && r.side !== "creditor") return false;
    if (activeTab === "overdue" && !new Decimal(r.overdue).greaterThan(0))
      return false;

    if (search.trim()) {
      const q = search.toLowerCase();
      const matchName = r.name.toLowerCase().includes(q);
      const matchPhone = r.phone?.toLowerCase().includes(q);
      const matchGstin = r.gstin?.toLowerCase().includes(q);
      if (!matchName && !matchPhone && !matchGstin) return false;
    }
    return true;
  });

  function exportCsv() {
    const header = "Name,Type,Phone,GSTIN,Outstanding,Overdue,Last Entry\n";
    const body = filteredRows
      .map(
        (r) =>
          `"${r.name.replace(/"/g, '""')}","${r.side === "debtor" ? "Customer" : "Supplier"}","${r.phone ?? ""}","${r.gstin ?? ""}","${r.outstanding}","${r.overdue}","${r.lastEntryDate ?? ""}"`,
      )
      .join("\n");
    const blob = new Blob([header + body], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `parties-${activeTab}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Saved View Tabs */}
      <SavedViewTabs
        value={activeTab}
        tabs={tabs}
        onValueChange={setActiveTab}
      />

      {/* Toolbar */}
      <DataToolbar
        search={search}
        onSearchChange={setSearch}
        searchAriaLabel="Search parties"
        searchPlaceholder="Search customers & suppliers by name, phone or GSTIN..."
        density={density}
        onDensityChange={setDensity}
        onExportCsv={exportCsv}
      >
        {canWrite && (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="min-h-10 sm:min-h-8"
              onClick={() => setImportOpen(true)}
            >
              Import CSV/Excel
            </Button>
            <Button
              size="sm"
              data-primary-cta=""
              className="min-h-10 sm:min-h-8"
              onClick={() => setCreateOpen(true)}
            >
              New party
            </Button>
          </div>
        )}
      </DataToolbar>

      {/* Main Table */}
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
        <Table>
          <TableHeader className="bg-surface-subdued">
            <TableRow>
              <TableHead className="text-th">Party</TableHead>
              <TableHead className="text-th">Contact</TableHead>
              <TableHead className="text-th text-end">Balance</TableHead>
              <TableHead className="text-th text-end">Overdue</TableHead>
              <TableHead className="text-th text-end">Last entry</TableHead>
              {canWrite && (
                <TableHead className="text-th text-end">Actions</TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredRows.map((party) => {
              const initials =
                party.name
                  .split(" ")
                  .map((w) => w[0])
                  .filter(Boolean)
                  .slice(0, 2)
                  .join("")
                  .toUpperCase() || "PA";
              const hasOutstanding = new Decimal(party.outstanding).greaterThan(
                0,
              );
              const hasOverdue = new Decimal(party.overdue).greaterThan(0);
              const rowHeight = density === "compact" ? "h-8" : "h-10";

              return (
                <TableRow
                  key={party.accountId}
                  className={`${rowHeight} hover:bg-muted/30`}
                >
                  <TableCell className="text-table">
                    <div className="flex items-center gap-2.5">
                      <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground">
                        {initials}
                      </div>
                      <div className="flex flex-col min-w-0">
                        <Link
                          className="font-medium text-foreground hover:underline truncate"
                          href={`/parties/${party.accountId}`}
                        >
                          {party.name}
                        </Link>
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span className="capitalize">
                            {party.side === "debtor" ? "Customer" : "Supplier"}
                          </span>
                          {party.gstin && <span>• {party.gstin}</span>}
                        </div>
                      </div>
                    </div>
                  </TableCell>

                  <TableCell className="text-table text-muted-foreground">
                    {party.phone ?? party.email ?? "—"}
                  </TableCell>

                  <TableCell className="text-end text-table tabular-nums">
                    {hasOutstanding ? (
                      <div className="flex flex-col items-end">
                        <span className="font-medium">
                          <Money value={party.outstanding} tabular />
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {party.side === "debtor" ? "owes you" : "you owe"}
                        </span>
                      </div>
                    ) : (
                      <span className="text-muted-foreground text-xs">
                        Settled
                      </span>
                    )}
                  </TableCell>

                  <TableCell className="text-end text-table tabular-nums">
                    {hasOverdue ? (
                      <div className="flex flex-col items-end">
                        <span className="font-medium text-destructive">
                          <Money value={party.overdue} tabular />
                        </span>
                        <span className="text-xs text-destructive">
                          overdue
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Current
                      </span>
                    )}
                  </TableCell>

                  <TableCell className="text-end text-table tabular-nums">
                    {party.lastEntryDate ? (
                      <DateText value={party.lastEntryDate} />
                    ) : (
                      "—"
                    )}
                  </TableCell>

                  {canWrite && (
                    <TableCell className="text-end">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          aria-label={`Edit ${party.name}`}
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2 text-xs"
                          onClick={() => setEditing(party)}
                        >
                          <EditIcon aria-hidden="true" className="size-3.5" />
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 px-2 text-xs"
                          render={<Link href={`/parties/${party.accountId}`} />}
                        >
                          View
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
            {filteredRows.length === 0 && (
              <TableRow>
                <TableCell
                  className="py-8 text-center text-muted-foreground"
                  colSpan={canWrite ? 6 : 5}
                >
                  {search
                    ? `No party matches “${search}”.`
                    : "No parties in this view yet."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Edit Party Dialog */}
      <EditPartyDialog
        open={Boolean(editing)}
        party={editing}
        onOpenChange={(open) => !open && setEditing(null)}
      />

      {/* New Party Dialog */}
      <EditPartyDialog
        open={createOpen}
        party={null}
        onOpenChange={setCreateOpen}
      />

      {/* Import Dialog */}
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </div>
  );
}

function Row({
  label,
  id,
  children,
}: {
  label: string;
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

export function EditPartyDialog({
  open,
  party,
  onOpenChange,
}: {
  open: boolean;
  party: PartyRow | null;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [formSide, setFormSide] = useState<PartySide>(party?.side ?? "debtor");
  const [form, setForm] = useState<Partial<PartyInput>>(() => ({
    name: party?.name ?? "",
    gstin: party?.gstin ?? "",
    stateCode: party?.stateCode ?? "",
    email: party?.email ?? "",
    phone: party?.phone ?? "",
    address: party?.address ?? "",
    contactPerson: party?.contactPerson ?? "",
    bankName: party?.bankName ?? "",
    bankAccountNumber: party?.bankAccountNumber ?? "",
    bankIfsc: party?.bankIfsc ?? "",
    creditLimit: party?.creditLimit ?? "",
    creditPeriodDays: party?.creditPeriodDays ?? null,
    notes: party?.notes ?? "",
  }));
  const [error, setError] = useState<string | null>(null);
  const [gstinCheck, setGstinCheck] = useState<GstinCheck | null>(null);

  const [prevParty, setPrevParty] = useState(party);
  if (party !== prevParty) {
    setPrevParty(party);
    setForm({
      name: party?.name ?? "",
      gstin: party?.gstin ?? "",
      stateCode: party?.stateCode ?? "",
      email: party?.email ?? "",
      phone: party?.phone ?? "",
      address: party?.address ?? "",
      contactPerson: party?.contactPerson ?? "",
      bankName: party?.bankName ?? "",
      bankAccountNumber: party?.bankAccountNumber ?? "",
      bankIfsc: party?.bankIfsc ?? "",
      creditLimit: party?.creditLimit ?? "",
      creditPeriodDays: party?.creditPeriodDays ?? null,
      notes: party?.notes ?? "",
    });
    setFormSide(party?.side ?? "debtor");
    setError(null);
    setGstinCheck(null);
  }

  const set = (patch: Partial<PartyInput>) => setForm({ ...form, ...patch });

  function checkGstin() {
    const value = (form.gstin ?? "").trim();
    if (!value) return;
    startTransition(async () => {
      const result = await checkGstinAction(value);
      if (!result.ok) setError(result.error);
      else setGstinCheck(result.data);
    });
  }

  function save() {
    if (!form.name?.trim()) {
      setError("Please enter the party name.");
      return;
    }
    startTransition(async () => {
      const result = party
        ? await savePartyAction(party.accountId, {
            ...form,
            creditLimit: (form.creditLimit ?? "").trim() || null,
            gstin: (form.gstin ?? "").trim() || null,
          })
        : await createPartyAction(formSide, {
            ...form,
            name: form.name ?? "",
            creditLimit: (form.creditLimit ?? "").trim() || null,
            gstin: (form.gstin ?? "").trim() || null,
          });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onOpenChange(false)}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{party ? "Edit party" : "New party"}</DialogTitle>
          <DialogDescription>
            {party
              ? "These details print on documents and drive reminder drafts."
              : "Add a customer or supplier. You can link transactions immediately."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 overflow-y-auto p-6 pt-2 max-h-[70vh]">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          {!party && (
            <Row label="Type">
              <Select
                items={[
                  { value: "debtor", label: "Customer" },
                  { value: "creditor", label: "Supplier" },
                ]}
                value={formSide}
                onValueChange={(val) => val && setFormSide(val as PartySide)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="debtor">Customer</SelectItem>
                  <SelectItem value="creditor">Supplier</SelectItem>
                </SelectPopup>
              </Select>
            </Row>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Row label="Name" id="party-name">
              <Input
                id="party-name"
                value={form.name ?? ""}
                onChange={(e) => set({ name: e.target.value })}
              />
            </Row>
            <Row label="Contact person" id="party-contact-person">
              <Input
                id="party-contact-person"
                value={form.contactPerson ?? ""}
                onChange={(e) => set({ contactPerson: e.target.value })}
              />
            </Row>
            <Row label="GSTIN" id="party-gstin">
              <div className="flex flex-col gap-1 w-full">
                <div className="flex gap-2">
                  <Input
                    id="party-gstin"
                    value={form.gstin ?? ""}
                    onChange={(e) => set({ gstin: e.target.value })}
                    onBlur={checkGstin}
                  />
                  {gstinCheck && (
                    <Badge variant={gstinCheck.valid ? "success" : "error"}>
                      {gstinCheck.valid
                        ? (gstinCheck.stateName ?? "Valid")
                        : "Invalid"}
                    </Badge>
                  )}
                </div>
                {gstinCheck && !gstinCheck.valid && gstinCheck.reason && (
                  <p
                    aria-live="polite"
                    className="text-xs text-destructive"
                    role="status"
                  >
                    {gstinCheck.reason}
                  </p>
                )}
              </div>
            </Row>
            <Row label="State code" id="party-state-code">
              <Input
                id="party-state-code"
                value={form.stateCode ?? ""}
                onChange={(e) => set({ stateCode: e.target.value })}
              />
            </Row>
            <Row label="Email" id="party-email">
              <Input
                id="party-email"
                value={form.email ?? ""}
                onChange={(e) => set({ email: e.target.value })}
              />
            </Row>
            <Row label="Phone" id="party-phone">
              <Input
                id="party-phone"
                value={form.phone ?? ""}
                onChange={(e) => set({ phone: e.target.value })}
              />
            </Row>
            <Row label="Credit limit" id="party-credit-limit">
              <Input
                id="party-credit-limit"
                inputMode="decimal"
                value={form.creditLimit ?? ""}
                onChange={(e) => set({ creditLimit: e.target.value })}
              />
            </Row>
            <Row label="Credit days" id="party-credit-days">
              <Input
                id="party-credit-days"
                inputMode="numeric"
                value={
                  form.creditPeriodDays === null
                    ? ""
                    : String(form.creditPeriodDays ?? "")
                }
                onChange={(e) =>
                  set({
                    creditPeriodDays: e.target.value.trim()
                      ? Number(e.target.value)
                      : null,
                  })
                }
              />
            </Row>
            <Row label="Bank name" id="party-bank-name">
              <Input
                id="party-bank-name"
                value={form.bankName ?? ""}
                onChange={(e) => set({ bankName: e.target.value })}
              />
            </Row>
            <Row label="Bank account" id="party-bank-account">
              <Input
                id="party-bank-account"
                value={form.bankAccountNumber ?? ""}
                onChange={(e) => set({ bankAccountNumber: e.target.value })}
              />
            </Row>
            <Row label="IFSC" id="party-ifsc">
              <Input
                id="party-ifsc"
                value={form.bankIfsc ?? ""}
                onChange={(e) => set({ bankIfsc: e.target.value })}
              />
            </Row>
            <Row label="Address" id="party-address">
              <Input
                id="party-address"
                value={form.address ?? ""}
                onChange={(e) => set({ address: e.target.value })}
              />
            </Row>
          </div>
        </div>
        <DialogFooter>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button disabled={isPending} size="sm" onClick={save}>
            {party ? "Save party" : "Create party"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function ImportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [reading, setReading] = useState(false);
  const [upload, setUpload] = useState<PartyUpload | null>(null);
  const [preview, setPreview] = useState<{
    rows: unknown[];
    problems: { line: number; message: string }[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    inserted: number;
    problems: { line: number; message: string }[];
  } | null>(null);

  function reset() {
    setUpload(null);
    setPreview(null);
    setError(null);
    setResult(null);
  }

  function chooseFile(file?: File | null) {
    if (!file) return;
    setError(null);
    setResult(null);
    setPreview(null);
    setReading(true);
    void readPartyFile(file)
      .then(async (next) => {
        setUpload(next);
        const response = await previewPartiesAction(next);
        if (!response.ok) {
          setError(response.error);
          return;
        }
        setPreview(response.data);
      })
      .catch((cause: unknown) =>
        setError(
          cause instanceof Error
            ? cause.message
            : "The file could not be read.",
        ),
      )
      .finally(() => {
        setReading(false);
      });
  }

  function runImport() {
    if (!upload) return;
    startTransition(async () => {
      setError(null);
      const outcome = await importPartiesAction(upload);
      if (!outcome.ok) {
        setError(outcome.error);
        return;
      }
      setResult(outcome.data);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>Import parties</DialogTitle>
          <DialogDescription>
            Upload a CSV or Excel file with Name, Side (Customer / Supplier),
            Phone, and GSTIN columns.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {result ? (
            <div className="flex flex-col gap-2 text-sm">
              <p className="font-medium text-success" role="status">
                Imported {result.inserted}{" "}
                {result.inserted === 1 ? "party" : "parties"}.
                {result.problems.length > 0
                  ? ` ${result.problems.length} row(s) need attention.`
                  : " No row errors."}
              </p>
              {result.problems.length > 0 && (
                <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                  <p className="font-medium text-foreground">
                    {result.problems.length} rows had issues:
                  </p>
                  <ul
                    aria-label="Party import row errors"
                    className="list-disc pl-4"
                  >
                    {result.problems.map((p, i) => (
                      <li key={i}>
                        Row {p.line}: {p.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor="party-import-file">File</Label>
                <Input
                  id="party-import-file"
                  type="file"
                  accept=".csv, .xlsx"
                  className="cursor-pointer"
                  disabled={reading || isPending}
                  onChange={(e) => chooseFile(e.target.files?.[0])}
                />
              </div>
              {preview && (
                <div className="flex flex-col gap-2">
                  <p className="text-sm" role="status">
                    Preview: {preview.rows.length} valid{" "}
                    {preview.rows.length === 1 ? "party" : "parties"}.
                    {preview.problems.length > 0
                      ? ` ${preview.problems.length} row(s) need attention.`
                      : " No row errors."}
                  </p>
                  {preview.problems.length > 0 && (
                    <ul
                      aria-label="Party import row errors"
                      className="list-disc pl-4 text-xs text-muted-foreground"
                    >
                      {preview.problems.map((p, i) => (
                        <li key={i}>
                          Row {p.line}: {p.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Done
          </Button>
          {!result && (
            <Button
              disabled={!upload || isPending || reading}
              size="sm"
              onClick={runImport}
            >
              {isPending
                ? "Importing…"
                : preview && preview.problems.length > 0
                  ? "Import valid rows"
                  : "Import"}
            </Button>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
