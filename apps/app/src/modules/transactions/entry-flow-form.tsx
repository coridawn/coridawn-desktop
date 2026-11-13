"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import {
  dueDateFrom,
  emptyLine,
  lineAmount,
  type EntryFlow,
  type FlowLine,
} from "@indisoftpro/services/transactions/flows";
import type {
  FlowAccount,
  FlowPreview,
  FlowSubmission,
  NewParty,
  OpenBill,
} from "@indisoftpro/services/transactions";
import { type InventoryMasters } from "@/app/(shell)/vouchers/actions";
import {
  createPartyAction,
  getOpenBillsAction,
  postFlowAction,
  previewFlowAction,
  saveFlowDraftAction,
} from "@/app/(shell)/vouchers/flow-actions";
import {
  checkVoucherAnomaliesAction,
  recordAiSuggestionFeedbackAction,
  suggestNextLineGhostAction,
} from "@/app/(shell)/vouchers/ai-actions";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { EntryTopbar } from "./components/entry-flow/entry-topbar";
import { EntrySheet } from "./components/entry-flow/entry-sheet";
import {
  SectionAccordion,
  type VoucherAccordionSectionDescriptor,
} from "./components/entry-flow/section-accordion";
import { SettingsRail } from "./components/entry-flow/settings-rail";
import { HeaderSection } from "./components/entry-flow/sections/header-section";
import { PartySection } from "./components/entry-flow/sections/party-section";
import {
  ItemsSection,
  type LineExtraMeta,
} from "./components/entry-flow/sections/items-section";
import { TaxTotalsSection } from "./components/entry-flow/sections/tax-totals-section";
import { PaymentSection } from "./components/entry-flow/sections/payment-section";
import { NotesAttachmentsSection } from "./components/entry-flow/sections/notes-attachments-section";
import { RemindersSection } from "./components/entry-flow/sections/reminders-section";
import { AccountingImpactSection } from "./components/entry-flow/sections/accounting-impact-section";
import { TemplatePickerDialog } from "./components/entry-flow/template-picker-dialog";
import { AiDescribeDialog } from "./components/entry-flow/ai-describe-dialog";
import { ShortcutsDialog } from "./components/entry-flow/shortcuts-dialog";
import { SendVoucherDialog } from "./components/entry-flow/send-voucher-dialog";
import { ActivityTimelineSection } from "./components/entry-flow/sections/activity-timeline-section";
import {
  formatInr,
  formatIsoToDdMmYyyy,
  formatStateLabel,
  INDIAN_STATES,
  validateGstinChecksum,
} from "./components/entry-flow/indian-states";
import {
  DEFAULT_INVOICE_STYLE,
  FALLBACK_COMPANY_PROFILE,
  type AiAnomalyItem,
  type AiGhostSuggestion,
  type CompanyInvoiceProfile,
  type InvoiceStyleConfig,
  type LateFeeConfig,
  type OnlinePaymentConfig,
  type RecurringEntryConfig,
  type ReminderScheduleState,
  type SaveStatus,
  type SupplyCategory,
  type VoucherAttachmentItem,
  type VoucherSectionId,
} from "./components/entry-flow/types";

/** Reserved keys of the groups a cash or bank ledger can live in. */
const CASH_GROUP_KEYS = ["cash_in_hand", "bank_accounts"];

type SettleMode = "invoices" | "on_account" | "advance";

export interface TaxRateOption {
  id: string;
  label: string;
  rate: string;
  cess: string;
  verified: boolean;
  devPlaceholder: boolean;
}

export interface EntryFlowFormProps {
  flow: EntryFlow;
  accounts: FlowAccount[];
  stockItems: InventoryMasters["stockItems"];
  taxRates: TaxRateOption[];
  companyProfile?: CompanyInvoiceProfile;
}

const DEFAULT_SECTIONS_BY_FLOW: Record<EntryFlow["id"], VoucherSectionId[]> = {
  sale: ["header", "party", "items", "tax-totals", "payment", "notes"],
  purchase: ["header", "party", "items", "tax-totals", "payment", "notes"],
  "sale-return": ["header", "party", "items", "tax-totals", "notes"],
  "purchase-return": ["header", "party", "items", "tax-totals", "notes"],
  "money-in": ["header", "party", "payment", "notes"],
  "money-out": ["header", "party", "payment", "notes"],
  transfer: ["header", "payment", "notes"],
  adjustment: ["header", "items", "notes", "accounting"],
};

