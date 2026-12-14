"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import type { AccountGroupRow } from "@coridawn/services/accounts";
import type {
  PartyProfile,
  PartyRow,
  ReminderDraft,
} from "@coridawn/services/parties";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  ArrowRightIcon,
  BuildingIcon,
  EditIcon,
  FileTextIcon,
  MailIcon,
  MessageSquareIcon,
  MoreHorizontalIcon,
  PhoneIcon,
  PlusIcon,
  PrinterIcon,
  StoreIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Money } from "@coridawn/ui/components/ui/money";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@coridawn/ui/components/reui/data-grid/data-grid";
import { DataGridPagination } from "@coridawn/ui/components/reui/data-grid/data-grid-pagination";
import { DataGridScrollArea } from "@coridawn/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@coridawn/ui/components/reui/data-grid/data-grid-table";
import { DataGridColumnHeader } from "@coridawn/ui/components/reui/data-grid/data-grid-column-header";
import { Section } from "@coridawn/ui/components/patterns/section";
import {
  DetailPage,
  KeyValueList,
  MiddleTruncate,
  RailSection,
  SurfaceTable,
  useResponsiveColumnVisibility,
  type ColumnPriority,
} from "@coridawn/ui/components/patterns/surface";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  mergePartiesAction,
  saveReminderDraftAction,
  trackPartyGstrComplianceAction,
  verifyPartyGstinLiveAction,
} from "@/app/(shell)/parties/actions";
import { useAssistantPageContext } from "@/components/shell/ai-panel-context";
import { SceneHeader } from "@/components/shell/scene-header";
import { OpeningBillBreakupEditor } from "@/components/billwise/opening-bill-breakup-editor";
import { LocationCornerMap } from "@/components/integrations/location-mini-map-card";
import { EditPartyDialog } from "./parties-screen";

const CHANNELS: { value: ReminderDraft["channel"]; label: string }[] = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "email", label: "Email" },
  { value: "sms", label: "SMS" },
];

type PartyEntry = PartyProfile["entries"][number];

const PARTY_ENTRIES_PRIORITIES: Record<string, ColumnPriority> = {
  date: "high",
  document: "high",
  narration: "low",
  debit: "high",
  credit: "medium",
  balance: "high",
};

