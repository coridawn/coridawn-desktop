"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import type { AccountGroupRow } from "@indisoftpro/services/accounts";
import type {
  PartyProfile,
  PartyRow,
  ReminderDraft,
} from "@indisoftpro/services/parties";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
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
import {
  ArrowRightIcon,
  BuildingIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  EditIcon,
  FileTextIcon,
  MailIcon,
  MessageSquareIcon,
  MoreHorizontalIcon,
  PhoneIcon,
  PlusIcon,
  PrinterIcon,
  StoreIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridTable } from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { DataGridColumnHeader } from "@indisoftpro/ui/components/reui/data-grid/data-grid-column-header";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  mergePartiesAction,
  saveReminderDraftAction,
  trackPartyGstrComplianceAction,
  verifyPartyGstinLiveAction,
} from "@/app/(shell)/parties/actions";
import { useAssistantPageContext } from "@/components/shell/ai-panel-context";
import { StarToggle } from "@/components/shell/star-toggle";
import { OpeningBillBreakupEditor } from "@/components/billwise/opening-bill-breakup-editor";
import { EditPartyDialog } from "./parties-screen";

const CHANNELS: { value: ReminderDraft["channel"]; label: string }[] = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "email", label: "Email" },
  { value: "sms", label: "SMS" },
];

type PartyEntry = PartyProfile["entries"][number];

function PartyEntriesGrid({ entries }: { entries: PartyEntry[] }) {
  const columns = [
    {
      id: "date",
      accessorFn: (entry) => entry.date,
      header: ({ column }) => (
        <DataGridColumnHeader column={column} title="Date" visibility />
      ),
      cell: ({ row }) => <DateText value={row.original.date} />,
      sortFn: "datetime",
      meta: { headerTitle: "Date" },
    },
    {
      id: "document",
      accessorFn: (entry) => entry.voucherNumber,
      header: ({ column }) => (
        <DataGridColumnHeader column={column} title="Document" visibility />
      ),
      cell: ({ row }) => (
        <Link
          className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
          href={`/vouchers/${row.original.voucherId}`}
        >
          {row.original.voucherNumber}
          <ArrowRightIcon aria-hidden="true" className="size-3.5" />
        </Link>
      ),
      sortFn: "alphanumeric",
      meta: { headerTitle: "Document" },
    },
    {
      id: "narration",
      accessorFn: (entry) => entry.narration ?? "",
      header: ({ column }) => (
        <DataGridColumnHeader column={column} title="Note" visibility />
      ),
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {row.original.narration ?? "—"}
        </span>
      ),
      sortFn: "alphanumeric",
      meta: { headerTitle: "Note" },
    },
    {
      id: "debit",
      accessorFn: (entry) => entry.debit,
      header: ({ column }) => (
        <DataGridColumnHeader column={column} title="Debit" visibility />
      ),
      cell: ({ row }) => (
        <Money value={row.original.debit} tabular zeroAsDash />
      ),
      sortFn: (rowA, rowB, columnId) =>
        new Decimal(rowA.getValue<string>(columnId) || "0").comparedTo(
          new Decimal(rowB.getValue<string>(columnId) || "0"),
        ),
      meta: {
        headerTitle: "Debit",
        headerClassName: "text-right tabular-nums",
        cellClassName: "text-right tabular-nums",
      },
    },
    {
      id: "credit",
      accessorFn: (entry) => entry.credit,
      header: ({ column }) => (
        <DataGridColumnHeader column={column} title="Credit" visibility />
      ),
      cell: ({ row }) => (
        <Money value={row.original.credit} tabular zeroAsDash />
      ),
      sortFn: (rowA, rowB, columnId) =>
        new Decimal(rowA.getValue<string>(columnId) || "0").comparedTo(
          new Decimal(rowB.getValue<string>(columnId) || "0"),
        ),
      meta: {
        headerTitle: "Credit",
        headerClassName: "text-right tabular-nums",
        cellClassName: "text-right tabular-nums",
      },
    },
    {
      id: "balance",
      accessorFn: (entry) => entry.balance,
      header: ({ column }) => (
        <DataGridColumnHeader column={column} title="Balance" visibility />
      ),
      cell: ({ row }) => (
        <Money value={row.original.balance} showDrCr tabular />
      ),
      sortFn: (rowA, rowB, columnId) =>
        new Decimal(rowA.getValue<string>(columnId) || "0").comparedTo(
          new Decimal(rowB.getValue<string>(columnId) || "0"),
        ),
      meta: {
        headerTitle: "Balance",
        headerClassName: "text-right tabular-nums",
        cellClassName: "text-right tabular-nums",
      },
    },
  ] satisfies ColumnDef<DataGridFeatures, PartyEntry, unknown>[];
  const table = useTable({
    features: dataGridFeatures,
    data: entries,
    columns,
    getRowId: (entry) => entry.voucherId,
    enableMultiSort: true,
  });

  return (
    <DataGridContainer>
      <DataGrid
        table={table}
        recordCount={entries.length}
        emptyMessage="Nothing has moved through this account yet."
        tableLayout={{
          rowBorder: true,
          headerBackground: true,
          headerBorder: true,
          headerSticky: true,
          columnsVisibility: true,
          columnsResizable: true,
          columnsMovable: true,
        }}
      >
        <DataGridTable />
      </DataGrid>
    </DataGridContainer>
  );
}