export function EntryFlowForm({
  flow,
  accounts,
  stockItems,
  taxRates,
  companyProfile: initialCompanyProfile,
}: EntryFlowFormProps) {
  const router = useRouter();

  const parties = useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.isParty &&
          a.partyType === (flow.party === "supplier" ? "creditor" : "debtor"),
      ),
    [accounts, flow.party],
  );
  const cashAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.reservedKey !== null && CASH_GROUP_KEYS.includes(a.reservedKey),
      ),
    [accounts],
  );
  /** Where the net value of a line lands: income for sales, expense for purchases. */
  const valueLedgers = useMemo(() => {
    const wantIncome = flow.party === "customer";
    return accounts.filter(
      (a) =>
        !a.isParty &&
        (wantIncome ? a.nature === "income" : a.nature === "expense"),
    );
  }, [accounts, flow.party]);

  const defaultLedger = valueLedgers[0]?.id ?? "";

  const [partyAccountId, setPartyAccountId] = useState("");
  const [cashAccountId, setCashAccountId] = useState(cashAccounts[0]?.id ?? "");
  const [toAccountId, setToAccountId] = useState(cashAccounts[1]?.id ?? "");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState("");
  const [narration, setNarration] = useState("");
  const [amount, setAmount] = useState("0.00");
  const [taxInclusive, setTaxInclusive] = useState(false);
  const [items, setItems] = useState<FlowLine[]>(() =>
    flow.hasItems ? [emptyLine(defaultLedger, "line-1")] : [],
  );
  const [lineMeta, setLineMeta] = useState<Record<string, LineExtraMeta>>({});
  const [createdStockItems, setCreatedStockItems] = useState<
    InventoryMasters["stockItems"]
  >([]);
  const [journal, setJournal] = useState<
    Array<{ accountId: string; debit: string; credit: string }>
  >(() =>
    flow.id === "adjustment"
      ? [
          { accountId: accounts[0]?.id ?? "", debit: "0.00", credit: "0.00" },
          { accountId: accounts[1]?.id ?? "", debit: "0.00", credit: "0.00" },
        ]
      : [],
  );
  const [settleMode, setSettleMode] = useState<SettleMode>("invoices");
  const [openBills, setOpenBills] = useState<OpenBill[]>([]);
  const [allocated, setAllocated] = useState<Record<string, string>>({});
  const [paidNowEnabled, setPaidNowEnabled] = useState(false);
  const [amountPaidNow, setAmountPaidNow] = useState("0.00");
  const [paymentModeLabel, setPaymentModeLabel] = useState("UPI");
  const [attachments, setAttachments] = useState<VoucherAttachmentItem[]>([]);
  /** The party these rows were fetched for; anything else is stale. */
  const [billsFor, setBillsFor] = useState("");
  const [preview, setPreview] = useState<FlowPreview | null>(null);
  const [evaluatedPreviewKey, setEvaluatedPreviewKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [savedVoucherId, setSavedVoucherId] = useState<string | undefined>(
    undefined,
  );
  const [newPartyOpen, setNewPartyOpen] = useState(false);
  const [newPartyInitialName, setNewPartyInitialName] = useState("");
  /** A party created from this form is not in the list the server sent. */
  const [createdParties, setCreatedParties] = useState<FlowAccount[]>([]);

  // Extended document-first studio state
  const [companyProfile, setCompanyProfile] = useState<CompanyInvoiceProfile>(
    initialCompanyProfile ?? FALLBACK_COMPANY_PROFILE,
  );
  const [documentTitle, setDocumentTitle] = useState(() => {
    if (flow.id === "sale") return "TAX INVOICE";
    if (flow.id === "purchase") return "PURCHASE BILL";
    if (flow.id === "sale-return") return "CREDIT NOTE";
    if (flow.id === "purchase-return") return "DEBIT NOTE";
    if (flow.id === "money-in") return "PAYMENT RECEIPT";
    if (flow.id === "money-out") return "PAYMENT VOUCHER";
    if (flow.id === "transfer") return "CONTRA TRANSFER";
    return "JOURNAL VOUCHER";
  });
  const [voucherNumber, setVoucherNumber] = useState("");
  const [voucherNumberUnique, setVoucherNumberUnique] = useState(true);
  const [dueDateOverride, setDueDateOverride] = useState<string | null>(null);
  const [poNumber, setPoNumber] = useState("");
  const [supplyCategory, setSupplyCategory] = useState<SupplyCategory>("B2B");
  const [placeOfSupplyStateCode, setPlaceOfSupplyStateCode] = useState(
    initialCompanyProfile?.stateCode ?? "27",
  );
  const [billingAddress, setBillingAddress] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [sameAsBilling, setSameAsBilling] = useState(true);
  const [terms, setTerms] = useState(
    initialCompanyProfile?.defaultTerms ??
      "Payment is due within the agreed credit period.",
  );
  const [styleConfig, setStyleConfig] = useState<InvoiceStyleConfig>(
    DEFAULT_INVOICE_STYLE,
  );
  const [onlinePayment, setOnlinePayment] = useState<OnlinePaymentConfig>({
    enabled: false,
    allowUpi: true,
    allowCards: true,
    allowNetbanking: true,
    cashfreeConfigured: false,
    paymentLinkUrl: null,
    paymentLinkId: null,
    paymentStatus: "none",
  });
  const [recurring, setRecurring] = useState<RecurringEntryConfig>({
    enabled: false,
    frequency: "monthly",
    nextRunDate: dueDateFrom(date, 30) ?? date,
    mode: "draft",
    jobId: null,
  });
  const [reminders, setReminders] = useState<ReminderScheduleState>({
    enabled: false,
    autoEmailPdfOnPost: false,
    repeatEveryDays: null,
    rules: [
      {
        id: "rem-before-3",
        label: "3 days before due date",
        offsetDays: -3,
        enabled: true,
        channel: "email",
        subject: "Upcoming invoice {{invoice}} due soon",
        body: "Dear {{party}}, invoice {{invoice}} for {{amount}} is due in 3 days.",
      },
      {
        id: "rem-on-due",
        label: "On due date",
        offsetDays: 0,
        enabled: true,
        channel: "email",
        subject: "Invoice {{invoice}} is due today",
        body: "Dear {{party}}, a gentle reminder that {{invoice}} ({{amount}}) is due today.",
      },
      {
        id: "rem-after-7",
        label: "7 days after due date",
        offsetDays: 7,
        enabled: true,
        channel: "email",
        subject: "Overdue reminder: Invoice {{invoice}}",
        body: "Dear {{party}}, invoice {{invoice}} for {{amount}} is 7 days overdue.",
      },
    ],
  });
  const [lateFee, setLateFee] = useState<LateFeeConfig>({
    enabled: false,
    feeType: "percentage",
    value: "2.00",
    graceDays: 7,
  });
  const [attachPdfToEmails, setAttachPdfToEmails] = useState(true);
  const [openSections, setOpenSections] = useState<VoucherSectionId[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = window.localStorage.getItem(
          `voucher-entry:open-sections:${flow.id}`,
        );
        if (stored) {
          const parsed = JSON.parse(stored) as VoucherSectionId[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        }
      } catch {
        // ignore storage errors
      }
    }
    return DEFAULT_SECTIONS_BY_FLOW[flow.id];
  });
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [aiDescribeOpen, setAiDescribeOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [sendDialogOpen, setSendDialogOpen] = useState(false);
  const [ghostSuggestion, setGhostSuggestion] =
    useState<AiGhostSuggestion | null>(null);
  const [anomalies, setAnomalies] = useState<AiAnomalyItem[]>([]);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("clean");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [isSavingDraft, startSaveDraft] = useTransition();
  const [isPosting, startPost] = useTransition();

  const allParties = useMemo(
    () => [...parties, ...createdParties],
    [createdParties, parties],
  );
  const allStockItems = useMemo(
    () => [...stockItems, ...createdStockItems],
    [createdStockItems, stockItems],
  );
  const party = allParties.find((a) => a.id === partyAccountId) ?? null;
  const computedDueDate =
    dueDateOverride ?? dueDateFrom(date, party?.creditPeriodDays ?? 30) ?? date;

  const handleOpenSectionsChange = (next: VoucherSectionId[]) => {
    setOpenSections(next);
    try {
      window.localStorage.setItem(
        `voucher-entry:open-sections:${flow.id}`,
        JSON.stringify(next),
      );
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    if (!flow.settlesBills || !partyAccountId) return;
    let cancelled = false;
    getOpenBillsAction(partyAccountId).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setOpenBills(res.data);
        setAllocated(
          Object.fromEntries(res.data.map((b) => [b.billName, b.outstanding])),
        );
        setBillsFor(partyAccountId);
      } else {
        setError(res.error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [flow.settlesBills, partyAccountId]);

  const showSettlement = flow.settlesBills && billsFor === partyAccountId;

  const allocationRows = useMemo(() => {
    if (!showSettlement || settleMode !== "invoices") return [];
    return Object.entries(allocated)
      .filter(([, value]) => !new Decimal(value || "0").isZero())
      .map(([billName, value]) => ({
        billType: "against_ref" as const,
        billName,
        amount: new Decimal(value || "0").toFixed(2),
      }));
  }, [allocated, settleMode, showSettlement]);

  const submission = useMemo((): FlowSubmission => {
    const direction: "in" | "out" =
      flow.id === "purchase" || flow.id === "sale-return" ? "in" : "out";
    const stock = items
      .filter((line) => line.stockItemId !== null)
      .map((line) => {
        const item = allStockItems.find((s) => s.id === line.stockItemId);
        return {
          stockItemId: line.stockItemId as string,
          stockItemName: item?.name ?? line.description,
          godownId: null,
          godownName: null,
          quantity: new Decimal(line.quantity || "0").toFixed(4),
          unitSymbol: item?.baseUnit ?? null,
          rate: new Decimal(line.rate || "0").toFixed(2),
          amount: lineAmount(line).toFixed(2),
          direction,
        };
      });
    return {
      flow,
      partyAccountId,
      cashAccountId,
      toAccountId,
      date,
      narration: narration || null,
      reference: reference || voucherNumber,
      dueDate: computedDueDate,
      creditPeriodDays: party?.creditPeriodDays ?? null,
      taxInclusive,
      items,
      journal,
      amount: new Decimal(amount || "0").toFixed(2),
      allocations:
        settleMode === "invoices"
          ? allocationRows
          : [
              {
                billType: settleMode === "advance" ? "advance" : "on_account",
                billName:
                  reference ||
                  voucherNumber ||
                  (settleMode === "advance" ? "ADVANCE" : "ON ACCOUNT"),
                amount: new Decimal(amount || "0").toFixed(2),
              },
            ],
      stock,
    };
  }, [
    allocationRows,
    amount,
    cashAccountId,
    computedDueDate,
    date,
    flow,
    items,
    journal,
    narration,
    party,
    partyAccountId,
    reference,
    settleMode,
    allStockItems,
    taxInclusive,
    toAccountId,
    voucherNumber,
  ]);

  const previewKey = JSON.stringify(submission);
  const previewPending = evaluatedPreviewKey !== previewKey;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewReqIdRef = useRef(0);

  /**
   * Debounced live effect with monotonic request ID so out-of-order responses
   * never overwrite newer state.
   */
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const reqId = ++previewReqIdRef.current;

    timer.current = setTimeout(() => {
      previewFlowAction(flow.id, submission).then((res) => {
        if (reqId !== previewReqIdRef.current) return;
        setEvaluatedPreviewKey(previewKey);
        if (res.ok) {
          setPreview(res.data);
          checkVoucherAnomaliesAction({
            flowId: flow.id,
            supplyCategory,
            partyGstin: party?.gstin ?? null,
            grandTotal: res.data.total,
            hasUnverifiedRates: res.data.tax.hasUnverifiedRates,
            lines: items.map((l) => ({
              description: l.description,
              quantity: l.quantity,
              rate: l.rate,
              discount: l.discount,
              hsnSac: lineMeta[l.key]?.hsnSac ?? "",
            })),
          }).then((anomRes) => {
            if (reqId !== previewReqIdRef.current) return;
            if (anomRes.ok) {
              setAnomalies(anomRes.data);
            }
          });
        }
      });
    }, 300);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, flow.id]);

  function onPartyCreated(created: {
    id: string;
    name: string;
    gstin: string | null;
    stateCode: string | null;
    creditPeriodDays: number | null;
  }) {
    setCreatedParties((current) => [
      ...current,
      {
        id: created.id,
        name: created.name,
        isParty: true,
        partyType: flow.party === "supplier" ? "creditor" : "debtor",
        reservedKey: null,
        nature: flow.party === "supplier" ? "expense" : "income",
        balance: "0.00",
        balanceType: flow.party === "supplier" ? "Cr" : "Dr",
        creditPeriodDays: created.creditPeriodDays,
        stateCode: created.stateCode,
        gstin: created.gstin,
      },
    ]);
    setPartyAccountId(created.id);
    if (created.stateCode) {
      setPlaceOfSupplyStateCode(created.stateCode);
    }
    setSupplyCategory(created.gstin ? "B2B" : "B2CS");
    setNewPartyOpen(false);
    setSaveStatus("dirty");
  }

  const postInFlightRef = useRef(false);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSaveDraft = () => {
    setError(null);
    setSaveStatus("saving");
    startSaveDraft(async () => {
      const res = await saveFlowDraftAction(
        flow.id,
        submission,
        savedVoucherId,
      );
      if (!res.ok) {
        setError(res.error);
        setSaveStatus("error");
        return;
      }
      setSavedVoucherId(res.data.voucherId);
      setSaveStatus("saved");
      setLastSavedAt(
        new Date().toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      );
    });
  };

  const handlePost = (
    mode: "default" | "send" | "print" | "new" = "default",
  ) => {
    if (postInFlightRef.current || isPosting) return;
    postInFlightRef.current = true;
    setError(null);
    startPost(async () => {
      try {
        const res = await postFlowAction(flow.id, submission);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        if (mode === "send") {
          setSavedVoucherId(res.data.voucherId);
          setSendDialogOpen(true);
        } else if (mode === "print") {
          window.open(`/vouchers/${res.data.voucherId}/print`, "_blank");
          router.push(`/vouchers/${res.data.voucherId}`);
        } else if (mode === "new") {
          router.push(`/vouchers/new?type=${flow.id}`);
          router.refresh();
        } else {
          router.push(`/vouchers/${res.data.voucherId}`);
        }
      } finally {
        postInFlightRef.current = false;
      }
    });
  };

  const hasPartyOrNotRequired =
    flow.party === "none" || Boolean(partyAccountId);
  const hasValidLines = useMemo(() => {
    if (flow.hasItems) {
      return items.some(
        (l) =>
          l.description.trim().length > 0 &&
          new Decimal(l.quantity || "0").greaterThan(0),
      );
    }
    if (flow.id === "adjustment") {
      return journal.length >= 2;
    }
    return new Decimal(amount || "0").greaterThan(0);
  }, [amount, flow.hasItems, flow.id, items, journal.length]);

  /**
   * 20-second dirty autosave draft timer. Only fires when the user has entered
   * valid lines + party and has paused editing for 20 seconds.
   */
  useEffect(() => {
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    if (
      saveStatus !== "dirty" ||
      !hasPartyOrNotRequired ||
      !hasValidLines ||
      !voucherNumberUnique ||
      isSavingDraft ||
      isPosting
    ) {
      return;
    }
    autosaveTimerRef.current = setTimeout(() => {
      setSaveStatus("saving");
      saveFlowDraftAction(flow.id, submission, savedVoucherId).then((res) => {
        if (!res.ok) {
          setSaveStatus("error");
          return;
        }
        setSavedVoucherId(res.data.voucherId);
        setSaveStatus("saved");
        setLastSavedAt(
          new Date().toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        );
      });
    }, 20000);

    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, [
    flow.id,
    hasPartyOrNotRequired,
    hasValidLines,
    isPosting,
    isSavingDraft,
    saveStatus,
    savedVoucherId,
    submission,
    voucherNumberUnique,
  ]);

  const postBlockReason = useMemo(() => {
    if (!voucherNumberUnique) {
      return "Duplicate voucher number.";
    }
    if (!hasPartyOrNotRequired) {
      return `Select a ${flow.party} before posting.`;
    }
    if (!hasValidLines) {
      return flow.hasItems
        ? "Add at least one line item with quantity > 0."
        : "Enter a valid amount > 0.";
    }
    return null;
  }, [
    flow.hasItems,
    flow.party,
    hasPartyOrNotRequired,
    hasValidLines,
    voucherNumberUnique,
  ]);

  const effectiveAmountPaidNow = paidNowEnabled ? amountPaidNow : "0.00";

  const sections = useMemo((): VoucherAccordionSectionDescriptor[] => {
    const list: VoucherAccordionSectionDescriptor[] = [
      {
        id: "header",
        stepNumber: 1,
        title: "Header & Business",
        summary: `${companyProfile.legalName || "Your Business"} · ${voucherNumber || "Auto #"}`,
        errorCount: voucherNumberUnique ? 0 : 1,
        children: (
          <HeaderSection
            flow={flow}
            companyProfile={companyProfile}
            onCompanyProfileUpdated={setCompanyProfile}
            styleConfig={styleConfig}
            documentTitle={documentTitle}
            onDocumentTitleChange={setDocumentTitle}
            voucherNumber={voucherNumber}
            onVoucherNumberChange={(v) => {
              setVoucherNumber(v);
              setSaveStatus("dirty");
            }}
            savedVoucherId={savedVoucherId ?? null}
            onVoucherNumberStatusChange={(unique) =>
              setVoucherNumberUnique(unique)
            }
          />
        ),
      },
    ];

    if (flow.id !== "transfer") {
      list.push({
        id: "party",
        stepNumber: 2,
        title: flow.party === "none" ? "Entry Dates & Reference" : "Party & Details",
        summary: party
          ? `${party.name} · ${formatIsoToDdMmYyyy(date)} · Due ${formatInr(preview?.total ?? "0.00")}`
          : `${formatIsoToDdMmYyyy(date)} · Select ${flow.party === "supplier" ? "supplier" : "customer"}`,
        errorCount: hasPartyOrNotRequired ? 0 : 1,
        children: (
          <PartySection
            flow={flow}
            parties={allParties}
            partyAccountId={partyAccountId}
            onSelectParty={(accountId) => {
              setPartyAccountId(accountId);
              const chosen = allParties.find((p) => p.id === accountId) ?? null;
              if (chosen) {
                if (chosen.stateCode) {
                  setPlaceOfSupplyStateCode(chosen.stateCode);
                }
                setSupplyCategory(chosen.gstin ? "B2B" : "B2CS");
                setDueDateOverride(null);
              }
              setSaveStatus("dirty");
              if (flow.hasItems && accountId) {
                suggestNextLineGhostAction({
                  partyAccountId: accountId,
                  existingDescriptions: items.map((l) => l.description),
                  stockItems: allStockItems,
                  taxRates: taxRates.map((t) => ({ id: t.id, rate: t.rate })),
                }).then((res) => {
                  if (res.ok) {
                    setGhostSuggestion(res.data);
                  }
                });
              }
            }}
            onOpenCreateParty={(initialName) => {
              setNewPartyInitialName(initialName ?? "");
              setNewPartyOpen(true);
            }}
            companyStateCode={companyProfile.stateCode}
            placeOfSupplyStateCode={placeOfSupplyStateCode}
            onPlaceOfSupplyChange={setPlaceOfSupplyStateCode}
            billingAddress={billingAddress}
            onBillingAddressChange={setBillingAddress}
            shippingAddress={shippingAddress}
            onShippingAddressChange={setShippingAddress}
            sameAsBilling={sameAsBilling}
            onSameAsBillingChange={setSameAsBilling}
            date={date}
            onDateChange={(d) => {
              setDate(d);
              setSaveStatus("dirty");
            }}
            dueDate={computedDueDate}
            onDueDateChange={(d) => {
              setDueDateOverride(d);
              setSaveStatus("dirty");
            }}
            reference={reference}
            onReferenceChange={(r) => {
              setReference(r);
              setSaveStatus("dirty");
            }}
            poNumber={poNumber}
            onPoNumberChange={setPoNumber}
            supplyCategory={supplyCategory}
            onSupplyCategoryChange={setSupplyCategory}
            taxInclusive={taxInclusive}
            onTaxInclusiveChange={(inc: boolean) => {
              setTaxInclusive(inc);
              setSaveStatus("dirty");
            }}
            preview={preview}
            previewPending={previewPending}
            amountPaidNow={effectiveAmountPaidNow}
          />
        ),
      });
    }

    if (flow.hasItems || flow.id === "adjustment") {
      list.push({
        id: "items",
        stepNumber: list.length + 1,
        title:
          flow.id === "adjustment"
            ? "Journal Lines (Debit / Credit)"
            : "Line Items",
        summary:
          flow.id === "adjustment"
            ? `${journal.length} lines`
            : `${items.length} ${items.length === 1 ? "line" : "lines"} · ${formatInr(preview?.tax.taxableValue ?? "0.00")}`,
        errorCount: hasValidLines ? 0 : 1,
        children: (
          <ItemsSection
            flow={flow}
            items={items}
            onItemsChange={(next) => {
              setItems(next);
              setSaveStatus("dirty");
            }}
            lineMeta={lineMeta}
            onLineMetaChange={setLineMeta}
            journal={journal}
            onJournalChange={(next) => {
              setJournal(next);
              setSaveStatus("dirty");
            }}
            accounts={accounts}
            valueLedgers={valueLedgers}
            defaultLedger={defaultLedger}
            stockItems={allStockItems}
            onStockItemCreated={(created: typeof allStockItems[number]) =>
              setCreatedStockItems((prev) => [...prev, created])
            }
            taxRates={taxRates}
            preview={preview}
            styleConfig={styleConfig}
            onStyleConfigChange={setStyleConfig}
            ghostSuggestion={ghostSuggestion}
            onAcceptGhostSuggestion={() => {
              if (!ghostSuggestion) return;
              const newKey = `ghost-${Date.now()}`;
              const newLine: FlowLine = {
                key: newKey,
                accountId: defaultLedger,
                description: ghostSuggestion.description,
                quantity: ghostSuggestion.quantity,
                rate: ghostSuggestion.rate,
                discount: "0.00",
                stockItemId: ghostSuggestion.stockItemId ?? null,
                taxRateId: ghostSuggestion.taxRate || null,
              };
              const nonBlank = items.filter(
                (l) => l.description.trim().length > 0 || Number(l.rate) > 0,
              );
              setItems([...nonBlank, newLine]);
              setLineMeta((prev) => ({
                ...prev,
                [newKey]: {
                  hsnSac: ghostSuggestion.hsnSac,
                  unit: ghostSuggestion.unit,
                  discountMode: "amount",
                  discountPercent: "0",
                },
              }));
              setGhostSuggestion(null);
              setSaveStatus("dirty");
              recordAiSuggestionFeedbackAction({
                flowId: flow.id,
                suggestionKind: "ghost_line",
                sentiment: "up",
                context: { description: ghostSuggestion.description },
              });
            }}
            onDismissGhostSuggestion={() => {
              if (ghostSuggestion) {
                recordAiSuggestionFeedbackAction({
                  flowId: flow.id,
                  suggestionKind: "ghost_line",
                  sentiment: "down",
                  context: { description: ghostSuggestion.description },
                });
              }
              setGhostSuggestion(null);
            }}
            onOpenAiDescribeModal={() => setAiDescribeOpen(true)}
          />
        ),
      });
    }

    if (flow.hasItems) {
      list.push({
        id: "tax-totals",
        stepNumber: list.length + 1,
        title: "Tax & Totals",
        summary: `Taxable ${formatInr(preview?.tax.taxableValue ?? "0.00")} · Total ${formatInr(preview?.total ?? "0.00")}`,
        children: (
          <TaxTotalsSection
            flow={flow}
            items={items}
            lineMeta={lineMeta}
            taxRates={taxRates}
            preview={preview}
            previewPending={previewPending}
            companyProfile={companyProfile}
            companyStateCode={companyProfile.stateCode}
            placeOfSupplyStateCode={placeOfSupplyStateCode}
            onFixMissingState={() => {
              handleOpenSectionsChange(
                openSections.includes("party")
                  ? openSections
                  : [...openSections, "party"],
              );
            }}
            notes={narration}
            onNotesChange={(v) => {
              setNarration(v);
              setSaveStatus("dirty");
            }}
            terms={terms}
            onTermsChange={(v) => {
              setTerms(v);
              setSaveStatus("dirty");
            }}
            amountPaidNow={effectiveAmountPaidNow}
            onAmountPaidNowChange={(amt) => {
              setAmountPaidNow(amt);
              setPaidNowEnabled(new Decimal(amt || "0").gt(0));
              setSaveStatus("dirty");
            }}
            cashAccountId={cashAccountId}
            onCashAccountIdChange={(id) => {
              setCashAccountId(id);
              setSaveStatus("dirty");
            }}
            cashAccounts={cashAccounts}
            styleConfig={styleConfig}
          />
        ),
      });
    }

    if (
      flow.settlesBills ||
      flow.cash !== "none" ||
      flow.id === "sale" ||
      flow.id === "purchase"
    ) {
      list.push({
        id: "payment",
        stepNumber: list.length + 1,
        title: "Payment & Settlement",
        summary:
          flow.settlesBills || flow.cash !== "none"
            ? `${formatInr(amount)} (${settleMode})`
            : paidNowEnabled
              ? `Paid ₹${formatInr(amountPaidNow)} (${paymentModeLabel})`
              : "Unpaid / Credit invoice",
        children: (
          <PaymentSection
            flow={flow}
            cashAccounts={cashAccounts}
            cashAccountId={cashAccountId}
            onCashAccountChange={(id) => {
              setCashAccountId(id);
              setSaveStatus("dirty");
            }}
            toAccountId={toAccountId}
            onToAccountChange={(id) => {
              setToAccountId(id);
              setSaveStatus("dirty");
            }}
            amount={amount}
            onAmountChange={(amt) => {
              setAmount(amt);
              setSaveStatus("dirty");
            }}
            settleMode={settleMode}
            onSettleModeChange={(mode) => {
              setSettleMode(mode);
              setSaveStatus("dirty");
            }}
            openBills={openBills}
            allocated={allocated}
            onAllocatedChange={(next) => {
              setAllocated(next);
              setSaveStatus("dirty");
            }}
            invoiceTotal={preview?.total ?? "0.00"}
            paidNowEnabled={paidNowEnabled}
            onPaidNowEnabledChange={(enabled) => {
              setPaidNowEnabled(enabled);
              if (enabled && new Decimal(amountPaidNow || "0").isZero()) {
                setAmountPaidNow(preview?.total ?? "0.00");
              }
              setSaveStatus("dirty");
            }}
            amountPaidNow={amountPaidNow}
            onAmountPaidNowChange={(amt) => {
              setAmountPaidNow(amt);
              setSaveStatus("dirty");
            }}
            paymentModeLabel={paymentModeLabel}
            onPaymentModeLabelChange={setPaymentModeLabel}
            companyProfile={companyProfile}
            styleConfig={styleConfig}
            voucherNumber={voucherNumber || reference}
          />
        ),
      });
    }

    list.push({
      id: "notes",
      stepNumber: list.length + 1,
      title: "Notes, Terms & Attachments",
      summary:
        attachments.length > 0
          ? `${attachments.length} attachment(s) · ${narration ? narration.slice(0, 35) : "Default terms"}`
          : narration
            ? narration.slice(0, 50)
            : "Default terms attached",
      children: (
        <NotesAttachmentsSection
          narration={narration}
          onNarrationChange={(val) => {
            setNarration(val);
            setSaveStatus("dirty");
          }}
          terms={terms}
          onTermsChange={setTerms}
          attachments={attachments}
          onAttachmentsChange={(next) => {
            setAttachments(next);
            setSaveStatus("dirty");
          }}
          companyProfile={companyProfile}
          styleConfig={styleConfig}
        />
      ),
    });

    if (flow.id === "sale" || flow.id === "purchase") {
      list.push({
        id: "reminders",
        stepNumber: list.length + 1,
        title: "Reminders & Automation",
        summary: reminders.enabled
          ? `${reminders.rules.filter((r) => r.enabled).length} rules enabled`
          : "Automated reminders off",
        children: (
          <RemindersSection
            reminders={reminders}
            onRemindersChange={(next) => {
              setReminders(next);
              setSaveStatus("dirty");
            }}
            onlinePayment={onlinePayment}
            onOnlinePaymentChange={(next) => {
              setOnlinePayment(next);
              setSaveStatus("dirty");
            }}
            voucherId={savedVoucherId ?? null}
            voucherNumber={voucherNumber || reference}
            partyAccountId={partyAccountId}
            partyName={party?.name ?? null}
            grandTotal={preview?.total ?? "0.00"}
          />
        ),
      });
    }

    list.push({
      id: "accounting",
      stepNumber: list.length + 1,
      title: "Accounting Impact (Journal Preview)",
      summary:
        preview && preview.lines.length > 0
          ? `${preview.lines.length} ledger postings · Dr = Cr ✓`
          : "Double-entry ledger preview",
      badgeText:
        preview && preview.lines.length >= 2 ? "Dr = Cr ✓" : undefined,
      badgeVariant: "success-light",
      children: (
        <AccountingImpactSection
          preview={preview}
          previewPending={previewPending}
          accounts={accounts}
        />
      ),
    });

    list.push({
      id: "timeline",
      stepNumber: list.length + 1,
      title: "Document Activity & Audit Trail",
      summary: savedVoucherId
        ? `Document #${savedVoucherId.slice(0, 8)} · Audit tracked`
        : "Unsaved draft · Auto-save active",
      children: (
        <ActivityTimelineSection
          voucherId={savedVoucherId ?? null}
          lastSavedAt={lastSavedAt}
        />
      ),
    });

    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    accounts,
    allParties,
    allStockItems,
    allocated,
    amount,
    amountPaidNow,
    attachments,
    billingAddress,
    cashAccountId,
    cashAccounts,
    companyProfile,
    computedDueDate,
    date,
    defaultLedger,
    documentTitle,
    effectiveAmountPaidNow,
    flow,
    hasPartyOrNotRequired,
    hasValidLines,
    items,
    journal,
    lineMeta,
    narration,
    openBills,
    openSections,
    onlinePayment,
    paidNowEnabled,
    party,
    partyAccountId,
    paymentModeLabel,
    placeOfSupplyStateCode,
    poNumber,
    preview,
    previewPending,
    reference,
    reminders,
    sameAsBilling,
    savedVoucherId,
    settleMode,
    shippingAddress,
    styleConfig,
    supplyCategory,
    taxInclusive,
    taxRates,
    terms,
    toAccountId,
    valueLedgers,
    voucherNumber,
    voucherNumberUnique,
  ]);

  const allSectionIds = useMemo(
    () => sections.map((s) => s.id),
    [sections],
  );
  const allExpanded = openSections.length >= allSectionIds.length;

  const handleToggleExpandAll = () => {
    if (allExpanded) {
      handleOpenSectionsChange(["header"]);
    } else {
      handleOpenSectionsChange(allSectionIds);
    }
  };

  const handleJumpToSection = (sectionId: VoucherSectionId) => {
    if (!openSections.includes(sectionId)) {
      handleOpenSectionsChange([...openSections, sectionId]);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if (!isInput && e.key === "?") {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSaveDraft();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        if (!postBlockReason) {
          handlePost();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "t") {
        e.preventDefault();
        setTemplatePickerOpen(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "e") {
        e.preventDefault();
        handleToggleExpandAll();
        return;
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allExpanded, handlePost, handleSaveDraft, postBlockReason]);

  return (
    <div className="flex min-h-screen flex-col bg-muted/30">
      <EntryTopbar
        flow={flow}
        isDirty={saveStatus === "dirty"}
        saveStatus={saveStatus}
        lastSavedAt={lastSavedAt}
        savedVoucherId={savedVoucherId ?? null}
        reviewIssues={
          postBlockReason
            ? [{ id: "post-block", label: postBlockReason }]
            : []
        }
        allExpanded={allExpanded}
        onToggleExpandAll={handleToggleExpandAll}
        onOpenTemplatePicker={() => setTemplatePickerOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenMobileSettings={() => setMobileSettingsOpen(true)}
        onCancel={() => router.push("/vouchers")}
        onSaveDraft={handleSaveDraft}
        onPost={handlePost}
        onSendChannel={(ch: "email" | "whatsapp" | "payment_link" | "pdf" | "print") => {
          if (ch === "print") {
            window.print();
          } else {
            setSendDialogOpen(true);
          }
        }}
        isPosting={isPosting}
        isSavingDraft={isSavingDraft}
        postDisabled={Boolean(postBlockReason)}
        postBlockReason={postBlockReason}
      />

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-6 px-3 py-6 sm:px-6 xl:flex-row xl:items-start">
        <div className="min-w-0 flex-1 flex flex-col gap-4">
          {error && (
            <div
              role="alert"
              className="voucher-no-print rounded-sm border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs text-destructive flex items-center justify-between gap-3"
            >
              <span>{error}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setError(null)}
              >
                Dismiss
              </Button>
            </div>
          )}

          {anomalies.length > 0 && (
            <div
              role="region"
              aria-label="Accounting and GST anomaly checks"
              className="voucher-no-print flex flex-col gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">
                  Pre-Post GST &amp; Accounting Checks ({anomalies.length})
                </span>
                <Badge variant="warning-light">Advisory</Badge>
              </div>
              <ul className="list-disc pl-4 text-muted-foreground space-y-0.5">
                {anomalies.map((a) => (
                  <li key={a.id}>{a.message}</li>
                ))}
              </ul>
            </div>
          )}

          <EntrySheet styleConfig={styleConfig}>
            <SectionAccordion
              openSections={openSections}
              onOpenSectionsChange={handleOpenSectionsChange}
              sections={sections}
            />
          </EntrySheet>
        </div>

        <SettingsRail
          flow={flow}
          selectedPartyName={party?.name ?? null}
          styleConfig={styleConfig}
          onStyleConfigChange={setStyleConfig}
          onlinePayment={onlinePayment}
          onOnlinePaymentChange={setOnlinePayment}
          recurring={recurring}
          onRecurringChange={setRecurring}
          reminders={reminders}
          onRemindersChange={setReminders}
          lateFee={lateFee}
          onLateFeeChange={setLateFee}
          attachPdfToEmails={attachPdfToEmails}
          onAttachPdfToEmailsChange={setAttachPdfToEmails}
          attachments={attachments}
          onAttachmentsChange={setAttachments}
          attachmentCount={attachments.length}
          onJumpToSection={handleJumpToSection}
          preview={preview}
          previewPending={previewPending}
          accounts={accounts}
          savedVoucherId={savedVoucherId ?? null}
          lastSavedAt={lastSavedAt}
          voucherNumber={voucherNumber || reference}
          partyAccountId={partyAccountId}
          hasPartyOrNotRequired={hasPartyOrNotRequired}
          hasVoucherNumber={Boolean(voucherNumber.trim()) && voucherNumberUnique}
          hasValidLines={hasValidLines}
          mobileOpen={mobileSettingsOpen}
          onMobileOpenChange={setMobileSettingsOpen}
        />
      </main>

      <TemplatePickerDialog
        open={templatePickerOpen}
        onOpenChange={setTemplatePickerOpen}
        flow={flow}
        styleConfig={styleConfig}
        onStyleConfigChange={setStyleConfig}
        currentItems={items}
        currentLineMeta={lineMeta}
        partyAccountId={partyAccountId}
        taxInclusive={taxInclusive}
        narration={narration}
        terms={terms}
        onApplyPreset={(payload, mode) => {
          if (payload.partyAccountId) {
            setPartyAccountId(payload.partyAccountId);
          }
          if (typeof payload.taxInclusive === "boolean") {
            setTaxInclusive(payload.taxInclusive);
          }
          if (payload.narration) {
            setNarration(payload.narration);
          }
          if (payload.terms) {
            setTerms(payload.terms);
          }
          if (payload.lines.length > 0) {
            const mappedMeta: Record<string, LineExtraMeta> = {};
            const mappedLines: FlowLine[] = payload.lines.map((l, idx) => {
              const key = `preset-line-${Date.now()}-${idx}`;
              mappedMeta[key] = {
                hsnSac: l.hsnSac ?? "",
                unit: l.unit ?? "Nos",
                discountMode: "amount",
                discountPercent: "0",
              };
              return {
                key,
                accountId: defaultLedger,
                description: l.description,
                quantity: l.quantity,
                rate: l.rate,
                discount: l.discount,
                stockItemId: l.stockItemId,
                taxRateId: l.taxRateId,
              };
            });
            if (mode === "replace") {
              setItems(mappedLines);
              setLineMeta(mappedMeta);
            } else {
              setItems((prev) => [...prev, ...mappedLines]);
              setLineMeta((prev) => ({ ...prev, ...mappedMeta }));
            }
          }
          setSaveStatus("dirty");
        }}
      />

      <AiDescribeDialog
        open={aiDescribeOpen}
        onOpenChange={setAiDescribeOpen}
        flowId={flow.id}
        stockItems={allStockItems}
        taxRates={taxRates}
        onInsertLines={(parsed) => {
          const newMeta: Record<string, LineExtraMeta> = {};
          const newLines: FlowLine[] = parsed.map((p, idx) => {
            const key = `ai-line-${Date.now()}-${idx}`;
            newMeta[key] = {
              hsnSac: p.hsnSac,
              unit: p.unit,
              discountMode: "amount",
              discountPercent: "0",
            };
            return {
              key,
              accountId: defaultLedger,
              description: p.description,
              quantity: p.quantity,
              rate: p.rate,
              discount: p.discount,
              stockItemId: p.stockItemId,
              taxRateId: p.taxRateId,
            };
          });
          const nonBlank = items.filter(
            (l) => l.description.trim().length > 0 || Number(l.rate) > 0,
          );
          setItems([...nonBlank, ...newLines]);
          setLineMeta((prev) => ({ ...prev, ...newMeta }));
          setSaveStatus("dirty");
        }}
      />

      <ShortcutsDialog
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
      />

      <SendVoucherDialog
        open={sendDialogOpen}
        onOpenChange={setSendDialogOpen}
        voucherNumber={voucherNumber || reference}
        voucherId={savedVoucherId ?? null}
        partyName={party?.name ?? null}
        grandTotal={preview?.total ?? "0.00"}
        companyProfile={companyProfile}
        paymentLinkUrl={onlinePayment.paymentLinkUrl}
      />

      <CreatePartyDialog
        key={newPartyOpen ? `open-${newPartyInitialName}` : "closed"}
        open={newPartyOpen}
        onOpenChange={setNewPartyOpen}
        initialName={newPartyInitialName}
        partyType={flow.party === "supplier" ? "creditor" : "debtor"}
        onCreated={onPartyCreated}
      />
    </div>
  );
}

function CreatePartyDialog({
  open,
  onOpenChange,
  initialName = "",
  partyType,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialName?: string;
  partyType: "debtor" | "creditor";
  onCreated: (party: {
    id: string;
    name: string;
    gstin: string | null;
    stateCode: string | null;
    creditPeriodDays: number | null;
  }) => void;
}) {
  const [name, setName] = useState(initialName);
  const [gstin, setGstin] = useState("");
  const [stateCode, setStateCode] = useState("27");
  const [creditPeriodDays, setCreditPeriodDays] = useState("30");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const gstCheck = validateGstinChecksum(gstin);

  const handleGstinInput = (raw: string) => {
    const upper = raw.toUpperCase();
    setGstin(upper);
    const check = validateGstinChecksum(upper);
    if (check.stateCode) {
      setStateCode(check.stateCode);
    }
  };

  function save() {
    if (!name.trim()) {
      setError("Enter a name for this party.");
      return;
    }
    if (gstin.trim() && !gstCheck.valid) {
      setError(gstCheck.error ?? "Invalid GSTIN checksum.");
      return;
    }
    const cleanGstin = gstin.trim() || null;
    const cleanState = stateCode.trim() || null;
    const days = creditPeriodDays ? Number(creditPeriodDays) : null;

    const party: NewParty = {
      name: name.trim(),
      partyType,
      gstin: cleanGstin,
      stateCode: cleanState,
      phone: phone.trim() || null,
      email: email.trim() || null,
      creditPeriodDays: days,
    };
    setError(null);
    startTransition(async () => {
      const res = await createPartyAction(party);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onCreated({
        id: res.data.id,
        name: res.data.name,
        gstin: cleanGstin,
        stateCode: cleanState,
        creditPeriodDays: days,
      });
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            New {partyType === "debtor" ? "customer" : "supplier"}
          </DialogTitle>
          <DialogDescription>
            Saved into your accounts and selected for this entry.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 p-4">
          <div className="grid gap-1.5">
            <Label htmlFor="new-party-name">Legal / Trade Name *</Label>
            <Input
              id="new-party-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Bharat Precision Tools Pvt Ltd"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between gap-1">
                <Label htmlFor="new-party-gstin">GSTIN (15-char)</Label>
                {gstin.trim() && (
                  <Badge
                    variant={
                      gstCheck.valid ? "success-light" : "destructive-light"
                    }
                  >
                    {gstCheck.valid
                      ? `Valid (${formatStateLabel(gstCheck.stateCode)})`
                      : "Invalid"}
                  </Badge>
                )}
              </div>
              <Input
                id="new-party-gstin"
                value={gstin}
                maxLength={15}
                onChange={(e) => handleGstinInput(e.target.value)}
                placeholder="27AABCU9603R1ZM"
                className="tabular-nums font-mono uppercase text-xs"
              />
              {gstin.trim() && !gstCheck.valid && (
                <span className="text-xs text-destructive">
                  {gstCheck.error}
                </span>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-party-state">State (Place of Supply)</Label>
              <Select
                value={stateCode}
                onValueChange={(val) => {
                  if (val) setStateCode(val);
                }}
              >
                <SelectTrigger id="new-party-state">
                  <SelectValue placeholder="Select state" />
                </SelectTrigger>
                <SelectContent>
                  {INDIAN_STATES.map((st) => (
                    <SelectItem key={st.code} value={st.code}>
                      {st.code} — {st.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="new-party-days">Credit days</Label>
              <Input
                id="new-party-days"
                inputMode="numeric"
                value={creditPeriodDays}
                onChange={(e) => setCreditPeriodDays(e.target.value)}
                placeholder="e.g. 30"
                className="tabular-nums text-xs"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-party-phone">Phone / WhatsApp</Label>
              <Input
                id="new-party-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="text-xs"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-party-email">Email</Label>
              <Input
                id="new-party-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="billing@client.in"
                className="text-xs"
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            The state code decides whether a supply is intra-state (CGST + SGST)
            or inter-state (IGST). Entering a valid GSTIN auto-fills the state.
          </p>
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={save}
            disabled={isPending || name.trim().length === 0}
          >
            {isPending ? "Saving…" : "Create"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
