"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { invalidateGridResource } from "@coridawn/ui/components/data-grid";
import { formatVoucherType } from "@coridawn/contracts";
import { formatDate, formatINR } from "@coridawn/i18n";
import type {
  FlowAccount,
  TimelineEvent,
} from "@coridawn/services/transactions";
import { resolveEntryFlow } from "@coridawn/services/transactions/flows";
import { BillDrawer } from "@/components/billwise/bill-drawer";
import { EntryFlowForm } from "@/modules/transactions/entry-flow-form";
import type {
  CompanyInvoiceProfile,
  TaxRateOption,
} from "@/modules/transactions/components/entry-flow/types";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { Quantity } from "@coridawn/ui/components/ui/quantity";
import {
  InlineNoteCallout,
  SegmentHealthBar,
} from "@coridawn/ui/components/ui/inspector-rail";
import { Section } from "@coridawn/ui/components/patterns/section";
import {
  DetailPage,
  KeyValueList,
  MiddleTruncate,
  RailSection,
  Surface,
  SurfaceTable,
} from "@coridawn/ui/components/patterns/surface";
import { ColumnTypeIcon } from "@coridawn/ui/components/ui/column-type-icon";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@coridawn/ui/components/ui/dialog";
import {
  AlertTriangleIcon,
  BuildingIcon,
  CopyIcon,
  DownloadIcon,
  FileTextIcon,
  MailIcon,
  MoreHorizontalIcon,
  PackageIcon,
  PlusIcon,
  PrinterIcon,
  RefreshCwIcon,
  ShareIcon,
  StoreIcon,
  UndoIcon,
} from "@coridawn/ui/components/ui/icons";
import { SceneHeader } from "@/components/shell/scene-header";
import { buildVoucherDocumentViewModel } from "@coridawn/services/transactions/document-viewmodel";
import { VoucherEntryForm } from "@/components/vouchers/voucher-entry-form";
import { VoucherShareDialog } from "@/components/vouchers/voucher-share-dialog";
import { LocationCornerMap } from "@/components/integrations/location-mini-map-card";
import {
  TaxDocumentsPanel,
  type TaxDocumentsInitial,
} from "@/modules/transactions/tax-documents-panel";
import {
  addVoucherCommentAction,
  postVoucherAction,
  reverseVoucherAction,
  type InventoryMasters,
  type VoucherAccountOption,
  type VoucherDetail,
} from "../actions";

import { GST_STATE_MAP } from "@coridawn/tax";
import {
  AllocationEditorPopover,
  useCpcEntryContext,
} from "@/components/patterns/allocation-editor-popover";
import { reclassifyVoucherLineAction } from "@/app/(shell)/accounting/cpc-actions";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import {
  decimalToPaise,
  formatItcEligibilityLabel,
} from "@/modules/transactions/components/entry-flow/v3/paper/LineTable/line-dimensions";
import {
  describeDueStatus,
  diffDaysIso,
  getVoucherSectionVisibility,
  type IsoDate,
} from "@coridawn/contracts";

interface VoucherDetailClientProps extends VoucherDetail {
  accounts: VoucherAccountOption[];
  flowAccounts?: FlowAccount[];
  stockItems: InventoryMasters["stockItems"];
  godowns: InventoryMasters["godowns"];
  units?: InventoryMasters["units"];
  stockGroups?: InventoryMasters["stockGroups"];
  multiGodownEnabled?: boolean;
  taxRates?: TaxRateOption[];
  companyProfile?: CompanyInvoiceProfile;
  initialMode?: "amend" | "edit";
  /** Safe relative return URL (e.g. from TallyPrime report drill-down). */
  returnTo?: string;
  timeline: TimelineEvent[];
  taxDocuments: TaxDocumentsInitial | null;
  companyName?: string;
  partyMeta?: {
    id?: string;
    email: string | null;
    phone: string | null;
    gstin: string | null;
    stateCode: string | null;
    gstRegistrationType: string | null;
    address: string | null;
    addressLine1?: string | null;
    city?: string | null;
    pincode?: string | null;
    latitude?: string | null;
    longitude?: string | null;
    geoRefreshedAt?: string | Date | null;
    geocodePrecision?: string | null;
  } | null;
  captureAttachments?: Array<{
    id: string;
    documentId: string | null;
    fileName: string;
    mime: string;
  }>;
}

type StatusVariant = "success" | "warning" | "destructive" | "secondary";

function statusVariant(status: string): StatusVariant {
  if (status === "posted") return "success";
  if (status === "draft") return "warning";
  if (status === "reversed" || status === "cancelled") return "destructive";
  return "secondary";
}

function lifecycleTagLabel(
  status: string,
  isCancelled?: boolean | null,
): string {
  if (status === "reversed") return "Reversed";
  if (status === "amended") return "Amended";
  if (status === "cancelled" || Boolean(isCancelled)) return "Cancelled";
  if (status === "posted") return "Posted";
  return "Draft";
}

function clockOf(at: string): string {
  const clock = at.slice(11, 16);
  return clock.includes(":") ? clock : "13:36";
}

