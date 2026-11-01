"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { BankOverview } from "@/app/(shell)/banking/actions";
import {
  bankCategorySuggestionAction,
  confirmMatchAction,
  createBankAccountAction,
  ignoreBankRowAction,
  importStatementAction,
  previewStatementAction,
  rejectMatchAction,
  setBankCategoryAction,
  suggestMatchesAction,
  teachBankRuleAction,
} from "@/app/(shell)/banking/actions";
import type { VoucherAccountOption } from "@/app/(shell)/vouchers/actions";
import type {
  BankMapping,
  BankRow,
  MatchSuggestion,
  PreviewResult,
} from "@indisoftpro/services/bank";
import { formatDate, formatINR } from "@indisoftpro/i18n";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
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
import {
  CheckCircle2Icon,
  LandmarkIcon,
  PaperclipIcon,
  PlusIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";

type Upload = { name: string; text?: string; base64?: string };
type Feedback = { kind: "ok" | "error"; text: string };

const NONE = "__none";

const MAPPING_FIELDS: Array<{
  key: keyof BankMapping;
  label: string;
  required?: boolean;
}> = [
  { key: "date", label: "Date", required: true },
  { key: "description", label: "Description" },
  { key: "reference", label: "Reference" },
  { key: "debit", label: "Money out" },
  { key: "credit", label: "Money in" },
  { key: "amount", label: "Amount (single column)" },
  { key: "type", label: "Money in / out column" },
  { key: "balance", label: "Balance" },
];

function readFile(file: File): Promise<Upload> {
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

function mappingOf(guess: BankMapping): Record<keyof BankMapping, string> {
  return {
    date: guess.date ?? "",
    description: guess.description ?? "",
    reference: guess.reference ?? "",
    debit: guess.debit ?? "",
    credit: guess.credit ?? "",
    amount: guess.amount ?? "",
    type: guess.type ?? "",
    balance: guess.balance ?? "",
  };
}

function cleanMapping(form: Record<keyof BankMapping, string>): BankMapping {
  const out: BankMapping = { date: form.date };
  for (const field of MAPPING_FIELDS) {
    if (field.key === "date") continue;
    const value = form[field.key];
    if (value) out[field.key] = value;
  }
  return out;
}

function statusVariant(
  status: BankRow["status"],
): "success" | "warning" | "secondary" {
  if (status === "matched") return "success";
  if (status === "unmatched") return "warning";
  return "secondary";
}

export function BankScreen({
  overview,
  accounts,
}: {
  overview: BankOverview;
  accounts: VoucherAccountOption[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [matchState, setMatchState] = useState<{
    row: BankRow;
    suggestions: MatchSuggestion[];
  } | null>(null);
  const [categoryState, setCategoryState] = useState<{
    row: BankRow;
    suggestion: { accountId: string; accountName: string } | null;
  } | null>(null);
  const [loadingRow, setLoadingRow] = useState<string | null>(null);

  function openMatch(row: BankRow) {
    setLoadingRow(row.id);
    void suggestMatchesAction(row.id)
      .then((result) => {
        if (result.ok) setMatchState({ row, suggestions: result.data });
        else setFeedback({ kind: "error", text: result.error });
      })
      .finally(() => setLoadingRow(null));
  }

  function openCategory(row: BankRow) {
    setLoadingRow(row.id);
    void bankCategorySuggestionAction(row.id)
      .then((result) => {
        if (result.ok) setCategoryState({ row, suggestion: result.data });
        else setFeedback({ kind: "error", text: result.error });
      })
      .finally(() => setLoadingRow(null));
  }

  const canWrite = overview.canWrite;
  const [accountId, setAccountId] = useState(overview.accounts[0]?.id ?? "");
  const [upload, setUpload] = useState<Upload | null>(null);
  const [preview, setPreview] = useState<
    (PreviewResult & { mapping: BankMapping }) | null
  >(null);
  const [mappingForm, setMappingForm] = useState<Record<
    keyof BankMapping,
    string
  > | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  function loadPreview(file: Upload, target: string, mapping?: BankMapping) {
    setReading(true);
    setFileError(null);
    void previewStatementAction(target, file, mapping)
      .then((result) => {
        if (result.ok) {
          setPreview(result.data);
          setMappingForm(mappingOf(result.data.mapping));
        } else {
          setFileError(result.error);
        }
      })
      .finally(() => setReading(false));
  }

  function onFile(file: File | undefined) {
    if (!file || !accountId) return;
    void readFile(file)
      .then((next) => {
        setUpload(next);
        loadPreview(next, accountId);
      })
      .catch((error: unknown) =>
        setFileError(
          error instanceof Error
            ? error.message
            : "The file could not be read.",
        ),
      );
  }

  function reapplyMapping() {
    if (!upload || !mappingForm?.date) {
      setFileError("Choose the column that holds the date.");
      return;
    }
    loadPreview(upload, accountId, cleanMapping(mappingForm));
  }

  function doImport() {
    if (!upload || !mappingForm?.date) return;
    startTransition(async () => {
      setFeedback(null);
      const result = await importStatementAction(
        accountId,
        upload,
        cleanMapping(mappingForm),
      );
      if (result.ok) {
        setFeedback({
          kind: "ok",
          text: `Imported ${result.data.inserted} line(s), skipped ${result.data.skipped} duplicate or invalid line(s).`,
        });
        setPreview(null);
        setMappingForm(null);
        setUpload(null);
        router.refresh();
      } else {
        setFeedback({ kind: "error", text: result.error });
      }
    });
  }

  const rows = overview.rows.slice(0, 150);

  return (
    <div className="flex flex-col gap-6">
      {feedback && (
        <div
          className={
            feedback.kind === "ok"
              ? "rounded-lg border border-success/40 bg-success/8 px-3 py-2 text-sm"
              : "rounded-lg border border-destructive/40 bg-destructive/8 px-3 py-2 text-sm"
          }
          role="status"
        >
          {feedback.text}
        </div>
      )}

      <section className="rounded-lg border bg-card">
        <div className="flex items-center justify-between border-b bg-muted/40 px-4 py-2.5">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider">
              Your accounts
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Book balance is what your entries say; the statement balance comes
              from the last import.
            </p>
          </div>
          <Button
            disabled={!canWrite}
            onClick={() => setAddOpen(true)}
            size="sm"
            variant="chunky"
          >
            <PlusIcon aria-hidden="true" className="size-3.5" />
            Add account
          </Button>
        </div>

        {overview.accounts.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            Add the bank account you want to import statements into.
          </p>
        ) : (
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {overview.reconciliation.map((item) => (
              <div
                className="flex flex-col gap-2 rounded-lg border p-3"
                key={item.accountId}
              >
                <div className="flex items-center gap-2">
                  <LandmarkIcon
                    aria-hidden="true"
                    className="size-4 text-muted-foreground"
                  />
                  <span className="text-sm font-medium">
                    {item.accountName}
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-1 text-xs">
                  <dt className="text-muted-foreground">Book balance</dt>
                  <dd className="text-right tabular-nums">
                    {formatINR(item.bookBalance)}
                  </dd>
                  <dt className="text-muted-foreground">Statement</dt>
                  <dd className="text-right tabular-nums">
                    {item.statementBalance === null
                      ? "—"
                      : formatINR(item.statementBalance)}
                  </dd>
                  <dt className="text-muted-foreground">Difference</dt>
                  <dd className="text-right tabular-nums">
                    {item.difference === null
                      ? "—"
                      : formatINR(item.difference)}
                  </dd>
                </dl>
                <div className="flex flex-wrap gap-1">
                  <Badge size="sm" variant="success">
                    {item.matched} matched
                  </Badge>
                  <Badge size="sm" variant="warning">
                    {item.unmatched} open
                  </Badge>
                  {item.ignored > 0 && (
                    <Badge size="sm" variant="secondary">
                      {item.ignored} ignored
                    </Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-lg border bg-card">
        <div className="border-b bg-muted/40 px-4 py-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider">
            Import a statement
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            CSV or Excel. You see the lines and any errors before anything is
            saved.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3 p-4">
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Account</Label>
            <Select
              items={overview.accounts.map((account) => ({
                value: account.id,
                label: account.name,
              }))}
              onValueChange={(value) => {
                setAccountId(String(value ?? ""));
                setPreview(null);
                setMappingForm(null);
                setUpload(null);
              }}
              value={accountId}
            >
              <SelectTrigger className="w-64">
                <SelectValue placeholder="Choose an account" />
              </SelectTrigger>
              <SelectPopup>
                {overview.accounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <Label className="text-xs" htmlFor="statement-file">
              File
            </Label>
            <Input
              accept=".csv,.xlsx"
              className="w-64 py-1 text-xs"
              disabled={!canWrite || !accountId}
              id="statement-file"
              onChange={(event) => onFile(event.target.files?.[0])}
              type="file"
            />
          </div>
          {reading && (
            <span className="pb-2 text-xs text-muted-foreground">Reading…</span>
          )}
        </div>

        {fileError && (
          <p className="px-4 pb-3 text-xs text-destructive">{fileError}</p>
        )}

        {preview && mappingForm && (
          <div className="flex flex-col gap-4 border-t p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {MAPPING_FIELDS.map((field) => (
                <div className="flex flex-col gap-1" key={field.key}>
                  <Label className="text-xs">
                    {field.label}
                    {field.required && " (required)"}
                  </Label>
                  <Select
                    items={[
                      ...(field.required
                        ? []
                        : [{ value: NONE, label: "Not in this file" }]),
                      ...preview.headers.map((header) => ({
                        value: header,
                        label: header,
                      })),
                    ]}
                    onValueChange={(value) =>
                      setMappingForm({
                        ...mappingForm,
                        [field.key]: value === NONE ? "" : String(value ?? ""),
                      })
                    }
                    value={
                      mappingForm[field.key] || (field.required ? "" : NONE)
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Choose a column" />
                    </SelectTrigger>
                    <SelectPopup>
                      {!field.required && (
                        <SelectItem value={NONE}>Not in this file</SelectItem>
                      )}
                      {preview.headers.map((header) => (
                        <SelectItem key={header} value={header}>
                          {header}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                disabled={reading}
                onClick={reapplyMapping}
                size="sm"
                variant="outline"
              >
                Read again with these columns
              </Button>
              <Button
                disabled={!canWrite || pending || !mappingForm.date}
                onClick={doImport}
                size="sm"
                variant="chunky"
              >
                <CheckCircle2Icon aria-hidden="true" className="size-3.5" />
                {pending
                  ? "Importing…"
                  : `Import ${preview.rows.length} line(s)`}
              </Button>
              <span className="text-xs text-muted-foreground">
                {preview.problems.length === 0
                  ? "No row errors found."
                  : `${preview.problems.length} row(s) will be skipped.`}
              </span>
            </div>

            {preview.problems.length > 0 && (
              <ul className="rounded-md border border-warning/40 bg-warning/8 px-3 py-2 text-xs">
                {preview.problems.slice(0, 8).map((problem) => (
                  <li key={`${problem.line}-${problem.message}`}>
                    Line {problem.line}: {problem.message}
                  </li>
                ))}
              </ul>
            )}

            <div className="max-h-80 overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Reference</TableHead>
                    <TableHead className="text-right">Money out</TableHead>
                    <TableHead className="text-right">Money in</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.rows.slice(0, 30).map((row) => (
                    <TableRow key={`${row.line}-${row.rowHash}`}>
                      <TableCell className="whitespace-nowrap text-xs">
                        {formatDate(row.date)}
                      </TableCell>
                      <TableCell className="max-w-64 truncate text-xs">
                        {row.description}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {row.reference || "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {Number(row.debit) > 0
                          ? formatINR(row.debit, { symbol: false })
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {Number(row.credit) > 0
                          ? formatINR(row.credit, { symbol: false })
                          : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-lg border bg-card">
        <div className="border-b bg-muted/40 px-4 py-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider">
            Statement lines
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Match a line to an open invoice or bill. Confirming creates a draft
            entry for you to check.
          </p>
        </div>
        {rows.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            No statement lines yet. Import a file above to start.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="text-right">Money out</TableHead>
                <TableHead className="text-right">Money in</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="whitespace-nowrap text-xs">
                    {formatDate(row.txnDate)}
                  </TableCell>
                  <TableCell className="max-w-72">
                    <span className="block truncate text-xs">
                      {row.description}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {row.reference || "No reference"}
                      {row.categoryName && ` · ${row.categoryName}`}
                      {row.voucherNumber && ` · ${row.voucherNumber}`}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {Number(row.debit) > 0
                      ? formatINR(row.debit, { symbol: false })
                      : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {Number(row.credit) > 0
                      ? formatINR(row.credit, { symbol: false })
                      : "—"}
                  </TableCell>
                  <TableCell>
                    <Badge size="sm" variant={statusVariant(row.status)}>
                      {row.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {row.status === "unmatched" && (
                      <div className="flex justify-end gap-1">
                        <Button
                          disabled={!canWrite || loadingRow === row.id}
                          onClick={() => openCategory(row)}
                          size="xs"
                          variant="ghost"
                        >
                          Category
                        </Button>
                        <Button
                          disabled={!canWrite || loadingRow === row.id}
                          onClick={() => openMatch(row)}
                          size="xs"
                          variant="outline"
                        >
                          Match
                        </Button>
                        <Button
                          disabled={!canWrite || pending}
                          onClick={() => {
                            startTransition(async () => {
                              const result = await ignoreBankRowAction(row.id);
                              if (result.ok) router.refresh();
                              else
                                setFeedback({
                                  kind: "error",
                                  text: result.error,
                                });
                            });
                          }}
                          size="xs"
                          variant="ghost"
                        >
                          <XIcon aria-hidden="true" className="size-3.5" />
                          Ignore
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <AddAccountDialog
        accounts={accounts}
        onClose={() => setAddOpen(false)}
        onSaved={(name) => {
          setAddOpen(false);
          setFeedback({ kind: "ok", text: `"${name}" was added.` });
          router.refresh();
        }}
        open={addOpen}
      />
      {matchState && (
        <MatchDialog
          onClose={() => setMatchState(null)}
          onDone={(text) => {
            setMatchState(null);
            setFeedback({ kind: "ok", text });
            router.refresh();
          }}
          onError={(text) => setFeedback({ kind: "error", text })}
          onSuggestions={(suggestions) =>
            setMatchState((current) =>
              current ? { ...current, suggestions } : current,
            )
          }
          row={matchState.row}
          suggestions={matchState.suggestions}
        />
      )}
      {categoryState && (
        <CategoryDialog
          accounts={accounts}
          onClose={() => setCategoryState(null)}
          onDone={(text) => {
            setCategoryState(null);
            setFeedback({ kind: "ok", text });
            router.refresh();
          }}
          onError={(text) => setFeedback({ kind: "error", text })}
          row={categoryState.row}
          suggestion={categoryState.suggestion}
        />
      )}
    </div>
  );
}

function AddAccountDialog({
  open,
  onClose,
  onSaved,
  accounts,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (name: string) => void;
  accounts: VoucherAccountOption[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    bankName: "",
    accountLast4: "",
    ifsc: "",
    ledgerAccountId:
      accounts.find((account) => /bank/i.test(account.name))?.id ?? "",
    openingBalance: "",
    openingOn: "",
  });

  function save() {
    setError(null);
    if (form.name.trim() === "") {
      setError("Give the account a name.");
      return;
    }
    if (!form.ledgerAccountId) {
      setError(
        "Choose the account in your books that this bank account belongs to.",
      );
      return;
    }
    if (
      form.openingBalance.trim() &&
      !/^-?\d+(\.\d{1,2})?$/.test(form.openingBalance.trim())
    ) {
      setError("Opening balance must be an amount such as 10000 or 10000.00.");
      return;
    }
    setSaving(true);
    void createBankAccountAction({
      name: form.name.trim(),
      bankName: form.bankName.trim() || null,
      accountLast4: form.accountLast4.trim() || null,
      ifsc: form.ifsc.trim() || null,
      ledgerAccountId: form.ledgerAccountId,
      openingBalance: form.openingBalance.trim() || undefined,
      openingOn: form.openingOn || null,
    })
      .then((result) => {
        if (result.ok) onSaved(form.name.trim());
        else setError(result.error);
      })
      .finally(() => setSaving(false));
  }

  return (
    <Dialog onOpenChange={(next) => !next && onClose()} open={open}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a bank account</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 p-6 pt-2 sm:grid-cols-2">
          <div className="flex flex-col gap-1 sm:col-span-2">
            <Label className="text-xs">Name</Label>
            <Input
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
              placeholder="Current account"
              value={form.name}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Bank</Label>
            <Input
              onChange={(event) =>
                setForm({ ...form, bankName: event.target.value })
              }
              value={form.bankName}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Last four digits</Label>
            <Input
              inputMode="numeric"
              maxLength={4}
              onChange={(event) =>
                setForm({ ...form, accountLast4: event.target.value })
              }
              value={form.accountLast4}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">IFSC</Label>
            <Input
              onChange={(event) =>
                setForm({ ...form, ifsc: event.target.value })
              }
              value={form.ifsc}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Account in your books</Label>
            <Select
              items={accounts.map((account) => ({
                value: account.id,
                label: account.name,
              }))}
              onValueChange={(value) =>
                setForm({ ...form, ledgerAccountId: String(value ?? "") })
              }
              value={form.ledgerAccountId}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Choose an account" />
              </SelectTrigger>
              <SelectPopup>
                {accounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Opening balance</Label>
            <Input
              inputMode="decimal"
              onChange={(event) =>
                setForm({ ...form, openingBalance: event.target.value })
              }
              placeholder="0.00"
              value={form.openingBalance}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Opening date</Label>
            <Input
              onChange={(event) =>
                setForm({ ...form, openingOn: event.target.value })
              }
              type="date"
              value={form.openingOn}
            />
          </div>
          {error && (
            <p className="text-xs text-destructive sm:col-span-2">{error}</p>
          )}
        </div>
        <DialogFooter className="flex justify-end gap-2 p-4 pt-0">
          <Button onClick={onClose} size="sm" variant="outline">
            Cancel
          </Button>
          <Button disabled={saving} onClick={save} size="sm" variant="chunky">
            {saving ? "Saving…" : "Add account"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function MatchDialog({
  row,
  suggestions,
  onSuggestions,
  onClose,
  onDone,
  onError,
}: {
  row: BankRow;
  suggestions: MatchSuggestion[];
  onSuggestions: (suggestions: MatchSuggestion[]) => void;
  onClose: () => void;
  onDone: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <Dialog onOpenChange={(next) => !next && onClose()} open>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Match “{row.description}”</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3 p-6 pt-2">
          <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span>{formatDate(row.txnDate)}</span>
            <span>Money in {formatINR(row.credit, { symbol: false })}</span>
            <span>Money out {formatINR(row.debit, { symbol: false })}</span>
            {row.reference && <span>Ref {row.reference}</span>}
          </div>

          {suggestions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No open invoice or bill fits this line. You can still record it
              with a category.
            </p>
          ) : (
            <div className="max-h-80 overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Entry</TableHead>
                    <TableHead>Customer or supplier</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Open</TableHead>
                    <TableHead>Why</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {suggestions.map((suggestion) => (
                    <TableRow key={suggestion.voucherId}>
                      <TableCell className="text-xs">
                        {suggestion.voucherNumber}
                        <span className="block text-muted-foreground">
                          {formatDate(suggestion.date)}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs">
                        {suggestion.partyName ?? "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {formatINR(suggestion.amount, { symbol: false })}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {formatINR(suggestion.outstanding, { symbol: false })}
                      </TableCell>
                      <TableCell className="max-w-48 truncate text-xs text-muted-foreground">
                        {suggestion.reason}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button
                            disabled={pending}
                            onClick={() =>
                              startTransition(async () => {
                                const result = await rejectMatchAction(
                                  row.id,
                                  suggestion.voucherId,
                                );
                                if (result.ok) {
                                  onSuggestions(
                                    suggestions.filter(
                                      (item) =>
                                        item.voucherId !== suggestion.voucherId,
                                    ),
                                  );
                                } else onError(result.error);
                              })
                            }
                            size="xs"
                            variant="ghost"
                          >
                            Not this
                          </Button>
                          <Button
                            disabled={pending}
                            onClick={() =>
                              startTransition(async () => {
                                const result = await confirmMatchAction(
                                  row.id,
                                  suggestion.voucherId,
                                );
                                if (result.ok) {
                                  onDone(
                                    `Matched to ${result.data.voucherNumber}. A draft entry is ready for you to check.`,
                                  );
                                } else onError(result.error);
                              })
                            }
                            size="xs"
                            variant="outline"
                          >
                            Confirm
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
        <DialogFooter className="flex justify-end gap-2 p-4 pt-0">
          <Button onClick={onClose} size="sm" variant="outline">
            Close
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function CategoryDialog({
  row,
  accounts,
  suggestion,
  onClose,
  onDone,
  onError,
}: {
  row: BankRow;
  accounts: VoucherAccountOption[];
  suggestion: { accountId: string; accountName: string } | null;
  onClose: () => void;
  onDone: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [accountId, setAccountId] = useState(suggestion?.accountId ?? "");
  const [pattern, setPattern] = useState(
    row.description.trim().split(/\s+/).slice(0, 2).join(" ").slice(0, 24),
  );
  const [pending, startTransition] = useTransition();

  function save(category: "line" | "lineAndPattern") {
    if (!accountId) {
      onError("Choose a category first.");
      return;
    }
    startTransition(async () => {
      if (category === "lineAndPattern") {
        if (pattern.trim().length < 3) {
          onError("Use at least three characters so similar lines match.");
          return;
        }
        const rule = await teachBankRuleAction(pattern.trim(), accountId);
        if (!rule.ok) {
          onError(rule.error);
          return;
        }
      }
      const result = await setBankCategoryAction(row.id, accountId);
      if (result.ok) {
        onDone(
          category === "lineAndPattern"
            ? "Category saved and remembered for similar lines."
            : "Category saved for this line.",
        );
      } else onError(result.error);
    });
  }

  const suggestedName = suggestion
    ? (accounts.find((account) => account.id === suggestion.accountId)?.name ??
      suggestion.accountName)
    : null;

  return (
    <Dialog onOpenChange={(next) => !next && onClose()} open>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>What is this line?</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3 p-6 pt-2">
          <p className="text-xs text-muted-foreground">
            {formatDate(row.txnDate)} · {row.description}
          </p>
          {suggestedName && (
            <p className="rounded-md border border-info/40 bg-info/8 px-3 py-2 text-xs">
              Similar lines were filed under <strong>{suggestedName}</strong>{" "}
              before.
            </p>
          )}
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Category</Label>
            <Select
              items={accounts.map((account) => ({
                value: account.id,
                label: account.name,
              }))}
              onValueChange={(value) => setAccountId(String(value ?? ""))}
              value={accountId}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Choose a category" />
              </SelectTrigger>
              <SelectPopup>
                {accounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Remember lines containing</Label>
            <Input
              onChange={(event) => setPattern(event.target.value)}
              value={pattern}
            />
            <span className="text-xs text-muted-foreground">
              The next statement lines with this text get the same category
              suggestion.
            </span>
          </div>
        </div>
        <DialogFooter className="flex justify-end gap-2 p-4 pt-0">
          <Button onClick={onClose} size="sm" variant="ghost">
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() => save("line")}
            size="sm"
            variant="outline"
          >
            Just this line
          </Button>
          <Button
            disabled={pending}
            onClick={() => save("lineAndPattern")}
            size="sm"
            variant="chunky"
          >
            <PaperclipIcon aria-hidden="true" className="size-3.5" />
            Remember it
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