export function PartyProfileView({
  profile,
  drafts,
  others,
  canWrite,
  accountGroups = [],
}: {
  profile: PartyProfile;
  drafts: ReminderDraft[];
  others: PartyRow[];
  canWrite: boolean;
  accountGroups?: AccountGroupRow[];
}) {
  const party = profile.party;
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [statutoryPending, startStatutoryTransition] = useTransition();
  const [statutoryNote, setStatutoryNote] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");
  const [localComments, setLocalComments] = useState<
    Array<{ text: string; time: string }>
  >([]);
  const [tags, setTags] = useState<string[]>([
    party?.side === "debtor" ? "Customer" : "Supplier",
    party?.gstin ? "GST Registered" : "Unregistered",
  ]);

  useAssistantPageContext(
    party
      ? {
          pathname: `/parties/${party.accountId}`,
          pageTitle: party.name,
          module: "parties",
          activeEntity: {
            kind: "party",
            name: party.name,
            ...(party.gstin ? { code: party.gstin } : {}),
          },
          visibleSummary: {
            side: party.side === "debtor" ? "Customer" : "Supplier",
            outstanding: `₹${party.outstanding}`,
            overdue: `₹${party.overdue || "0.00"}`,
            gstin: party.gstin || "Unregistered",
            stateCode: party.stateCode || "Unset",
          },
          activeFields: [
            { label: "Party name", value: party.name },
            {
              label: "Type",
              value:
                party.side === "debtor"
                  ? "Customer (Debtor)"
                  : "Supplier (Creditor)",
            },
            { label: "Account classification", value: party.groupPath },
            { label: "GSTIN", value: party.gstin || "Unregistered" },
            {
              label: "Outstanding balance (₹)",
              value: `₹${party.outstanding}`,
            },
            ...(party.overdue && new Decimal(party.overdue).gt(0)
              ? [{ label: "Overdue balance (₹)", value: `₹${party.overdue}` }]
              : []),
            ...(party.creditLimit !== null
              ? [{ label: "Credit limit (₹)", value: `₹${party.creditLimit}` }]
              : []),
          ],
        }
      : {
          pathname: "/parties",
          pageTitle: "Party Profile",
          module: "parties",
        },
  );

  if (!party) return null;

  const overLimit =
    party.creditLimit !== null &&
    new Decimal(party.outstanding).gt(party.creditLimit);
  const hasOverdue = new Decimal(party.overdue || "0").gt(0);

  const totalDebit = profile.entries
    .reduce((acc, e) => acc.plus(new Decimal(e.debit || "0")), new Decimal(0))
    .toFixed(2);
  const totalCredit = profile.entries
    .reduce((acc, e) => acc.plus(new Decimal(e.credit || "0")), new Decimal(0))
    .toFixed(2);

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setLocalComments((prev) => [
      { text: commentText.trim(), time: "Just now" },
      ...prev,
    ]);
    setCommentText("");
  };

  return (
    <div className="flex flex-col gap-5 max-w-5xl mx-auto w-full">
      {/* Top Order-Twin Header Row (Twins 10 & 11) */}
      <div className="flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {party.name}
            </h1>
            <StarToggle
              targetKey={`record:${party.side === "creditor" ? "supplier" : "customer"}:${party.accountId}`}
              label={party.name}
              href={
                party.side === "creditor"
                  ? `/purchases/suppliers/${party.accountId}`
                  : `/sales/customers/${party.accountId}`
              }
              icon={party.side === "creditor" ? "store" : "parties"}
              parentLabel={
                party.side === "creditor" ? "Suppliers" : "Customers"
              }
            />
            <Badge
              variant={profile.balanceCleared ? "success" : "secondary"}
              className="rounded-md px-2 py-0.5 text-xs font-medium"
            >
              {party.side === "debtor" ? "Customer" : "Supplier"}
            </Badge>
            <Badge variant="info-light" size="sm">
              {party.groupPath}
            </Badge>
            <span className="inline-flex items-center gap-1 rounded-md bg-surface-secondary border border-border px-2.5 py-0.5 text-xs font-medium text-foreground">
              {profile.balanceCleared
                ? "Settled"
                : hasOverdue
                  ? "Overdue balance"
                  : "Open balance"}
            </span>
            {overLimit && <Badge variant="warning">Over limit</Badge>}
            {party.gstinStatus && (
              <Badge
                variant={
                  ["cancelled", "canceled", "suspended", "inactive"].includes(
                    party.gstinStatus.toLowerCase(),
                  )
                    ? "destructive-light"
                    : "success-light"
                }
              >
                GSTIN: {party.gstinStatus}
              </Badge>
            )}
            {(party.gstRegistrationType?.toLowerCase() === "composition" ||
              party.gstTaxpayerType?.toLowerCase().includes("composition")) && (
              <Badge variant="warning-light">Composition · No ITC</Badge>
            )}
            {party.gstReturnStatus?.itcRiskStatus === "itc_at_risk" && (
              <Badge variant="destructive-light">
                ITC at Risk (GSTR-1 Pending)
              </Badge>
            )}
            {party.gstReturnStatus?.itcRiskStatus === "itc_safe" && (
              <Badge variant="success-light">
                ITC Safe · GSTR-1{" "}
                {party.gstReturnStatus.latestGstr1Period ?? "Filed"}
              </Badge>
            )}
            {party.aadhaarSeedingStatus === "N" && (
              <Badge variant="destructive-light">
                Inoperative PAN · 20% u/s 206AA
              </Badge>
            )}
            {party.msmeCategory &&
              (party.msmeCategory === "micro" ||
                party.msmeCategory === "small") && (
                <Badge variant="info-light">
                  MSME {party.msmeCategory.toUpperCase()} · Sec. 43B(h)
                </Badge>
              )}
          </div>
          <p className="text-xs text-text-secondary">
            {party.gstin ? `GSTIN ${party.gstin} • ` : "Unregistered party • "}
            {party.lastEntryDate ? (
              <>
                Last activity <DateText value={party.lastEntryDate} />
              </>
            ) : (
              "No posted entries yet"
            )}
          </p>
        </div>

        {/* Right Header Action Cluster + Prev/Next Arrows (Twins 10 & 11) */}
        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setEditOpen(true)}
                className="h-9 rounded-full px-3 text-xs"
              >
                <EditIcon aria-hidden="true" className="size-3.5" />
                Edit
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setReminderOpen(true)}
                className="h-9 rounded-full px-3 text-xs"
              >
                <MessageSquareIcon aria-hidden="true" className="size-3.5" />
                Draft reminder
              </Button>
              {others.length > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setMergeOpen(true)}
                  className="h-9 rounded-full px-3 text-xs"
                >
                  Merge duplicate
                </Button>
              )}
            </>
          )}

          <div className="inline-flex items-center rounded-full border border-border bg-surface-secondary p-0.5">
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              aria-label="View statement"
              title="View statement"
              render={
                <Link href={`/reports/ledger?account=${party.accountId}`} />
              }
              className="size-7 rounded-full text-foreground hover:bg-card"
            >
              <PrinterIcon className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              aria-label="More options"
              onClick={() => setEditOpen(true)}
              className="size-7 rounded-full text-foreground hover:bg-card"
            >
              <MoreHorizontalIcon className="size-3.5" />
            </Button>
          </div>

          <div className="inline-flex items-center rounded-full border border-border bg-surface-secondary p-0.5">
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              aria-label="Previous party"
              render={<Link href="/parties" />}
              className="size-7 rounded-full text-foreground hover:bg-card"
            >
              <ChevronUpIcon className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              aria-label="Next party"
              render={<Link href="/parties" />}
              className="size-7 rounded-full text-foreground hover:bg-card"
            >
              <ChevronDownIcon className="size-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Two-Column Order Detail Grid (Twins 10 & 11) */}
      <div className="grid grid-cols-1 @4xl/main:grid-cols-3 gap-6 items-start">
        {/* Left Column (2/3 width): Entries Card + Account Summary Card + Reminder Drafts */}
        <div className="@4xl/main:col-span-2 space-y-4">
          {party.notes && (
            <div className="rounded-lg border border-border bg-card p-4 space-y-1.5">
              <span className="text-xs font-medium text-text-secondary">
                Note on party
              </span>
              <p className="text-xs text-foreground">
                <span className="rounded bg-surface-secondary border border-border px-2 py-0.5 text-foreground font-medium">
                  {party.notes}
                </span>
              </p>
            </div>
          )}

          {/* Stacked Card 1: Entries and payments */}
          <section className="rounded-lg border border-border bg-card p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-surface-secondary border border-border px-2.5 py-0.5 text-xs font-medium text-foreground">
                  <FileTextIcon className="size-3.5" />
                  <span>Entries and payments</span>
                </span>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7 rounded-full px-3 text-xs"
                  render={
                    <Link href={`/reports/ledger?account=${party.accountId}`} />
                  }
                >
                  View statement
                  <ArrowRightIcon aria-hidden="true" className="size-3" />
                </Button>
                <Button
                  primaryCta
                  size="sm"
                  className="h-9 rounded-full px-3.5 text-xs font-medium"
                  render={
                    <Link
                      href={
                        party.side === "debtor"
                          ? "/vouchers/new?type=sales"
                          : "/vouchers/new?type=purchase"
                      }
                    />
                  }
                >
                  {party.side === "debtor" ? "Record sale" : "Record purchase"}
                </Button>
              </div>
            </div>

            <PartyEntriesGrid entries={profile.entries} />
            {profile.balanceCleared && (
              <p className="text-xs text-muted-foreground">
                This account is fully settled — nothing is owed on either side.
              </p>
            )}
          </section>

          {/* Stacked Card 2: Account Summary Card with Label/Amount Rows and Bold Total (Twins 10 & 11) */}
          <section className="rounded-lg border border-border bg-card overflow-hidden">
            <div className="px-4 pt-4 pb-2">
              <h2 className="text-sm font-semibold text-foreground">
                Account summary
              </h2>
            </div>

            <div className="mx-4 mb-4 rounded-lg border border-border bg-card overflow-hidden">
              <div className="p-3.5 space-y-2.5 text-xs">
                <div className="grid grid-cols-3 items-center">
                  <span className="text-text-secondary">Total debits</span>
                  <span className="text-center text-text-secondary">
                    {profile.entries.length} entries
                  </span>
                  <span className="text-right tabular-nums text-foreground font-medium">
                    <Money value={totalDebit} tabular />
                  </span>
                </div>
                <div className="grid grid-cols-3 items-center">
                  <span className="text-text-secondary">Total credits</span>
                  <span className="text-center text-text-secondary">
                    Settled
                  </span>
                  <span className="text-right tabular-nums text-foreground font-medium">
                    <Money value={totalCredit} tabular />
                  </span>
                </div>

                <div className="grid grid-cols-3 items-center">
                  <span className="text-text-secondary">Overdue</span>
                  <span className="text-center text-text-secondary">
                    {party.creditPeriodDays !== null
                      ? `${party.creditPeriodDays}d credit`
                      : "Standard terms"}
                  </span>
                  <span className="text-right tabular-nums text-foreground font-medium">
                    <Money value={party.overdue} tabular zeroAsDash />
                  </span>
                </div>

                <div className="border-t border-border pt-2.5 flex items-center justify-between text-sm">
                  <span className="font-bold text-foreground">
                    Total outstanding
                  </span>
                  <span className="font-bold text-foreground tabular-nums">
                    <Money value={party.outstanding} tabular />
                  </span>
                </div>
              </div>

              {party.creditLimit !== null && (
                <div className="border-t border-border bg-surface-secondary/50 px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <span className="text-text-secondary">Credit limit</span>
                  <span className="font-medium text-foreground tabular-nums">
                    <Money value={party.creditLimit} tabular />
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* Stacked Card 3: Reminder drafts */}
          <section className="rounded-lg border border-border bg-card p-4 space-y-2.5 print:hidden">
            <h2 className="text-sm font-semibold text-foreground">
              Reminder drafts
            </h2>
            <p className="text-xs text-muted-foreground">
              Reminders are saved as drafts and are never sent without your
              approval.
            </p>
            {drafts.length === 0 ? (
              <p className="text-xs text-muted-foreground">No drafts yet.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {drafts.map((draft) => (
                  <li
                    key={draft.id}
                    className="rounded-lg border border-border bg-surface-secondary/40 p-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">{draft.channel}</Badge>
                      <span className="text-xs font-medium">
                        {draft.subject ?? "Payment reminder"}
                      </span>
                      {draft.amountDue && (
                        <span className="ms-auto text-xs">
                          <Money value={draft.amountDue} tabular />
                        </span>
                      )}
                      <span className="text-xs text-muted-foreground">
                        <DateText value={draft.createdAt} showTime />
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      {draft.body}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {canWrite && (
            <OpeningBillBreakupEditor
              ledgerId={party.accountId}
              booksBeginDate="2025-04-01"
              ledgerOpeningPaise={Math.round(
                Math.abs(Number(party.openingBalance || 0)) * 100,
              )}
              ledgerOpeningSide={
                party.side === "debtor"
                  ? Number(party.openingBalance || 0) >= 0
                    ? "Dr"
                    : "Cr"
                  : Number(party.openingBalance || 0) >= 0
                    ? "Cr"
                    : "Dr"
              }
            />
          )}
        </div>

        {/* Right Rail Column (1/3 width — Twins 10 & 11) */}
        <div className="rounded-lg border border-border bg-card p-4 divide-y divide-border space-y-4">
          {/* Contact Block */}
          <div className="space-y-2 pb-4">
            <h2 className="text-sm font-semibold text-foreground">
              {party.contactPerson || party.name}
            </h2>
            <div className="space-y-1.5 text-xs text-text-secondary">
              <div className="flex items-center gap-2">
                <MailIcon className="size-3.5 shrink-0" />
                <span className="truncate text-foreground">
                  {party.email || "No email on file"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <PhoneIcon className="size-3.5 shrink-0" />
                <span className="text-foreground">
                  {party.phone || "No phone on file"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <FileTextIcon className="size-3.5 shrink-0" />
                <span>{party.openBillCount} open bills</span>
              </div>
            </div>
          </div>

          {/* Address & GSTIN Block */}
          <div className="space-y-2 pb-4 pt-1 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-text-secondary">
                Billing address &amp; Statutory Compliance
              </span>
              {canWrite && party.gstin && (
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={statutoryPending}
                    onClick={() => {
                      setStatutoryNote(null);
                      startStatutoryTransition(async () => {
                        const res = await verifyPartyGstinLiveAction({
                          gstin: party.gstin!,
                          accountId: party.accountId,
                          forceRefresh: true,
                        });
                        if (!res.ok) setStatutoryNote(res.error);
                        else {
                          setStatutoryNote(
                            `GSTN verified: ${res.data.status}${res.data.taxpayerType ? ` (${res.data.taxpayerType})` : ""}`,
                          );
                          router.refresh();
                        }
                      });
                    }}
                  >
                    Refresh Live GSTIN
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={statutoryPending}
                    onClick={() => {
                      setStatutoryNote(null);
                      startStatutoryTransition(async () => {
                        const res = await trackPartyGstrComplianceAction({
                          gstin: party.gstin!,
                          accountId: party.accountId,
                          forceRefresh: true,
                        });
                        if (!res.ok) setStatutoryNote(res.error);
                        else {
                          setStatutoryNote(res.data.itcRiskReason);
                          router.refresh();
                        }
                      });
                    }}
                  >
                    Check Filing Track
                  </Button>
                </div>
              )}
            </div>
            <p className="text-foreground font-medium">{party.name}</p>
            <p className="text-text-secondary leading-relaxed">
              {party.address || "Registered place of business"}
              <br />
              {party.gstin ? `GSTIN: ${party.gstin}` : "Unregistered (B2C)"}
              {party.pan ? ` · PAN: ${party.pan}` : ""}
              {party.msmeNumber ? ` · Udyam: ${party.msmeNumber}` : ""}
            </p>
            {statutoryNote && (
              <p className="text-xs text-muted-foreground">{statutoryNote}</p>
            )}
          </div>

          {/* Credit Risk Bar (Twin 10 & 11) */}
          <div className="space-y-2 pb-4 pt-1 text-xs">
            <span className="block text-xs font-medium text-text-secondary">
              Credit risk
            </span>
            <p className="text-foreground">
              {overLimit
                ? "Party balance exceeds configured credit limit."
                : "Within normal credit terms. Ready for invoicing."}
            </p>
            <div className="grid grid-cols-3 gap-1.5 pt-1 text-center text-xs text-text-secondary">
              <div className="space-y-1">
                <div
                  className={
                    !overLimit
                      ? "h-1.5 rounded-full bg-success"
                      : "h-1.5 rounded-full bg-surface-secondary"
                  }
                />
                <span
                  className={!overLimit ? "font-semibold text-foreground" : ""}
                >
                  Low
                </span>
              </div>
              <div className="space-y-1">
                <div
                  className={
                    overLimit
                      ? "h-1.5 rounded-full bg-warning"
                      : "h-1.5 rounded-full bg-surface-secondary"
                  }
                />
                <span
                  className={overLimit ? "font-semibold text-foreground" : ""}
                >
                  Medium
                </span>
              </div>
              <div className="space-y-1">
                <div className="h-1.5 rounded-full bg-surface-secondary" />
                <span>High</span>
              </div>
            </div>
          </div>

          {/* Bank & Account Summary */}
          <div className="space-y-1.5 pb-4 pt-1 text-xs">
            <span className="block text-xs font-medium text-text-secondary">
              Account classification
            </span>
            <div className="flex items-center gap-2 text-foreground">
              <StoreIcon className="size-3.5 text-text-secondary shrink-0" />
              <span>
                {party.side === "debtor"
                  ? "Sundry Debtors"
                  : "Sundry Creditors"}
              </span>
            </div>
            {party.bankName && (
              <div className="flex items-center gap-2 text-foreground">
                <BuildingIcon className="size-3.5 text-text-secondary shrink-0" />
                <span>
                  {party.bankName}
                  {party.bankBranch ? ` (${party.bankBranch})` : ""}
                  {party.bankAccountNumber
                    ? ` · ${party.bankAccountNumber}`
                    : ""}
                  {party.bankIfsc ? ` · ${party.bankIfsc}` : ""}
                </span>
              </div>
            )}
            {party.bankBeneficiaryName && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Badge variant="success-light">Beneficiary Verified</Badge>
                <span>{party.bankBeneficiaryName}</span>
              </div>
            )}
          </div>

          {/* Tags Block */}
          <div className="space-y-2 pb-4 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-text-secondary">
                Tags
              </span>
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                aria-label="Add tag"
                onClick={() => {
                  if (!tags.includes("Priority")) {
                    setTags((prev) => [...prev, "Priority"]);
                  }
                }}
                className="size-5 text-text-secondary hover:text-foreground"
              >
                <PlusIcon className="size-3.5" />
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center rounded-md bg-surface-secondary px-2 py-0.5 text-xs font-medium text-foreground"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>

          {/* Timeline Block with "Leave a comment" Input (Twins 10 & 11) */}
          <div className="space-y-3 pt-1">
            <span className="block text-xs font-medium text-text-secondary">
              Timeline
            </span>

            <form onSubmit={handleAddComment}>
              <Input
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Leave a comment"
                aria-label="Leave a comment"
                className="h-9 rounded-lg border-border bg-card text-xs"
              />
            </form>

            <ol className="space-y-3 pt-1">
              {localComments.map((c, idx) => (
                <li
                  key={`comment-${idx}`}
                  className="flex items-start justify-between gap-2 text-xs"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-foreground" />
                    <span className="text-foreground">{c.text}</span>
                  </div>
                  <span className="text-xs text-text-secondary shrink-0">
                    {c.time}
                  </span>
                </li>
              ))}
              {profile.entries.slice(0, 3).map((entry) => (
                <li
                  key={`tl-${entry.voucherId}`}
                  className="flex items-start justify-between gap-2 text-xs"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-text-secondary/50" />
                    <span className="text-foreground">
                      Entry {entry.voucherNumber} posted to {party.name}{" "}
                      account.
                    </span>
                  </div>
                  <span className="text-xs text-text-secondary shrink-0">
                    <DateText value={entry.date} />
                  </span>
                </li>
              ))}
              {profile.entries.length === 0 && localComments.length === 0 && (
                <li className="flex items-start justify-between gap-2 text-xs">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-text-secondary/50" />
                    <span className="text-foreground">
                      Party account {party.name} created in chart of accounts.
                    </span>
                  </div>
                  <span className="text-xs text-text-secondary shrink-0">
                    Active
                  </span>
                </li>
              )}
            </ol>
          </div>
        </div>
      </div>

      <EditPartyDialog
        key={party.accountId}
        accountGroups={accountGroups}
        onOpenChange={setEditOpen}
        open={editOpen}
        party={party}
      />
      {canWrite && (
        <>
          <ReminderDialog
            onOpenChange={setReminderOpen}
            open={reminderOpen}
            party={party}
          />
          <MergeDialog
            onOpenChange={setMergeOpen}
            open={mergeOpen}
            others={others}
            party={party}
          />
        </>
      )}
    </div>
  );
}

function ReminderDialog({
  onOpenChange,
  open,
  party,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
  party: PartyRow;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [channel, setChannel] = useState<ReminderDraft["channel"]>("whatsapp");
  const [subject, setSubject] = useState("Payment reminder");
  const [body, setBody] = useState(
    `Dear ${party.contactPerson ?? party.name}, our records show ${party.outstanding} is still outstanding. Kindly settle it at your convenience.`,
  );
  const [error, setError] = useState<string | null>(null);

  function save() {
    if (!body.trim()) {
      setError("Write the message you want to keep as a draft.");
      return;
    }
    startTransition(async () => {
      const result = await saveReminderDraftAction({
        body,
        channel,
        partyAccountId: party.accountId,
        subject,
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Draft a reminder</DialogTitle>
          <DialogDescription>
            Saved as a draft only. Nothing leaves your account until you send
            it.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Channel</Label>
            <Select
              items={CHANNELS}
              value={channel}
              onValueChange={(value) =>
                value && setChannel(value as ReminderDraft["channel"])
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {CHANNELS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Subject</Label>
            <Input
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Message</Label>
            <Input
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button disabled={isPending} size="sm" onClick={save}>
            Save draft
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function MergeDialog({
  onOpenChange,
  open,
  others,
  party,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
  others: PartyRow[];
  party: PartyRow;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [choice, setChoice] = useState("");
  const [stage, setStage] = useState<"pick" | "confirm">("pick");
  const [error, setError] = useState<string | null>(null);

  const duplicate = others.find((row) => row.accountId === choice) ?? null;

  function merge() {
    if (!duplicate) return;
    startTransition(async () => {
      const result = await mergePartiesAction({
        keepAccountId: party.accountId,
        mergeAccountId: duplicate.accountId,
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
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setStage("pick");
        onOpenChange(next);
      }}
    >
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Merge duplicate party</DialogTitle>
          <DialogDescription>
            Everything moves into {party.name}. The duplicate account is removed
            only if it has no entries.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {stage === "pick" ? (
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground">
                Merge which duplicate?
              </Label>
              <Select
                items={others.map((row) => ({
                  value: row.accountId,
                  label: row.name,
                }))}
                value={choice}
                onValueChange={(value) => setChoice(value ?? "")}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {others.map((row) => (
                    <SelectItem key={row.accountId} value={row.accountId}>
                      {row.name}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
          ) : (
            duplicate && (
              <div className="flex flex-col gap-2 text-sm">
                <p>
                  <strong>{duplicate.name}</strong> will be merged into{" "}
                  <strong>{party.name}</strong>.
                </p>
                <p className="text-muted-foreground">
                  Open bills moved: {duplicate.openBillCount}. Outstanding after
                  the merge:{" "}
                  <Money
                    value={sum(party.outstanding, duplicate.outstanding)}
                    tabular
                  />
                  .
                </p>
                <p className="text-muted-foreground">
                  Contacts, GSTIN and bank details are kept from whichever
                  account is missing them.
                </p>
              </div>
            )
          )}
        </div>
        <DialogFooter>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          {stage === "pick" ? (
            <Button
              disabled={!duplicate}
              size="sm"
              onClick={() => setStage("confirm")}
            >
              Preview merge
            </Button>
          ) : (
            <Button
              disabled={isPending}
              size="sm"
              variant="primary" tone="critical"
              onClick={merge}
            >
              Confirm merge
            </Button>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function sum(a: string, b: string): string {
  return new Decimal(a).plus(b).toFixed(2);
}