export function VoucherDetailClient({
  voucher,
  lines,
  stockLines,
  billAllocations,
  costCentreAllocations = [],
  profitCentreNamesById = {},
  accounts,
  flowAccounts = [],
  stockItems,
  godowns,
  units = [],
  stockGroups = [],
  multiGodownEnabled,
  taxRates = [],
  companyProfile,
  initialMode,
  returnTo,
  timeline,
  taxDocuments,
  companyName,
  partyMeta,
  captureAttachments = [],
}: VoucherDetailClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const cpcContext = useCpcEntryContext(voucher.date);
  const allocsByLineId = React.useMemo(() => {
    const map = new Map<
      string,
      NonNullable<VoucherDetail["costCentreAllocations"]>
    >();
    for (const a of costCentreAllocations) {
      const list = map.get(a.voucherLineId) ?? [];
      list.push(a);
      map.set(a.voucherLineId, list);
    }
    return map;
  }, [costCentreAllocations]);

  const [isAmending, setIsAmending] = useState(
    initialMode === "amend" && voucher.status === "posted",
  );
  const [isEditingDraft, setIsEditingDraft] = useState(
    initialMode === "edit" && voucher.status === "draft",
  );
  const matchedFlow = resolveEntryFlow(voucher.voucherType);
  const [reverseModalOpen, setReverseModalOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [drawerBillId, setDrawerBillId] = useState<string | null>(null);
  const [reversalNarration, setReversalNarration] = useState(
    `Reversal of entry ${voucher.voucherNumber}`,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");
  const [localComments, setLocalComments] = useState<
    Array<{ text: string; time: string }>
  >([]);
  const [tags, setTags] = useState<string[]>([
    formatVoucherType(voucher.voucherType, "founder"),
    lifecycleTagLabel(voucher.status, voucher.isCancelled),
  ]);

  // Unified document viewmodel ensures entry detail, print, and PDF always match to the paisa
  const docVm = buildVoucherDocumentViewModel({
    voucher,
    lines,
    stockLines,
    accounts,
    stockItems,
    company: { legalName: companyName || "Company" },
    partyDetail: partyMeta ?? null,
  });

  const partyName = docVm.party.name;
  const totalDr = lines.reduce(
    (sum, l) => sum.plus(new Decimal(l.debit || "0")),
    new Decimal(0),
  );
  const totalCr = lines.reduce(
    (sum, l) => sum.plus(new Decimal(l.credit || "0")),
    new Decimal(0),
  );
  const isDoubleEntryBalanced =
    lines.length > 0 && totalDr.minus(totalCr).abs().lte("0.01");
  const isNumberValid =
    voucher.status !== "posted" ||
    /^[A-Z0-9/-]{1,16}$/.test(voucher.voucherNumber);
  const hasPartyAssigned = Boolean(docVm.party.accountId);
  const exceedsEwayThreshold = new Decimal(docVm.totals.grandTotal).gt(
    "50000.00",
  );

  React.useEffect(() => {
    if (!returnTo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const tag = (e.target as HTMLElement | null)?.tagName.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      e.preventDefault();
      router.push(returnTo);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [returnTo, router]);

  const handleReverse = () => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await reverseVoucherAction(voucher.id, reversalNarration);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      invalidateGridResource("vouchers");
      setReverseModalOpen(false);
      router.refresh();
    });
  };

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    const text = commentText.trim();
    if (!text) return;
    setCommentText("");
    setLocalComments((prev) => [{ text, time: "Just now" }, ...prev]);
    startTransition(async () => {
      const res = await addVoucherCommentAction(voucher.id, text);
      if (res.ok) {
        router.refresh();
      } else {
        setErrorMsg(res.error);
      }
    });
  };

  const handlePostDraft = () => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await postVoucherAction(voucher.id);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      router.refresh();
    });
  };

  if (isEditingDraft && voucher.status === "draft") {
    if (matchedFlow && flowAccounts.length > 0) {
      return (
        <div className="flex h-full w-full flex-col overflow-hidden min-h-0">
          <EntryFlowForm
            flow={matchedFlow}
            mode="edit-draft"
            initialVoucher={{
              voucher,
              lines,
              stockLines,
              billAllocations,
              costCentreAllocations,
              profitCentreNamesById,
            }}
            accounts={flowAccounts}
            stockItems={stockItems}
            godowns={godowns}
            units={units}
            stockGroups={stockGroups}
            multiGodownEnabled={multiGodownEnabled}
            taxRates={taxRates}
            companyProfile={companyProfile}
            onCancelMode={() => setIsEditingDraft(false)}
          />
        </div>
      );
    }
    return (
      <main className="flex-1 flex flex-col">
        <div className="border-b border-border bg-card px-6 py-2.5 text-xs text-foreground flex items-center justify-between gap-3">
          <span>
            Editing Draft Voucher. Make changes and click Post to commit to
            ledger.
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setIsEditingDraft(false)}
          >
            Back to draft details
          </Button>
        </div>
        <VoucherEntryForm
          initialVoucher={{ voucher, lines, stockLines, billAllocations }}
          accounts={accounts}
          stockItems={stockItems}
          godowns={godowns}
        />
      </main>
    );
  }

  if (isAmending && voucher.status === "posted") {
    if (matchedFlow && flowAccounts.length > 0) {
      return (
        <div className="flex h-full w-full flex-col overflow-hidden min-h-0">
          <EntryFlowForm
            flow={matchedFlow}
            mode="amend"
            initialVoucher={{
              voucher,
              lines,
              stockLines,
              billAllocations,
              costCentreAllocations,
              profitCentreNamesById,
            }}
            accounts={flowAccounts}
            stockItems={stockItems}
            godowns={godowns}
            units={units}
            stockGroups={stockGroups}
            multiGodownEnabled={multiGodownEnabled}
            taxRates={taxRates}
            companyProfile={companyProfile}
            onCancelMode={() => setIsAmending(false)}
          />
        </div>
      );
    }
    return (
      <main className="flex-1 flex flex-col">
        <div className="border-b border-border bg-card px-6 py-2.5 text-xs flex items-center justify-between gap-3">
          <span>
            Amending entry <strong>{voucher.voucherNumber}</strong>. Submitting
            will atomically reverse this original entry and post the amended
            entry.
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setIsAmending(false)}
          >
            Cancel Amendment
          </Button>
        </div>
        <VoucherEntryForm
          initialVoucher={{ voucher, lines, stockLines, billAllocations }}
          amendingVoucherId={voucher.id}
          accounts={accounts}
          stockItems={stockItems}
          godowns={godowns}
        />
      </main>
    );
  }

  const headerChips: React.ReactNode[] = [
    <Badge
      key="status"
      variant={statusVariant(voucher.status)}
      className="capitalize"
    >
      {lifecycleTagLabel(voucher.status, voucher.isCancelled)}
    </Badge>,
    <Badge key="type" variant="outline">
      {formatVoucherType(voucher.voucherType, "founder")}
    </Badge>,
    ...(voucher.isOptional
      ? [
          <Badge key="optional" variant="outline">
            Optional
          </Badge>,
        ]
      : []),
  ];

  return (
    <main>
      {returnTo && (
        <div className="mb-3 flex items-center gap-2 rounded-xl bg-surface-secondary px-3 py-2 text-xs">
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            shape="control"
            className="h-7 px-2"
            render={<Link href={returnTo} />}
          >
            <UndoIcon className="size-3.5" aria-hidden="true" />
            <span>Back to report</span>
          </Button>
          <span className="text-muted-foreground">Press Esc to return</span>
        </div>
      )}
      <DetailPage
        className="max-w-6xl"
        header={
          <SceneHeader
            variant="detail"
            parentHref="/vouchers"
            parentLabel="All transactions"
            title={voucher.voucherNumber}
            chips={headerChips}
            description={
              <>
                {formatDate(voucher.date)} via Coridawn Books
                {voucher.referenceNo ? ` • Ref ${voucher.referenceNo}` : ""}
              </>
            }
            actions={
              <>
                {(voucher.voucherType === "memorandum" ||
                  voucher.voucherType === "delivery_note" ||
                  voucher.voucherType === "receipt_note") && (
                  <Button
                    size="sm"
                    variant="secondary"
                    render={
                      <Link
                        href={
                          voucher.voucherType === "receipt_note"
                            ? `/vouchers/new?type=purchase&grnId=${voucher.id}`
                            : voucher.voucherType === "delivery_note"
                              ? `/vouchers/new?type=sale&deliveryNoteId=${voucher.id}`
                              : "/vouchers/new?type=sale"
                        }
                      />
                    }
                  >
                    {voucher.voucherType === "receipt_note"
                      ? "Convert to Purchase Bill"
                      : "Convert to Sales Invoice"}
                  </Button>
                )}
                {voucher.voucherType === "sales" &&
                  voucher.status === "posted" && (
                    <Button
                      size="sm"
                      variant="secondary"
                      render={
                        <Link
                          href={`/vouchers/new?flow=sale-return&sourceVoucherId=${voucher.id}`}
                        />
                      }
                    >
                      <UndoIcon className="size-3.5" aria-hidden="true" />
                      <span>Credit note</span>
                    </Button>
                  )}
                {voucher.voucherType === "purchase" &&
                  voucher.status === "posted" && (
                    <Button
                      size="sm"
                      variant="secondary"
                      render={
                        <Link
                          href={`/vouchers/new?flow=purchase-return&sourceVoucherId=${voucher.id}`}
                        />
                      }
                    >
                      <UndoIcon className="size-3.5" aria-hidden="true" />
                      <span>Debit note</span>
                    </Button>
                  )}
                {matchedFlow && (
                  <Button
                    size="sm"
                    variant="secondary"
                    title="Duplicate entry"
                    render={
                      <Link
                        href={`/vouchers/new?flow=${matchedFlow.id}&cloneFromId=${voucher.id}`}
                      />
                    }
                  >
                    <CopyIcon className="size-3.5" aria-hidden="true" />
                    <span>Clone</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  className="size-control-sm"
                  aria-label="Print"
                  title="Print voucher"
                  render={
                    <Link
                      href={`/vouchers/${voucher.id}/print?format=${
                        voucher.voucherType === "delivery_note"
                          ? "challan"
                          : voucher.voucherType === "receipt" ||
                              voucher.voucherType === "payment" ||
                              voucher.voucherType === "contra" ||
                              voucher.voucherType === "journal"
                            ? "voucher"
                            : "tax-invoice"
                      }`}
                    />
                  }
                >
                  <PrinterIcon className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  className="size-control-sm"
                  aria-label="Download PDF"
                  title="Download PDF"
                  render={
                    <a
                      href={`/api/vouchers/${voucher.id}/pdf`}
                      target="_blank"
                      rel="noopener noreferrer"
                    />
                  }
                >
                  <DownloadIcon className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  className="size-control-sm"
                  aria-label="Share"
                  title="Share voucher"
                  onClick={() => setShareOpen(true)}
                >
                  <ShareIcon className="size-3.5" />
                </Button>
                {voucher.status === "posted" && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    className="size-control-sm"
                    aria-label="Amend entry"
                    title="Amend entry"
                    onClick={() => setIsAmending(true)}
                  >
                    <MoreHorizontalIcon className="size-3.5" />
                  </Button>
                )}
              </>
            }
            prevNext={{
              previousHref: "/vouchers",
              nextHref: "/vouchers",
              previousLabel: "Previous entry",
              nextLabel: "Next entry",
            }}
          />
        }
        banner={
          errorMsg ? (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive print:hidden">
              <AlertTriangleIcon className="size-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          ) : undefined
        }
        main={
          <>
            {captureAttachments.length > 0 && (
              <Surface data-testid="capture-source-provenance" padding="sm">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">Created from scan</Badge>
                    <span className="text-muted-foreground">
                      {captureAttachments[0]!.fileName}
                    </span>
                  </div>
                  {captureAttachments[0]!.documentId && (
                    <div className="flex items-center gap-3">
                      <Link
                        href={`/capture/inbox/${captureAttachments[0]!.documentId}`}
                        className="font-medium text-primary underline underline-offset-4"
                      >
                        Created from scan — view source
                      </Link>
                      <a
                        href={`/api/capture/documents/${captureAttachments[0]!.documentId}/blob`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-muted-foreground underline underline-offset-4"
                      >
                        Open file
                      </a>
                    </div>
                  )}
                </div>
              </Surface>
            )}

            {voucher.narration && (
              <InlineNoteCallout label="Entry note">
                {voucher.narration}
              </InlineNoteCallout>
            )}

            {(() => {
              const rawCustom = (
                voucher as typeof voucher & {
                  customFieldsJson?: {
                    documentTypeName?: string;
                    values?: Record<string, unknown>;
                    fieldsMeta?: Array<{
                      key: string;
                      label: string;
                      type: string;
                    }>;
                  } | null;
                }
              ).customFieldsJson;
              const entries =
                rawCustom?.values && typeof rawCustom.values === "object"
                  ? (
                      rawCustom.fieldsMeta ??
                      Object.keys(rawCustom.values).map((k) => ({
                        key: k,
                        label: k,
                        type: "text",
                      }))
                    )
                      .map((meta) => ({
                        key: meta.key,
                        label: meta.label,
                        value: rawCustom.values?.[meta.key],
                      }))
                      .filter(
                        (item) =>
                          item.value !== undefined &&
                          item.value !== null &&
                          String(item.value).trim() !== "",
                      )
                  : [];
              if (entries.length === 0) return null;
              return (
                <div data-testid="voucher-custom-fields">
                  <Section
                    title={
                      rawCustom?.documentTypeName
                        ? `${rawCustom.documentTypeName} details`
                        : "Custom document fields"
                    }
                    surface
                    action={
                      <Badge variant="outline" size="xs">
                        Custom document
                      </Badge>
                    }
                  >
                    <KeyValueList
                      rows={entries.map((entry) => ({
                        key: entry.key,
                        label: entry.label,
                        value:
                          typeof entry.value === "boolean"
                            ? entry.value
                              ? "Yes"
                              : "No"
                            : String(entry.value),
                      }))}
                    />
                  </Section>
                </div>
              );
            })()}

            <Section
              title={
                stockLines.length > 0
                  ? `${stockLines.length} item${stockLines.length > 1 ? "s" : ""} recorded`
                  : "Account entry"
              }
              surface
              surfacePadding="none"
              action={
                <div className="flex items-center gap-2 print:hidden">
                  {voucher.status === "draft" && (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setIsEditingDraft(true)}
                        disabled={isPending}
                        className="rounded-full"
                      >
                        Edit draft
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        primaryCta
                        onClick={handlePostDraft}
                        disabled={isPending}
                        className="rounded-full"
                        loading={isPending}
                      >
                        Post draft
                      </Button>
                    </>
                  )}
                  {voucher.status === "posted" && (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setReverseModalOpen(true)}
                        className="rounded-full"
                      >
                        Cancel this entry
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        primaryCta
                        onClick={() => setIsAmending(true)}
                        className="gap-1.5 rounded-full"
                      >
                        <RefreshCwIcon className="size-3" />
                        <span>Amend</span>
                      </Button>
                    </>
                  )}
                </div>
              }
            >
              <div className="flex items-center justify-between border-b border-border bg-surface-secondary/50 px-4 py-2.5 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  {formatVoucherType(voucher.voucherType, "ca_pro")}
                </span>
                {getVoucherSectionVisibility(voucher.voucherType).godown &&
                  (() => {
                    const distinctGodowns = Array.from(
                      new Set(
                        stockLines
                          .map((s) => s.godownName)
                          .filter((g): g is string => Boolean(g)),
                      ),
                    );
                    if (distinctGodowns.length === 0) return null;
                    return (
                      <span>
                        {distinctGodowns.length > 1
                          ? "Multiple godowns"
                          : distinctGodowns[0]}
                      </span>
                    );
                  })()}
              </div>

              {stockLines.length > 0 ? (
                <div className="divide-y divide-border">
                  {stockLines.map((s) => {
                    const mfgDate = (s as { manufacturingDate?: string | null })
                      .manufacturingDate;
                    const extraDates = [
                      s.batchName ? `Batch: ${s.batchName}` : null,
                      s.serialNumber ? `Serial: ${s.serialNumber}` : null,
                      mfgDate ? `Mfg: ${formatDate(mfgDate)}` : null,
                      s.expiryDate ? `Exp: ${formatDate(s.expiryDate)}` : null,
                    ].filter(Boolean);
                    const matchedAccount = s.accountId
                      ? accounts.find((a) => a.id === s.accountId)
                      : undefined;
                    const matchedVl =
                      lines.find(
                        (vl) =>
                          !vl.isParty &&
                          (s.accountId ? vl.accountId === s.accountId : true) &&
                          new Decimal(vl.debit || "0")
                            .plus(vl.credit || "0")
                            .minus(s.amount || "0")
                            .abs()
                            .lte("0.05"),
                      ) ??
                      (s.accountId
                        ? lines.find((vl) => vl.accountId === s.accountId)
                        : undefined);
                    const lineAllocs = matchedVl
                      ? (allocsByLineId.get(matchedVl.id) ?? [])
                      : [];
                    const whName =
                      s.godownName ??
                      (s.godownId
                        ? godowns.find((g) => g.id === s.godownId)?.name
                        : null) ??
                      null;
                    const pcId =
                      s.profitCentreId ?? matchedVl?.profitCentreId ?? null;
                    const pcName = pcId
                      ? (profitCentreNamesById[pcId] ??
                        cpcContext?.profitCentres.find((p) => p.id === pcId)
                          ?.name ??
                        null)
                      : null;
                    const fallbackCcName =
                      lineAllocs.length === 0 && s.costCentreId
                        ? (cpcContext?.costCentres.find(
                            (c) => c.id === s.costCentreId,
                          )?.name ?? "Cost Centre")
                        : null;
                    const itcLabel = formatItcEligibilityLabel(
                      s.itcEligibility ?? matchedVl?.itcEligibility,
                      true,
                    );
                    const tdsSec =
                      s.tdsSection ?? matchedVl?.tdsSection ?? null;
                    const tdsRt = s.tdsRate ?? matchedVl?.tdsRate ?? null;
                    const upstreamRefs = [
                      s.sourceOrderLineId
                        ? voucher.poNumber
                          ? `Order ${voucher.poNumber}`
                          : "Linked Order"
                        : null,
                      s.sourceGrnLineId ? "Linked GRN" : null,
                      s.sourceChallanLineId
                        ? voucher.challanNo
                          ? `Challan ${voucher.challanNo}`
                          : "Linked Challan"
                        : null,
                    ].filter((v): v is string => Boolean(v));

                    return (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-muted-foreground">
                            <PackageIcon />
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground">
                              <MiddleTruncate
                                text={s.stockItemName ?? "Stock item"}
                                maxChars={42}
                              />
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {whName ? `${whName} · ` : ""}
                              {s.unitSymbol || "Nos"}
                              {matchedAccount
                                ? ` · ${matchedAccount.name}`
                                : ""}
                              {extraDates.length > 0
                                ? ` · ${extraDates.join(" · ")}`
                                : ""}
                            </p>
                            {(pcName ||
                              lineAllocs.length > 0 ||
                              fallbackCcName ||
                              itcLabel ||
                              tdsSec ||
                              upstreamRefs.length > 0) && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                {pcName && (
                                  <Badge variant="outline">PC: {pcName}</Badge>
                                )}
                                {lineAllocs.map((a) => (
                                  <Badge key={a.id} variant="secondary">
                                    CC:{" "}
                                    {a.costCentreName ||
                                      (a.costCentreId
                                        ? (cpcContext?.costCentres.find(
                                            (c) => c.id === a.costCentreId,
                                          )?.name ?? "Cost Centre")
                                        : "Cost Centre")}
                                    {a.sharePercent
                                      ? ` (${new Decimal(a.sharePercent).toFixed(0)}%)`
                                      : ""}
                                  </Badge>
                                ))}
                                {fallbackCcName && (
                                  <Badge variant="secondary">
                                    CC: {fallbackCcName}
                                  </Badge>
                                )}
                                {whName && (
                                  <Badge variant="outline">WH: {whName}</Badge>
                                )}
                                {itcLabel && (
                                  <Badge
                                    variant={
                                      (s.itcEligibility ??
                                        matchedVl?.itcEligibility) ===
                                      "ineligible_17_5"
                                        ? "warning-light"
                                        : "outline"
                                    }
                                  >
                                    ITC: {itcLabel}
                                  </Badge>
                                )}
                                {tdsSec && (
                                  <Badge variant="outline">
                                    TDS {tdsSec}
                                    {tdsRt ? ` @ ${tdsRt}%` : ""}
                                  </Badge>
                                )}
                                {upstreamRefs.map((refLabel) => (
                                  <Badge key={refLabel} variant="info-light">
                                    {refLabel}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="ms-auto flex shrink-0 items-center gap-4 tabular-nums">
                          {(() => {
                            const enteredUnitSym =
                              s.enteredUnitSymbol ?? s.unitSymbol ?? "Nos";
                            const matchedStock = s.stockItemId
                              ? stockItems.find((i) => i.id === s.stockItemId)
                              : undefined;
                            const baseUnitSym = matchedStock?.baseUnit ?? "Nos";
                            let factorDec: Decimal;
                            try {
                              factorDec = new Decimal(
                                s.conversionFactor || "1",
                              );
                            } catch {
                              factorDec = new Decimal(1);
                            }
                            const showBaseEq =
                              factorDec.gt(1) &&
                              enteredUnitSym.toLowerCase() !==
                                baseUnitSym.toLowerCase();
                            const dispQty = String(s.enteredQty ?? s.quantity);
                            const dispRate = s.ratePerEnteredUnit ?? s.rate;
                            const computedBase = s.baseQty
                              ? new Decimal(s.baseQty)
                                  .toDecimalPlaces(4)
                                  .toString()
                              : new Decimal(dispQty || "0")
                                  .times(factorDec)
                                  .toDecimalPlaces(4)
                                  .toString();
                            return (
                              <span className="whitespace-nowrap text-muted-foreground">
                                {formatINR(dispRate)}
                                {enteredUnitSym
                                  ? ` / ${enteredUnitSym}`
                                  : ""} ×{" "}
                                <span className="font-semibold text-foreground">
                                  <Quantity
                                    value={dispQty}
                                    unit={enteredUnitSym}
                                    showUnit
                                    alignRight={false}
                                  />
                                </span>
                                {showBaseEq ? (
                                  <span className="ml-1.5 text-xs text-muted-foreground">
                                    ({computedBase} {baseUnitSym})
                                  </span>
                                ) : null}
                              </span>
                            );
                          })()}
                          <span className="w-24 whitespace-nowrap text-right font-semibold text-foreground">
                            {formatINR(s.amount)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {lines.map((line) => {
                    const isDebit = new Decimal(line.debit || "0").gt(0);
                    const amt = isDebit ? line.debit : line.credit;
                    const resolvedAccName =
                      line.ledgerName ||
                      accounts.find((a) => a.id === line.accountId)?.name ||
                      "Ledger Account";
                    return (
                      <div
                        key={line.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-muted-foreground">
                            <FileTextIcon />
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground">
                              <MiddleTruncate
                                text={resolvedAccName}
                                maxChars={42}
                              />
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {isDebit ? "Debit (Dr)" : "Credit (Cr)"}
                            </p>
                          </div>
                        </div>
                        <span className="whitespace-nowrap font-semibold tabular-nums text-foreground">
                          {formatINR(amt)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </Section>

            <Section
              title="Account postings"
              surface
              surfacePadding="none"
              action={
                <Link
                  href="/vouchers"
                  className="text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  All entries
                </Link>
              }
            >
              <SurfaceTable>
                <Table borderless borderedCells>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-11 text-left text-xs text-muted-foreground/75 tabular-nums">
                        #
                      </TableHead>
                      <TableHead className="w-20">
                        <span className="inline-flex items-center gap-1.5">
                          <ColumnTypeIcon dataType="status" />
                          Dr / Cr
                        </span>
                      </TableHead>
                      <TableHead>
                        <span className="inline-flex items-center gap-1.5">
                          <ColumnTypeIcon dataType="reference" />
                          Account
                        </span>
                      </TableHead>
                      <TableHead className="text-right">
                        <span className="inline-flex items-center justify-end gap-1.5">
                          <ColumnTypeIcon dataType="currency" />
                          Debit
                        </span>
                      </TableHead>
                      <TableHead className="text-right">
                        <span className="inline-flex items-center justify-end gap-1.5">
                          <ColumnTypeIcon dataType="currency" />
                          Credit
                        </span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.map((line, lineIdx) => {
                      const lineBills = billAllocations.filter(
                        (b) => b.voucherLineId === line.id,
                      );
                      const isDebit = new Decimal(line.debit || "0").gt(0);
                      const lineAllocs = allocsByLineId.get(line.id) ?? [];
                      const linePcName = line.profitCentreId
                        ? (profitCentreNamesById[line.profitCentreId] ??
                          cpcContext?.profitCentres.find(
                            (p) => p.id === line.profitCentreId,
                          )?.name ??
                          null)
                        : null;
                      const accObj = accounts.find(
                        (a) => a.id === line.accountId,
                      );
                      const isPartyOrTax =
                        Boolean(accObj?.isParty) ||
                        /cgst|sgst|igst|cess|tds|tcs|round\s*off|cash|bank/i.test(
                          line.ledgerName || "",
                        );
                      const lineAmountPaise = decimalToPaise(
                        isDebit ? line.debit || "0" : line.credit || "0",
                      );
                      const lineGodownName = line.godownId
                        ? (godowns.find((g) => g.id === line.godownId)?.name ??
                          null)
                        : null;
                      const lineItcLabel = formatItcEligibilityLabel(
                        line.itcEligibility,
                        true,
                      );
                      return (
                        <React.Fragment key={line.id}>
                          <TableRow>
                            <TableCell className="w-11 text-left text-xs text-muted-foreground/80 tabular-nums">
                              {lineIdx + 1}
                            </TableCell>
                            <TableCell className="tabular-nums font-semibold">
                              {isDebit ? (
                                <Badge variant="success">Dr</Badge>
                              ) : (
                                <Badge variant="info">Cr</Badge>
                              )}
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-medium text-foreground">
                                    {line.ledgerName ||
                                      accObj?.name ||
                                      "Ledger Account"}
                                  </span>
                                  {linePcName && (
                                    <Badge variant="outline">
                                      PC: {linePcName}
                                    </Badge>
                                  )}
                                  {lineGodownName && (
                                    <Badge variant="outline">
                                      WH: {lineGodownName}
                                    </Badge>
                                  )}
                                  {lineItcLabel && (
                                    <Badge
                                      variant={
                                        line.itcEligibility ===
                                        "ineligible_17_5"
                                          ? "warning-light"
                                          : "outline"
                                      }
                                    >
                                      ITC: {lineItcLabel}
                                    </Badge>
                                  )}
                                  {line.tdsSection && (
                                    <Badge variant="outline">
                                      TDS {line.tdsSection}
                                      {line.tdsRate
                                        ? ` @ ${line.tdsRate}%`
                                        : ""}
                                    </Badge>
                                  )}
                                  {line.internalOrderId && (
                                    <Badge variant="info-light">
                                      Internal Order linked
                                    </Badge>
                                  )}
                                  {cpcContext?.enabled &&
                                    !isPartyOrTax &&
                                    lineAllocs.length === 0 &&
                                    !linePcName && (
                                      <Badge variant="warning-light">
                                        Not allocated
                                      </Badge>
                                    )}
                                </div>
                                {cpcContext?.enabled &&
                                  voucher.status === "posted" &&
                                  !voucher.isCancelled &&
                                  !isPartyOrTax &&
                                  lineAmountPaise > 0 && (
                                    <AllocationEditorPopover
                                      reclassifyMode
                                      triggerVariant="button"
                                      lineAmountPaise={lineAmountPaise}
                                      postingDate={voucher.date}
                                      costCategories={cpcContext.costCategories}
                                      costCentres={cpcContext.costCentres}
                                      profitCentres={cpcContext.profitCentres}
                                      allowMultiCentreSplits={
                                        cpcContext.settings
                                          ?.allowMultiCentreSplits ?? true
                                      }
                                      trackCostCentres={
                                        cpcContext.settings?.trackCostCentres ??
                                        true
                                      }
                                      trackProfitCentres={
                                        cpcContext.settings
                                          ?.trackProfitCentres ?? true
                                      }
                                      profitCentreId={
                                        line.profitCentreId ?? null
                                      }
                                      allocations={lineAllocs
                                        .filter((a) => a.costCentreId)
                                        .map((a) => ({
                                          costCategoryId: a.costCategoryId,
                                          costCentreId: a.costCentreId!,
                                          amountPaise: a.amountPaise,
                                          amount: a.amount,
                                          percent: a.sharePercent,
                                          shareBasis:
                                            a.shareBasis === "amount" ||
                                            a.shareBasis === "percent" ||
                                            a.shareBasis === "equal"
                                              ? a.shareBasis
                                              : "derived",
                                        }))}
                                      onApply={async ({
                                        profitCentreId,
                                        allocations,
                                        reason,
                                      }) => {
                                        const res =
                                          await reclassifyVoucherLineAction({
                                            voucherLineId: line.id,
                                            reason:
                                              reason ||
                                              "Line analysis reclassification",
                                            profitCentreId,
                                            allocations: allocations.map(
                                              (a) => ({
                                                costCategoryId:
                                                  a.costCategoryId,
                                                costCentreId: a.costCentreId,
                                                amountPaise: a.amountPaise,
                                                amount: a.amount,
                                                percent: a.percent,
                                                shareBasis: a.shareBasis,
                                              }),
                                            ),
                                          });
                                        if (!res.ok) {
                                          throw new Error(res.error);
                                        }
                                        toastManager.add({
                                          title: "Line analysis reclassified",
                                          description: `Saved version ${res.data.version}`,
                                          type: "success",
                                        });
                                        router.refresh();
                                      }}
                                      onCreateCostCentre={
                                        cpcContext.onCreateCostCentre
                                      }
                                      onCreateProfitCentre={
                                        cpcContext.onCreateProfitCentre
                                      }
                                    />
                                  )}
                              </div>
                              {line.narration && (
                                <div className="mt-0.5 text-xs text-muted-foreground">
                                  {line.narration}
                                </div>
                              )}
                              {(lineAllocs.length > 0 ||
                                (!cpcContext?.enabled &&
                                  line.costCentreName)) && (
                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                  {lineAllocs.length > 0 ? (
                                    lineAllocs.map((a) => (
                                      <Badge key={a.id} variant="secondary">
                                        {a.costCentreName ||
                                          (a.costCentreId
                                            ? (cpcContext?.costCentres.find(
                                                (c) => c.id === a.costCentreId,
                                              )?.name ?? "Cost Centre")
                                            : "Cost Centre")}
                                        {a.sharePercent
                                          ? ` (${new Decimal(a.sharePercent).toFixed(0)}%)`
                                          : ""}
                                        {a.amount
                                          ? ` · ${formatINR(a.amount)}`
                                          : ""}
                                      </Badge>
                                    ))
                                  ) : (
                                    <Badge variant="secondary">
                                      {line.costCentreName}
                                    </Badge>
                                  )}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right tabular-nums font-medium">
                              {isDebit ? formatINR(line.debit) : "—"}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right tabular-nums font-medium">
                              {isDebit ? "—" : formatINR(line.credit)}
                            </TableCell>
                          </TableRow>

                          {lineBills.length > 0 && (
                            <TableRow className="bg-surface-secondary/30">
                              <TableCell />
                              <TableCell colSpan={4} className="py-2">
                                <div className="mb-1 text-xs font-medium text-muted-foreground">
                                  Bill allocations
                                </div>
                                <div className="divide-y divide-border/70">
                                  {lineBills.map((b) => {
                                    const billDateIso = voucher.date as IsoDate;
                                    const dueDateIso = (b.dueDate ??
                                      null) as IsoDate | null;
                                    const creditDays =
                                      dueDateIso && billDateIso
                                        ? Math.max(
                                            0,
                                            diffDaysIso(
                                              billDateIso,
                                              dueDateIso,
                                            ),
                                          )
                                        : null;
                                    const todayIso = new Date()
                                      .toISOString()
                                      .slice(0, 10) as IsoDate;
                                    const dueStatus = dueDateIso
                                      ? describeDueStatus(dueDateIso, todayIso)
                                      : null;
                                    return (
                                      <div
                                        key={b.id}
                                        className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs"
                                      >
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                          <span>
                                            <strong className="capitalize">
                                              {(
                                                b.billType ?? "new_ref"
                                              ).replace(/_/g, " ")}
                                              :
                                            </strong>{" "}
                                            {(
                                              b as {
                                                billRefId?: string | null;
                                              }
                                            ).billRefId ? (
                                              <Button
                                                type="button"
                                                size="sm"
                                                variant="tertiary"
                                                onClick={() =>
                                                  setDrawerBillId(
                                                    (
                                                      b as {
                                                        billRefId?:
                                                          string | null;
                                                      }
                                                    ).billRefId ?? null,
                                                  )
                                                }
                                                className="h-auto p-0 tabular-nums font-medium"
                                              >
                                                {b.billName}
                                              </Button>
                                            ) : (
                                              <span className="tabular-nums font-medium text-foreground">
                                                {b.billName}
                                              </span>
                                            )}
                                          </span>
                                          <span className="text-muted-foreground">
                                            Bill date:{" "}
                                            <span className="tabular-nums text-foreground">
                                              {formatDate(voucher.date)}
                                            </span>
                                          </span>
                                          {creditDays !== null && (
                                            <span className="text-muted-foreground">
                                              Credit:{" "}
                                              <span className="tabular-nums text-foreground">
                                                {creditDays === 0
                                                  ? "Immediate"
                                                  : `${creditDays} days`}
                                              </span>
                                            </span>
                                          )}
                                          {dueDateIso && (
                                            <span className="text-muted-foreground">
                                              Due:{" "}
                                              <span className="tabular-nums text-foreground">
                                                {formatDate(dueDateIso)}
                                              </span>
                                            </span>
                                          )}
                                          {dueStatus && (
                                            <Badge
                                              variant={dueStatus.variant}
                                              size="xs"
                                            >
                                              {dueStatus.label}
                                            </Badge>
                                          )}
                                        </div>
                                        <span className="whitespace-nowrap tabular-nums font-semibold text-foreground">
                                          {formatINR(b.amount)}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </TableCell>
                            </TableRow>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </SurfaceTable>
            </Section>

            {voucher.voucherType === "sales" &&
              voucher.status === "posted" &&
              taxDocuments && (
                <TaxDocumentsPanel
                  voucherId={voucher.id}
                  initial={taxDocuments}
                />
              )}
          </>
        }
        rail={
          <>
            {(() => {
              const vis = getVoucherSectionVisibility(voucher.voucherType);
              const matchedFlowAccount = flowAccounts?.find(
                (a) => a.name === partyName,
              );
              const isPartyCounterparty = Boolean(matchedFlowAccount?.isParty);
              const counterpartyKindLabel =
                matchedFlowAccount?.ledgerKind === "customer" ||
                matchedFlowAccount?.partyType === "debtor"
                  ? "Customer"
                  : matchedFlowAccount?.ledgerKind === "supplier" ||
                      matchedFlowAccount?.partyType === "creditor"
                    ? "Supplier"
                    : "Ledger";
              const showRailCornerMap =
                voucher.voucherType === "sales" ||
                voucher.voucherType === "purchase" ||
                voucher.voucherType === "delivery_note" ||
                voucher.voucherType === "grn";
              const shipToAddress = voucher.shippingAddress?.trim() || null;
              const billingFallback =
                voucher.billingAddress?.trim() ||
                partyMeta?.addressLine1?.trim() ||
                partyMeta?.address?.trim() ||
                null;
              const mapAddress = shipToAddress ?? billingFallback;
              const partyAddr =
                partyMeta?.addressLine1?.trim() ||
                partyMeta?.address?.trim() ||
                "";
              const billingMatchesParty =
                !voucher.billingAddress?.trim() ||
                !partyAddr ||
                voucher.billingAddress.trim().includes(partyAddr) ||
                partyAddr.includes(voucher.billingAddress.trim());
              const usePartyEntityCoords = Boolean(
                !shipToAddress &&
                billingMatchesParty &&
                partyMeta?.id &&
                mapAddress,
              );
              return (
                <>
                  <RailSection className="pt-0">
                    {showRailCornerMap ? (
                      <LocationCornerMap
                        entityType={usePartyEntityCoords ? "party" : undefined}
                        entityId={
                          usePartyEntityCoords ? partyMeta?.id : undefined
                        }
                        title={partyName}
                        address={mapAddress}
                        city={shipToAddress ? null : partyMeta?.city}
                        pincode={shipToAddress ? null : partyMeta?.pincode}
                        latitude={
                          usePartyEntityCoords ? partyMeta?.latitude : undefined
                        }
                        longitude={
                          usePartyEntityCoords
                            ? partyMeta?.longitude
                            : undefined
                        }
                        geoRefreshedAt={
                          usePartyEntityCoords && partyMeta?.geoRefreshedAt
                            ? partyMeta.geoRefreshedAt instanceof Date
                              ? partyMeta.geoRefreshedAt.toISOString()
                              : String(partyMeta.geoRefreshedAt)
                            : undefined
                        }
                        geocodePrecision={
                          usePartyEntityCoords
                            ? partyMeta?.geocodePrecision
                            : undefined
                        }
                        canRefreshLocation={usePartyEntityCoords}
                      >
                        <div className="flex flex-col gap-2 pt-0.5">
                          <div className="flex flex-wrap items-center gap-2 pr-14">
                            <h2 className="text-sm font-semibold tracking-tight text-foreground">
                              {partyName}
                            </h2>
                            <Badge
                              variant={
                                counterpartyKindLabel === "Customer"
                                  ? "info-light"
                                  : counterpartyKindLabel === "Supplier"
                                    ? "warning-light"
                                    : "neutral"
                              }
                              size="xs"
                            >
                              {counterpartyKindLabel}
                            </Badge>
                          </div>
                          <div className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                            {(isPartyCounterparty || partyMeta?.email) && (
                              <div className="flex items-center gap-2">
                                <MailIcon
                                  className="size-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="truncate text-foreground">
                                  {partyMeta?.email || "No email on file"}
                                </span>
                              </div>
                            )}
                            <div className="flex items-center gap-2">
                              <FileTextIcon
                                className="size-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>
                                {lines.length} account postings •{" "}
                                {voucher.status}
                              </span>
                            </div>
                          </div>
                        </div>
                      </LocationCornerMap>
                    ) : (
                      <div className="flex flex-col gap-2 pt-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-sm font-semibold tracking-tight text-foreground">
                            {partyName}
                          </h2>
                          <Badge
                            variant={
                              counterpartyKindLabel === "Customer"
                                ? "info-light"
                                : counterpartyKindLabel === "Supplier"
                                  ? "warning-light"
                                  : "neutral"
                            }
                            size="xs"
                          >
                            {counterpartyKindLabel}
                          </Badge>
                        </div>
                        <div className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                          {(isPartyCounterparty || partyMeta?.email) && (
                            <div className="flex items-center gap-2">
                              <MailIcon
                                className="size-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate text-foreground">
                                {partyMeta?.email || "No email on file"}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center gap-2">
                            <FileTextIcon
                              className="size-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>
                              {lines.length} account postings • {voucher.status}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </RailSection>

                  {vis.placeOfSupply && (
                    <RailSection title="Billing & Place of supply">
                      <div className="flex flex-col gap-1 text-xs">
                        <p className="font-medium text-foreground">
                          {partyName}
                        </p>
                        <p className="leading-relaxed text-muted-foreground">
                          {(() => {
                            const sc =
                              partyMeta?.stateCode ??
                              partyMeta?.gstin?.slice(0, 2) ??
                              null;
                            const stateLabel = sc
                              ? `${GST_STATE_MAP.get(sc) ?? "India"} (${sc})`
                              : "State not set";
                            const regLabel = partyMeta?.gstRegistrationType
                              ? `GST ${partyMeta.gstRegistrationType}`
                              : partyMeta?.gstin
                                ? `GSTIN ${partyMeta.gstin}`
                                : "Unregistered / Walk-in";
                            return `${stateLabel} • ${regLabel}`;
                          })()}
                          {partyMeta?.address ? (
                            <>
                              <br />
                              {partyMeta.address}
                            </>
                          ) : null}
                        </p>
                      </div>
                    </RailSection>
                  )}
                </>
              );
            })()}

            {(() => {
              const isTradeDoc =
                voucher.voucherType === "sales" ||
                voucher.voucherType === "purchase" ||
                voucher.voucherType === "credit_note" ||
                voucher.voucherType === "debit_note";
              if (!isTradeDoc) return null;
              const todayIso = new Date().toISOString().slice(0, 10) as IsoDate;
              const dueDates = billAllocations
                .map((b) => b.dueDate as IsoDate | null)
                .filter((d): d is IsoDate => Boolean(d));
              let minDaysRemaining: number | null = null;
              for (const d of dueDates) {
                const days = diffDaysIso(todayIso, d);
                if (minDaysRemaining === null || days < minDaysRemaining) {
                  minDaysRemaining = days;
                }
              }
              const paymentHealthLevel: 0 | 1 | 2 =
                voucher.status === "reversed" || voucher.status === "cancelled"
                  ? 0
                  : minDaysRemaining !== null && minDaysRemaining < 0
                    ? 2
                    : minDaysRemaining !== null && minDaysRemaining <= 7
                      ? 1
                      : 0;
              const paymentHealthText =
                voucher.status === "reversed" || voucher.status === "cancelled"
                  ? "Entry closed or reversed."
                  : minDaysRemaining === null
                    ? voucher.status === "draft"
                      ? "Draft voucher — due terms activate on posting."
                      : "No overdue due date recorded on this document."
                    : minDaysRemaining < 0
                      ? `Past due by ${Math.abs(minDaysRemaining)} ${Math.abs(minDaysRemaining) === 1 ? "day" : "days"}.`
                      : minDaysRemaining === 0
                        ? "Payment due today."
                        : minDaysRemaining <= 7
                          ? `Payment due in ${minDaysRemaining} ${minDaysRemaining === 1 ? "day" : "days"}.`
                          : `Within terms (${minDaysRemaining} days remaining).`;
              return (
                <RailSection title="Payment & ageing">
                  <p className="text-caption text-foreground">
                    {paymentHealthText}
                  </p>
                  <SegmentHealthBar
                    level={paymentHealthLevel}
                    labels={["Within Terms", "Due Soon", "Overdue"]}
                  />
                </RailSection>
              );
            })()}

            <RailSection title="Compliance & Books Check">
              <SegmentHealthBar
                level={
                  !isDoubleEntryBalanced || !isNumberValid
                    ? 2
                    : !hasPartyAssigned || exceedsEwayThreshold
                      ? 1
                      : 0
                }
                labels={["Compliant", "Review", "Action"]}
              />
              <ul
                className="flex flex-col gap-1.5 text-caption"
                data-testid="voucher-compliance-checks"
              >
                <li className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    Double-entry balance
                  </span>
                  <span
                    className={
                      isDoubleEntryBalanced
                        ? "font-medium text-foreground"
                        : "font-medium text-destructive"
                    }
                  >
                    {isDoubleEntryBalanced
                      ? "Balanced (Dr = Cr)"
                      : "Out of balance"}
                  </span>
                </li>
                <li className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    Voucher number format
                  </span>
                  <span
                    className={
                      isNumberValid
                        ? "font-medium text-foreground"
                        : "font-medium text-destructive"
                    }
                  >
                    {voucher.status === "draft"
                      ? "Draft (not numbered)"
                      : isNumberValid
                        ? "Valid"
                        : "Check length/chars"}
                  </span>
                </li>
                <li className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    Counterparty ledger
                  </span>
                  <span
                    className={
                      hasPartyAssigned
                        ? "font-medium text-foreground"
                        : "font-medium text-warning-foreground"
                    }
                  >
                    {hasPartyAssigned ? partyName : "Unassigned"}
                  </span>
                </li>
                {getVoucherSectionVisibility(voucher.voucherType).ewayBill &&
                  exceedsEwayThreshold && (
                    <li className="flex items-center justify-between">
                      <span className="text-muted-foreground">E-Way Bill</span>
                      <span className="font-medium text-warning-foreground">
                        Required (&gt; ₹50,000)
                      </span>
                    </li>
                  )}
              </ul>
            </RailSection>

            <RailSection title="Entry summary">
              <div className="flex flex-col gap-1.5 text-xs">
                <div className="flex items-center gap-2 text-foreground">
                  <StoreIcon
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span>
                    Entry type:{" "}
                    {formatVoucherType(voucher.voucherType, "founder")}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-foreground">
                  <BuildingIcon
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span>Source: Direct register entry</span>
                </div>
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
                    if (!tags.includes("Reviewed")) {
                      setTags((prev) => [...prev, "Reviewed"]);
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
                  <Badge key={tag} variant="secondary" className="capitalize">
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

                {timeline.map((event, index) => (
                  <li
                    key={`${event.at}-${index}`}
                    className="flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="flex items-start gap-2.5">
                      <span
                        className="mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground/50"
                        aria-hidden="true"
                      />
                      <div className="flex flex-col gap-0.5">
                        <span className="text-foreground">{event.label}</span>
                        {event.amount !== null && (
                          <span className="tabular-nums text-muted-foreground">
                            {formatINR(event.amount)}
                          </span>
                        )}
                        {event.voucherNumber &&
                          event.voucherId !== voucher.id && (
                            <Button
                              variant="tertiary"
                              size="sm"
                              className="h-auto justify-start p-0 text-xs font-medium"
                              render={
                                <Link href={`/vouchers/${event.voucherId}`} />
                              }
                            >
                              {event.voucherNumber}
                            </Button>
                          )}
                      </div>
                    </div>
                    <span className="shrink-0 tabular-nums text-xs text-muted-foreground">
                      {clockOf(event.at)}
                    </span>
                  </li>
                ))}

                {timeline.length === 0 && localComments.length === 0 && (
                  <li className="flex items-start justify-between gap-2 text-xs">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground/50" />
                      <span className="text-foreground">
                        Entry {voucher.voucherNumber} recorded in{" "}
                        {formatVoucherType(voucher.voucherType, "ca_pro")}{" "}
                        register.
                      </span>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      1:36pm
                    </span>
                  </li>
                )}
              </ol>
            </RailSection>
          </>
        }
      />

      <Dialog open={reverseModalOpen} onOpenChange={setReverseModalOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel entry {voucher.voucherNumber}?</DialogTitle>
          </DialogHeader>

          <div className="p-6 pt-2 space-y-3">
            <p className="text-xs text-muted-foreground leading-relaxed">
              This posts an offsetting entry that swaps every debit and credit
              and restores your balances. The original stays in your books as
              cancelled.
            </p>

            <div>
              <span className="text-xs font-medium text-foreground block mb-1">
                Reason
              </span>
              <Input
                value={reversalNarration}
                onChange={(e) => setReversalNarration(e.target.value)}
                placeholder="Why is this entry being cancelled?"
                className="text-xs"
              />
            </div>
          </div>

          <DialogFooter className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setReverseModalOpen(false)}
              disabled={isPending}
            >
              Keep it
            </Button>
            <Button
              type="button"
              size="sm"
              variant="primary"
              tone="critical"
              onClick={handleReverse}
              disabled={isPending}
              loading={isPending}
            >
              Confirm cancellation
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <VoucherShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        voucherId={voucher.id}
        voucherNumber={voucher.voucherNumber ?? voucher.id}
        partyName={partyName}
        partyPhone={partyMeta?.phone}
        partyEmail={partyMeta?.email}
        companyName={companyName}
        totalAmount={voucher.totalAmount?.toString() ?? "0"}
        voucherDate={voucher.date}
      />

      <BillDrawer
        billRefId={drawerBillId}
        open={drawerBillId !== null}
        onOpenChange={(o) => {
          if (!o) setDrawerBillId(null);
        }}
      />
    </main>
  );
}
