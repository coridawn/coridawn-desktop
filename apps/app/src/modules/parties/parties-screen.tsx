"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { AgeingBucket } from "@indisoftpro/contracts";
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
import { EditIcon, SearchIcon } from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  checkGstinAction,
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

const BUCKET_COLUMNS: { key: AgeingBucket; header: string }[] = [
  { key: "current", header: "Not due" },
  { key: "days_1_30", header: "1–30" },
  { key: "days_31_60", header: "31–60" },
  { key: "days_61_90", header: "61–90" },
  { key: "over_90", header: "90+" },
];

export function PartiesScreen({
  rows,
  side,
  search,
  asOf,
  canWrite,
}: {
  rows: PartyRow[];
  side: PartySide | "all";
  search: string;
  asOf: string;
  canWrite: boolean;
}) {
  const [editing, setEditing] = useState<PartyRow | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <div className="flex gap-1">
          {(["all", "debtor", "creditor"] as const).map((option) => {
            const query = new URLSearchParams();
            if (option !== "all") query.set("side", option);
            if (search) query.set("q", search);
            return (
              <Button
                key={option}
                size="sm"
                variant={side === option ? "default" : "outline"}
                render={<Link href={`/parties?${query.toString()}`} />}
              >
                {option === "all"
                  ? "Everyone"
                  : option === "debtor"
                    ? "Customers"
                    : "Suppliers"}
              </Button>
            );
          })}
        </div>
        <SearchBox side={side} search={search} />
        <span className="text-xs text-muted-foreground">
          As at <DateText value={asOf} />
        </span>
        {canWrite && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setImportOpen(true)}
          >
            Import CSV/Excel
          </Button>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {search
            ? `No party matches “${search}”.`
            : "No parties yet. Customers and suppliers appear here as soon as a bill or payment uses their name."}
        </p>
      ) : (
        <Table variant="card">
          <TableHeader>
            <TableRow>
              <TableHead>Party</TableHead>
              <TableHead>GSTIN</TableHead>
              <TableHead className="text-end">Outstanding</TableHead>
              <TableHead className="text-end">Overdue</TableHead>
              {BUCKET_COLUMNS.map((bucket) => (
                <TableHead key={bucket.key} className="text-end">
                  {bucket.header}
                </TableHead>
              ))}
              <TableHead className="text-end">Bills</TableHead>
              {canWrite && <TableHead className="text-end">Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.accountId}>
                <TableCell className="font-medium">
                  <Link
                    className="hover:underline"
                    href={`/parties/${row.accountId}`}
                  >
                    {row.name}
                  </Link>
                  <span className="ms-2 text-xs text-muted-foreground">
                    {row.side === "debtor" ? "Customer" : "Supplier"}
                  </span>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {row.gstin ?? "—"}
                </TableCell>
                <TableCell className="text-end">
                  <Money value={row.outstanding} tabular zeroAsDash />
                </TableCell>
                <TableCell className="text-end">
                  {row.overdue === "0.00" ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <Money
                      className="text-destructive"
                      value={row.overdue}
                      tabular
                    />
                  )}
                </TableCell>
                {BUCKET_COLUMNS.map((bucket) => (
                  <TableCell key={bucket.key} className="text-end">
                    <Money value={row.buckets[bucket.key]} tabular zeroAsDash />
                  </TableCell>
                ))}
                <TableCell className="text-end">{row.openBillCount}</TableCell>
                {canWrite && (
                  <TableCell className="text-end">
                    <Button
                      aria-label={`Edit ${row.name}`}
                      size="icon-xs"
                      variant="ghost"
                      onClick={() => setEditing(row)}
                    >
                      <EditIcon aria-hidden="true" />
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <EditPartyDialog
        key={editing?.accountId ?? "none"}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        open={Boolean(editing)}
        party={editing}
      />
      {importOpen && (
        <PartyImportDialog onOpenChange={setImportOpen} open={importOpen} />
      )}
    </div>
  );
}

function PartyImportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [reading, setReading] = useState(false);
  const [upload, setUpload] = useState<PartyUpload | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<{
    rows: Array<{ line: number; name: string; side: PartySide }>;
    problems: Array<{ line: number; message: string }>;
  } | null>(null);
  const [result, setResult] = useState<{
    inserted: number;
    problems: Array<{ line: number; message: string }>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  function chooseFile(file: File | undefined) {
    setUpload(null);
    setPreview(null);
    setResult(null);
    setError(null);
    if (!file) return;
    if (file.size > 650_000) {
      setError("Party import files must be 650 KB or smaller.");
      return;
    }
    setReading(true);
    void readPartyFile(file)
      .then(async (next) => {
        setUpload(next);
        setPreviewing(true);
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
        setPreviewing(false);
      });
  }

  function importFile() {
    if (!upload) return;
    startTransition(async () => {
      setError(null);
      const response = await importPartiesAction(upload);
      if (!response.ok) {
        setError(response.error);
        return;
      }
      setResult(response.data);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Import parties</DialogTitle>
          <DialogDescription>
            Upload CSV or .xlsx (first worksheet) with Name and Party Type
            columns. Party Type accepts customer/debtor or supplier/creditor.
            Optional columns: GSTIN, State Code, Email, Phone, Credit Limit and
            Credit Days. Opening balances are not imported.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 p-6 pt-2">
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-1">
            <Label htmlFor="party-import-file">File</Label>
            <Input
              accept=".csv,.xlsx"
              disabled={pending || reading}
              id="party-import-file"
              onChange={(event) => chooseFile(event.target.files?.[0])}
              type="file"
            />
            <span className="text-xs text-muted-foreground">
              Maximum size: 650 KB. Invalid or duplicate rows are skipped and
              reported.
            </span>
          </div>
          {upload && (
            <p className="text-sm text-muted-foreground">
              Ready to import {upload.name}.
            </p>
          )}
          {preview && !result && (
            <>
              <p className="text-sm" role="status">
                Preview: {preview.rows.length} valid{" "}
                {preview.rows.length === 1 ? "party" : "parties"}.
                {preview.problems.length > 0
                  ? ` ${preview.problems.length} row(s) need attention.`
                  : " No row errors."}
              </p>
              {preview.rows.length > 0 && (
                <ul
                  aria-label="Parties ready to import"
                  className="max-h-32 list-inside list-disc overflow-y-auto text-sm"
                >
                  {preview.rows.map((row) => (
                    <li key={`${row.line}-${row.name}`}>
                      Row {row.line}: {row.name} (
                      {row.side === "debtor" ? "customer" : "supplier"})
                    </li>
                  ))}
                </ul>
              )}
              {preview.problems.length > 0 && (
                <ul
                  aria-label="Party import row errors"
                  className="max-h-48 list-inside list-disc overflow-y-auto text-sm text-destructive"
                >
                  {preview.problems.map((problem, index) => (
                    <li key={`${problem.line}-${index}`}>
                      Row {problem.line}: {problem.message}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {result && (
            <>
              <p className="text-sm" role="status">
                Imported {result.inserted}{" "}
                {result.inserted === 1 ? "party" : "parties"}.
                {result.problems.length > 0
                  ? ` ${result.problems.length} row(s) need attention.`
                  : " No row errors."}
              </p>
              {result.problems.length > 0 && (
                <ul
                  aria-label="Party import row errors"
                  className="max-h-48 list-inside list-disc overflow-y-auto text-sm text-destructive"
                >
                  {result.problems.map((problem, index) => (
                    <li key={`${problem.line}-${index}`}>
                      Row {problem.line}: {problem.message}
                    </li>
                  ))}
                </ul>
              )}
            </>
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
          <Button
            disabled={
              !upload ||
              !preview ||
              preview.rows.length === 0 ||
              reading ||
              previewing ||
              pending
            }
            size="sm"
            onClick={importFile}
          >
            {pending
              ? "Importing…"
              : previewing
                ? "Checking…"
                : reading
                  ? "Reading…"
                  : "Import valid rows"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

/** Keeps the chosen side while the name search is typed. */
function SearchBox({
  side,
  search,
}: {
  side: PartySide | "all";
  search: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState(search);

  return (
    <form
      className="relative grow"
      onSubmit={(event) => {
        event.preventDefault();
        const query = new URLSearchParams();
        if (side !== "all") query.set("side", side);
        if (value) query.set("q", value);
        const qs = query.toString();
        router.push(`/parties${qs ? `?${qs}` : ""}`);
      }}
    >
      <SearchIcon
        aria-hidden="true"
        className="absolute inset-inline-start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        aria-label="Search parties"
        className="ps-8"
        onChange={(event) => setValue(event.target.value)}
        placeholder="Search by name, GSTIN or phone"
        type="search"
        value={value}
      />
    </form>
  );
}

/** Contact, tax and credit details. Money stays a decimal string throughout. */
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
    if (!party) return;
    startTransition(async () => {
      const result = await savePartyAction(party.accountId, {
        ...form,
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
          <DialogTitle>Party details</DialogTitle>
          <DialogDescription>
            These details print on documents and drive the reminder drafts.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 overflow-y-auto p-6 pt-2">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Row label="Name">
              <Input
                id="party-name"
                value={form.name ?? ""}
                onChange={(e) => set({ name: e.target.value })}
              />
            </Row>
            <Row label="Contact person">
              <Input
                id="party-contact-person"
                value={form.contactPerson ?? ""}
                onChange={(e) => set({ contactPerson: e.target.value })}
              />
            </Row>
            <Row label="GSTIN">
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
            </Row>
            <Row label="State code">
              <Input
                id="party-state-code"
                value={form.stateCode ?? ""}
                onChange={(e) => set({ stateCode: e.target.value })}
              />
            </Row>
            <Row label="Email">
              <Input
                id="party-email"
                value={form.email ?? ""}
                onChange={(e) => set({ email: e.target.value })}
              />
            </Row>
            <Row label="Phone">
              <Input
                id="party-phone"
                value={form.phone ?? ""}
                onChange={(e) => set({ phone: e.target.value })}
              />
            </Row>
            <Row label="Credit limit">
              <Input
                id="party-credit-limit"
                inputMode="decimal"
                value={form.creditLimit ?? ""}
                onChange={(e) => set({ creditLimit: e.target.value })}
              />
            </Row>
            <Row label="Credit days">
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
            <Row label="Bank name">
              <Input
                id="party-bank-name"
                value={form.bankName ?? ""}
                onChange={(e) => set({ bankName: e.target.value })}
              />
            </Row>
            <Row label="Bank account">
              <Input
                id="party-bank-account"
                value={form.bankAccountNumber ?? ""}
                onChange={(e) => set({ bankAccountNumber: e.target.value })}
              />
            </Row>
            <Row label="IFSC">
              <Input
                id="party-ifsc"
                value={form.bankIfsc ?? ""}
                onChange={(e) => set({ bankIfsc: e.target.value })}
              />
            </Row>
            <Row label="Address">
              <Input
                id="party-address"
                value={form.address ?? ""}
                onChange={(e) => set({ address: e.target.value })}
              />
            </Row>
          </div>
          <Row label="Notes">
            <Input
              id="party-notes"
              value={form.notes ?? ""}
              onChange={(e) => set({ notes: e.target.value })}
            />
          </Row>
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
        <DialogFooter>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button disabled={isPending} size="sm" onClick={save}>
            Save party
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const id = `party-${label.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground" htmlFor={id}>
        {label}
      </Label>
      {children}
    </div>
  );
}