function PartyEntriesGrid({ entries }: { entries: PartyEntry[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const columnVisibility = useResponsiveColumnVisibility(
    containerRef,
    PARTY_ENTRIES_PRIORITIES,
    { hideLowBelowPx: 660, hideMediumBelowPx: 480 },
  );

  const columns = useMemo(
    () =>
      [
        {
          id: "date",
          accessorFn: (entry) => entry.date,
          header: ({ column }) => (
            <DataGridColumnHeader column={column} title="Date" />
          ),
          cell: ({ row }) => (
            <span className="whitespace-nowrap tabular-nums">
              <DateText value={row.original.date} />
            </span>
          ),
          sortFn: "datetime",
          meta: { headerTitle: "Date" },
        },
        {
          id: "document",
          accessorFn: (entry) => entry.voucherNumber,
          header: ({ column }) => (
            <DataGridColumnHeader column={column} title="Document" />
          ),
          cell: ({ row }) => (
            <Link
              className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-foreground hover:underline"
              href={`/vouchers/${row.original.voucherId}`}
            >
              {row.original.voucherNumber}
              <ArrowRightIcon
                aria-hidden="true"
                className="size-3.5 shrink-0"
              />
            </Link>
          ),
          sortFn: "alphanumeric",
          meta: { headerTitle: "Document" },
        },
        {
          id: "narration",
          accessorFn: (entry) => entry.narration ?? "",
          header: ({ column }) => (
            <DataGridColumnHeader column={column} title="Note" />
          ),
          cell: ({ row }) => (
            <span className="text-muted-foreground">
              {row.original.narration ? (
                <MiddleTruncate text={row.original.narration} />
              ) : (
                "—"
              )}
            </span>
          ),
          sortFn: "alphanumeric",
          meta: { headerTitle: "Note" },
        },
        {
          id: "debit",
          accessorFn: (entry) => entry.debit,
          header: ({ column }) => (
            <DataGridColumnHeader column={column} title="Debit" />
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
            headerClassName: "text-right tabular-nums whitespace-nowrap",
            cellClassName: "text-right tabular-nums whitespace-nowrap",
          },
        },
        {
          id: "credit",
          accessorFn: (entry) => entry.credit,
          header: ({ column }) => (
            <DataGridColumnHeader column={column} title="Credit" />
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
            headerClassName: "text-right tabular-nums whitespace-nowrap",
            cellClassName: "text-right tabular-nums whitespace-nowrap",
          },
        },
        {
          id: "balance",
          accessorFn: (entry) => entry.balance,
          header: ({ column }) => (
            <DataGridColumnHeader column={column} title="Balance" />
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
            headerClassName: "text-right tabular-nums whitespace-nowrap",
            cellClassName: "text-right tabular-nums whitespace-nowrap",
          },
        },
      ] satisfies ColumnDef<DataGridFeatures, PartyEntry, unknown>[],
    [],
  );

  const table = useTable({
    features: dataGridFeatures,
    data: entries,
    columns,
    getRowId: (entry) => entry.voucherId,
    enableMultiSort: true,
    state: { columnVisibility },
  });

  return (
    <SurfaceTable ref={containerRef}>
      <DataGrid
        table={table}
        recordCount={entries.length}
        emptyMessage="Nothing has moved through this account yet."
        tableLayout={{
          width: "auto",
          rowBorder: true,
          headerBackground: true,
          headerBorder: true,
          headerSticky: false,
          columnsVisibility: false,
          columnsResizable: false,
          columnsMovable: false,
        }}
      >
        <DataGridContainer>
          <DataGridScrollArea>
            <DataGridTable />
          </DataGridScrollArea>
        </DataGridContainer>
        <DataGridPagination className="border-t border-border px-3.5" />
      </DataGrid>
    </SurfaceTable>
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

  const partyParentHref =
    party.side === "creditor" ? "/purchases/suppliers" : "/sales/customers";
  const partyParentLabel =
    party.side === "creditor" ? "Suppliers" : "Customers";

  const hasLocationMiniMap = Boolean(
    [party.addressLine1, party.address, party.city, party.pincode].some((p) =>
      Boolean(p && p.trim()),
    ),
  );

  const headerChips: React.ReactNode[] = [
    <Badge
      key="side"
      variant={profile.balanceCleared ? "success-light" : "secondary"}
    >
      {party.side === "debtor" ? "Customer" : "Supplier"}
    </Badge>,
    <Badge key="settlement" variant="outline">
      {profile.balanceCleared
        ? "Settled"
        : hasOverdue
          ? "Overdue balance"
          : "Open balance"}
    </Badge>,
    overLimit ? (
      <Badge key="limit" variant="warning">
        Over limit
      </Badge>
    ) : (
      <Badge key="group" variant="info-light" size="sm">
        {party.groupPath}
      </Badge>
    ),
  ];

  const complianceBadges: React.ReactNode[] = [
    ...(party.gstinStatus
      ? [
          <Badge
            key="gstin-status"
            variant={
              ["cancelled", "canceled", "suspended", "inactive"].includes(
                party.gstinStatus.toLowerCase(),
              )
                ? "destructive-light"
                : "success-light"
            }
          >
            GSTIN: {party.gstinStatus}
          </Badge>,
        ]
      : []),
    ...(party.gstRegistrationType?.toLowerCase() === "composition" ||
    party.gstTaxpayerType?.toLowerCase().includes("composition")
      ? [
          <Badge key="comp" variant="warning-light">
            Composition · No ITC
          </Badge>,
        ]
      : []),
    ...(party.gstReturnStatus?.itcRiskStatus === "itc_at_risk"
      ? [
          <Badge key="itc-risk" variant="destructive-light">
            ITC at Risk (GSTR-1 Pending)
          </Badge>,
        ]
      : []),
    ...(party.gstReturnStatus?.itcRiskStatus === "itc_safe"
      ? [
          <Badge key="itc-safe" variant="success-light">
            ITC Safe · GSTR-1{" "}
            {party.gstReturnStatus.latestGstr1Period ?? "Filed"}
          </Badge>,
        ]
      : []),
    ...(party.aadhaarSeedingStatus === "N"
      ? [
          <Badge key="pan" variant="destructive-light">
            Inoperative PAN · 20% u/s 206AA
          </Badge>,
        ]
      : []),
    ...(party.msmeCategory &&
    (party.msmeCategory === "micro" || party.msmeCategory === "small")
      ? [
          <Badge key="msme" variant="info-light">
            MSME {party.msmeCategory.toUpperCase()} · Sec. 43B(h)
          </Badge>,
        ]
      : []),
  ];

  const openingDecimal = new Decimal(party.openingBalance || "0");
  const ledgerOpeningPaise = openingDecimal.abs().times(100).round().toNumber();

  return (
    <>
      <DetailPage
        header={
          <SceneHeader
            variant="detail"
            parentHref={partyParentHref}
            parentLabel={partyParentLabel}
            title={party.name}
            starProps={{
              targetKey: `record:${party.side === "creditor" ? "supplier" : "customer"}:${party.accountId}`,
              label: party.name,
              href: `${partyParentHref}/${party.accountId}`,
              icon: party.side === "creditor" ? "store" : "parties",
              parentLabel: partyParentLabel,
            }}
            chips={headerChips}
            description={
              <>
                {party.gstin
                  ? `GSTIN ${party.gstin} • `
                  : "Unregistered party • "}
                {party.lastEntryDate ? (
                  <>
                    Last activity <DateText value={party.lastEntryDate} />
                  </>
                ) : (
                  "No posted entries yet"
                )}
              </>
            }
            actions={
              <>
                {canWrite && (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setEditOpen(true)}
                    >
                      <EditIcon aria-hidden="true" className="size-3.5" />
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setReminderOpen(true)}
                    >
                      <MessageSquareIcon
                        aria-hidden="true"
                        className="size-3.5"
                      />
                      Draft reminder
                    </Button>
                    {others.length > 0 && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setMergeOpen(true)}
                      >
                        Merge duplicate
                      </Button>
                    )}
                  </>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  className="size-control-sm"
                  aria-label="View statement"
                  title="View statement"
                  render={
                    <Link href={`/reports/ledger?account=${party.accountId}`} />
                  }
                >
                  <PrinterIcon className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  className="size-control-sm"
                  aria-label="More options"
                  onClick={() => setEditOpen(true)}
                >
                  <MoreHorizontalIcon className="size-3.5" />
                </Button>
              </>
            }
            prevNext={{
              previousHref: partyParentHref,
              nextHref: partyParentHref,
              previousLabel: "Previous party",
              nextLabel: "Next party",
            }}
          />
        }
        main={
          <>
            {party.notes && (
              <Section title="Note on party" surface>
                <p className="text-sm leading-relaxed text-foreground">
                  {party.notes}
                </p>
              </Section>
            )}

            <Section
              title="Entries and payments"
              surface
              surfacePadding="none"
              action={
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="rounded-full"
                    render={
                      <Link
                        href={`/reports/ledger?account=${party.accountId}`}
                      />
                    }
                  >
                    View statement
                    <ArrowRightIcon aria-hidden="true" className="size-3" />
                  </Button>
                  <Button
                    primaryCta
                    size="sm"
                    className="rounded-full"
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
                    {party.side === "debtor"
                      ? "Record sale"
                      : "Record purchase"}
                  </Button>
                </div>
              }
            >
              <PartyEntriesGrid entries={profile.entries} />
              {profile.balanceCleared && (
                <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
                  This account is fully settled — nothing is owed on either
                  side.
                </p>
              )}
            </Section>

            <Section title="Account summary" surface>
              <KeyValueList
                rows={[
                  {
                    key: "debits",
                    label: "Total debits",
                    meta: `${profile.entries.length} entries`,
                    value: <Money value={totalDebit} tabular />,
                  },
                  {
                    key: "credits",
                    label: "Total credits",
                    meta: "Settled",
                    value: <Money value={totalCredit} tabular />,
                  },
                  {
                    key: "overdue",
                    label: "Overdue",
                    meta:
                      party.creditPeriodDays !== null
                        ? `${party.creditPeriodDays}d credit`
                        : "Standard terms",
                    value: <Money value={party.overdue} tabular zeroAsDash />,
                  },
                ]}
                total={{
                  label: "Total outstanding",
                  value: <Money value={party.outstanding} tabular />,
                }}
                footer={
                  party.creditLimit !== null ? (
                    <>
                      <span className="text-muted-foreground">
                        Credit limit
                      </span>
                      <span className="font-medium tabular-nums text-foreground">
                        <Money value={party.creditLimit} tabular />
                      </span>
                    </>
                  ) : undefined
                }
              />
            </Section>

            <Section
              title="Reminder drafts"
              description="Reminders are saved as drafts and are never sent without your approval."
              surface
              surfacePadding={drafts.length === 0 ? "md" : "none"}
              className="print:hidden"
            >
              {drafts.length === 0 ? (
                <p className="text-xs text-muted-foreground">No drafts yet.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {drafts.map((draft) => (
                    <li key={draft.id} className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary">{draft.channel}</Badge>
                        <span className="text-xs font-medium text-foreground">
                          {draft.subject ?? "Payment reminder"}
                        </span>
                        {draft.amountDue && (
                          <span className="ms-auto text-xs font-medium tabular-nums">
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
            </Section>

            {canWrite && (
              <OpeningBillBreakupEditor
                ledgerId={party.accountId}
                booksBeginDate="2025-04-01"
                ledgerOpeningPaise={ledgerOpeningPaise}
                ledgerOpeningSide={
                  party.side === "debtor"
                    ? openingDecimal.gte(0)
                      ? "Dr"
                      : "Cr"
                    : openingDecimal.gte(0)
                      ? "Cr"
                      : "Dr"
                }
              />
            )}
          </>
        }
        rail={
          <>
            <RailSection className="pt-0">
              <LocationCornerMap
                entityType="party"
                entityId={party.accountId}
                title={party.name}
                address={party.addressLine1 || party.address}
                city={party.city}
                pincode={party.pincode}
                stateCode={party.stateCode}
                latitude={party.latitude}
                longitude={party.longitude}
                geoRefreshedAt={party.geoRefreshedAt}
                geocodePrecision={party.geocodePrecision}
                canRefreshLocation={canWrite && hasLocationMiniMap}
              >
                <div className="flex flex-col gap-2 pt-0.5">
                  <h2 className="pr-14 text-sm font-semibold tracking-tight text-foreground">
                    {party.contactPerson || party.name}
                  </h2>
                  <div className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <MailIcon
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate text-foreground">
                        {party.email || "No email on file"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <PhoneIcon
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="text-foreground">
                        {party.phone || "No phone on file"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <FileTextIcon
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{party.openBillCount} open bills</span>
                    </div>
                  </div>
                </div>
              </LocationCornerMap>
            </RailSection>

            <RailSection
              title="Billing address & Statutory Compliance"
              action={
                canWrite && party.gstin ? (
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
                ) : null
              }
            >
              <div className="flex flex-col gap-2 text-xs">
                <p className="font-medium text-foreground">{party.name}</p>
                <p className="leading-relaxed text-muted-foreground">
                  {party.address || "Registered place of business"}
                  <br />
                  {party.gstin ? `GSTIN: ${party.gstin}` : "Unregistered (B2C)"}
                  {party.pan ? ` · PAN: ${party.pan}` : ""}
                  {party.msmeNumber ? ` · Udyam: ${party.msmeNumber}` : ""}
                </p>
                {complianceBadges.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {complianceBadges}
                  </div>
                )}
                {statutoryNote && (
                  <p className="text-xs text-muted-foreground">
                    {statutoryNote}
                  </p>
                )}
              </div>
            </RailSection>

            <RailSection title="Credit risk">
              <p className="text-xs text-foreground">
                {overLimit
                  ? "Party balance exceeds configured credit limit."
                  : "Within normal credit terms. Ready for invoicing."}
              </p>
              <div className="grid grid-cols-3 gap-1.5 pt-1 text-center text-xs text-muted-foreground">
                <div className="flex flex-col gap-1">
                  <div
                    className={
                      !overLimit
                        ? "h-1.5 rounded-full bg-success"
                        : "h-1.5 rounded-full bg-surface-secondary"
                    }
                  />
                  <span
                    className={
                      !overLimit ? "font-semibold text-foreground" : ""
                    }
                  >
                    Low
                  </span>
                </div>
                <div className="flex flex-col gap-1">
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
                <div className="flex flex-col gap-1">
                  <div className="h-1.5 rounded-full bg-surface-secondary" />
                  <span>High</span>
                </div>
              </div>
            </RailSection>

            <RailSection title="Account classification">
              <div className="flex flex-col gap-1.5 text-xs">
                <div className="flex items-center gap-2 text-foreground">
                  <StoreIcon
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span>
                    {party.side === "debtor"
                      ? "Sundry Debtors"
                      : "Sundry Creditors"}
                  </span>
                </div>
                {party.bankName && (
                  <div className="flex items-center gap-2 text-foreground">
                    <BuildingIcon
                      className="size-3.5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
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
            </RailSection>

            <RailSection
              title="Tags"
              action={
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
                  className="size-5 text-muted-foreground hover:text-foreground"
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                </Button>
              }
            >
              <div className="flex flex-wrap gap-1.5">
                {tags.map((tag) => (
                  <Badge key={tag} variant="secondary">
                    {tag}
                  </Badge>
                ))}
              </div>
            </RailSection>

            <RailSection title="Timeline">
              <form onSubmit={handleAddComment}>
                <Input
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Leave a comment"
                  aria-label="Leave a comment"
                  className="text-xs"
                />
              </form>

              <ol className="flex flex-col gap-3 pt-1">
                {localComments.map((c, idx) => (
                  <li
                    key={`comment-${idx}`}
                    className="flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-foreground" />
                      <span className="text-foreground">{c.text}</span>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">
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
                      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground/50" />
                      <span className="text-foreground">
                        Entry {entry.voucherNumber} posted to {party.name}{" "}
                        account.
                      </span>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      <DateText value={entry.date} />
                    </span>
                  </li>
                ))}
                {profile.entries.length === 0 && localComments.length === 0 && (
                  <li className="flex items-start justify-between gap-2 text-xs">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground/50" />
                      <span className="text-foreground">
                        Party account {party.name} created in chart of accounts.
                      </span>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      Active
                    </span>
                  </li>
                )}
              </ol>
            </RailSection>
          </>
        }
      />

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
    </>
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
              variant="primary"
              tone="critical"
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
