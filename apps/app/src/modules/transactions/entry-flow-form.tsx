"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
  roundTo,
} from "@coridawn/contracts/money";
import type { IsoDate } from "@coridawn/contracts";
import {
  dueDateFrom,
  emptyLine,
  isBlankFlowLine,
  isImportPurchaseLedger,
  lineAmount,
  resolveDefaultFlowLedger,
  type EntryFlow,
  type FlowLine,
} from "@coridawn/services/transactions/flows";
import { validateGstVoucherNumber } from "@coridawn/kernel/client";
import type {
  FlowAccount,
  FlowPreview,
  FlowSubmission,
  NewParty,
  OpenBill,
} from "@coridawn/services/transactions";
import type { PurchaseBillProcurementLink } from "@coridawn/services/procurement";
import {
  PurchaseBillMatchPanel,
  type ImportedProcurementPayload,
} from "@/modules/procurement/purchase-bill-match-panel";
import {
  SalesInvoiceMatchPanel,
  type ImportedSalesSourcePayload,
} from "@/modules/sales/sales-invoice-match-panel";
import {
  useCpcEntryContext,
  type CpcEntryContext,
  type CpcLineSuggestion,
} from "@/components/patterns/allocation-editor-popover";
import {
  CostCentrePicker,
  ProfitCentrePicker,
} from "@/components/patterns/centre-picker";
import {
  suggestCpcForContext,
  suggestGodownForContext,
  suggestLedgerForLineContext,
} from "@/lib/ai/smart-autofill";
import type { ChargeMasterRow } from "@coridawn/services/charges";
import type {
  CpcMistakeWarning,
  SettlementAnalysisRatios,
} from "@coridawn/services/cpc";
import {
  computeSettlementRatiosAction,
  getCpcTierSettingsAction,
  saveLearnedCpcRuleAction,
  validateClonedCentresAction,
} from "@/app/(shell)/accounting/cpc-actions";
import { getVoucherSectionVisibility } from "@coridawn/contracts";
import { GodownPicker } from "@/components/patterns/godown-picker";
import { TDS_TCS_RULES } from "@coridawn/tax";
import {
  useVoucherCalculations,
  type ChargeItemInput,
} from "./hooks/useVoucherCalculations";
import { listChargesAction } from "@/app/(shell)/charges/actions";
import { getEligibleCounterLedgers } from "@/lib/accounting/ledger-eligibility";
import {
  StudioSidebar,
  type StudioSectionItem,
  type StudioSidebarTab,
} from "./components/entry-flow/v3/inspector/StudioSidebar";
import { CanvasSection } from "./components/entry-flow/v3/paper/CanvasSection";
import { useStudioHistory } from "./components/entry-flow/v3/useStudioHistory";
import type { StudioPaperMode } from "./components/entry-flow/v3/bar/ActionBar";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { useAssistantPageContext } from "@/components/shell/ai-panel-context";
import {
  type InventoryMasters,
  type VoucherDetail,
} from "@/app/(shell)/vouchers/actions";
import {
  amendFlowAction,
  checkVoucherNumberAction,
  createPartyAction,
  getLastVoucherForPartyAction,
  getOpenBillsAction,
  postFlowAction,
  previewFlowAction,
  saveFlowDraftAction,
} from "@/app/(shell)/vouchers/flow-actions";
import {
  hydrateFlowStateFromVoucher,
  rescaleFlowLineAllocations,
} from "./hydrate-initial-flow";
import {
  checkVoucherAnomaliesAction,
  fixWithIndiAction,
  type FixWithIndiResult,
} from "@/app/(shell)/vouchers/ai-actions";
import { validateVoucherCandidate } from "@coridawn/validation";
import { cn } from "@coridawn/ui/lib/utils";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  SlidersIcon,
  SparklesIcon,
  UndoIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { type GstinAutofillPayload } from "@/components/voucher/inline-fields";
import { type ReviewIssue } from "./components/entry-flow/v3/bar/ReviewPopover";
import { VoucherStickyCommitBar } from "./components/entry-flow/v3/bar/VoucherStickyCommitBar";
import {
  mapRawErrorToHuman,
  buildFieldErrors,
  focusErrorTarget,
  type MappedErrorItem,
} from "./components/entry-flow/v3/errors/error-mapper";
import { PostSuccessModal } from "./components/entry-flow/v3/post/PostSuccessModal";
import { StudioTour } from "./components/entry-flow/v3/tour/StudioTour";
import { EntryStudio } from "./components/entry-flow/v3/EntryStudio";
import { Paper } from "./components/entry-flow/v3/paper/Paper";
import {
  getBlueprint,
  type PrintCopyLabel,
} from "./components/entry-flow/v3/blueprints";
import { PageHeader } from "./components/entry-flow/v3/paper/PageHeader";
import { PartyBlock } from "./components/entry-flow/v3/paper/PartyBlock";
import { BusinessProfileDialog } from "./components/entry-flow/v3/dialogs/BusinessProfileDialog";
import { DigitalSignatureDialog } from "./components/entry-flow/v3/dialogs/DigitalSignatureDialog";
import { QuickCreateItemDialog } from "./components/entry-flow/v3/dialogs/QuickCreateItemDialog";
import type { StockItemOption } from "@/app/(shell)/vouchers/actions";
import { useCaptureConsumer } from "@/modules/capture/capture-provider";
import {
  QuickCreateItemSheet,
  type CaptureQuickCreatePrefill,
} from "@/modules/capture/quick-create-item-sheet";
import { TemplateGalleryDialog } from "./components/entry-flow/v3/templates/TemplateGalleryDialog";
import { AccountingImpactSheet } from "./components/entry-flow/v3/sheets/AccountingImpactSheet";
import { DetailsGrid } from "./components/entry-flow/v3/paper/DetailsGrid";
import { LineTable } from "./components/entry-flow/v3/paper/LineTable/LineTable";
import { LineDimensionFooter } from "./components/entry-flow/v3/paper/LineTable/LineDimensionFooter";
import {
  decimalToPaise,
  isLineCostCentreNotApplicable,
  paiseToRupees,
  safeDecimal,
  type ExtendedSmartLineBundleResult,
} from "./components/entry-flow/v3/paper/LineTable/line-dimensions";
import { TotalsStack } from "./components/entry-flow/v3/paper/TotalsStack";
import { FooterBlocks } from "./components/entry-flow/v3/paper/FooterBlocks";
import { paginateLines } from "./components/entry-flow/v3/paper/paginate";
import { ReceiptPaper } from "./components/entry-flow/v3/paper/flows/ReceiptPaper";
import { ContraPaper } from "./components/entry-flow/v3/paper/flows/ContraPaper";
import { JournalPaper } from "./components/entry-flow/v3/paper/flows/JournalPaper";
import { MobileForm } from "./components/entry-flow/v3/mobile/MobileForm";
import { SettingsRail } from "./components/entry-flow/settings-rail";
import { type LineExtraMeta } from "./components/entry-flow/sections/items-section";
import { TemplatePickerDialog } from "./components/entry-flow/template-picker-dialog";
import { AiDescribeDialog } from "./components/entry-flow/ai-describe-dialog";
import { ShortcutsDialog } from "./components/entry-flow/shortcuts-dialog";
import { SendVoucherDialog } from "./components/entry-flow/send-voucher-dialog";
import { IndianStateCombobox } from "@/components/patterns/indian-state-combobox";
import {
  formatInr,
  formatStateLabel,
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
  godowns?: InventoryMasters["godowns"];
  units?: InventoryMasters["units"];
  stockGroups?: InventoryMasters["stockGroups"];
  stockCategories?: InventoryMasters["stockCategories"];
  incomeLedgers?: InventoryMasters["incomeLedgers"];
  expenseLedgers?: InventoryMasters["expenseLedgers"];
  multiGodownEnabled?: boolean;
  stockItemsError?: string;
  taxRates: TaxRateOption[];
  companyProfile?: CompanyInvoiceProfile;
  initialNextNumber?: string;
  activeSeriesPrefix?: string;
  mode?:
    | "create"
    | "edit-draft"
    | "amend"
    | "clone"
    | "credit-note-ref"
    | "debit-note-ref";
  initialVoucher?: VoucherDetail;
  onCancelMode?: () => void;
  initialPoId?: string | null;
  initialGrnId?: string | null;
  initialSoId?: string | null;
  initialDeliveryNoteId?: string | null;
  initialItemId?: string | null;
  initialPartyId?: string | null;
  initialAmount?: string | null;
  initialReference?: string | null;
  initialNarration?: string | null;
  initialScannedBarcode?: string | null;
  initialSuggestedName?: string | null;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toUuidOrNull(val: string | null | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  return UUID_RE.test(trimmed) ? trimmed : null;
}

const inFlightChargesCache = new Map<
  "sale" | "purchase",
  { promise: ReturnType<typeof listChargesAction>; at: number }
>();

const inFlightVoucherNumberCache = new Map<
  string,
  { promise: ReturnType<typeof checkVoucherNumberAction>; at: number }
>();

function fetchChargesDeduped(dir: "sale" | "purchase") {
  const now = Date.now();
  const cached = inFlightChargesCache.get(dir);
  if (cached && now - cached.at < 2000) return cached.promise;
  const promise = listChargesAction(dir);
  inFlightChargesCache.set(dir, { promise, at: now });
  return promise;
}

function checkVoucherNumberDeduped(
  flowId: EntryFlow["id"],
  candidate: string,
  excludeId: string | null,
  date: string,
) {
  const key = `${flowId}:${candidate}:${excludeId ?? ""}:${date}`;
  const now = Date.now();
  const cached = inFlightVoucherNumberCache.get(key);
  if (cached && now - cached.at < 2000) return cached.promise;
  const promise = checkVoucherNumberAction(flowId, candidate, excludeId, date);
  inFlightVoucherNumberCache.set(key, { promise, at: now });
  return promise;
}

export function EntryFlowForm({
  flow,
  accounts,
  stockItems,
  godowns = [],
  units = [],
  stockGroups,
  stockCategories,
  incomeLedgers,
  expenseLedgers,
  multiGodownEnabled,
  stockItemsError,
  taxRates,
  companyProfile: initialCompanyProfile,
  initialNextNumber,
  activeSeriesPrefix,
  mode = "create",
  initialVoucher,
  onCancelMode,
  initialPoId = null,
  initialGrnId = null,
  initialSoId = null,
  initialDeliveryNoteId = null,
  initialItemId = null,
  initialPartyId = null,
  initialAmount = null,
  initialReference = null,
  initialNarration = null,
  initialScannedBarcode = null,
  initialSuggestedName = null,
}: EntryFlowFormProps) {
  const router = useRouter();

  const parties = useMemo(
    () => getEligibleCounterLedgers(accounts, { flowId: flow.id }),
    [accounts, flow.id],
  );
  const cashAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.reservedKey !== null && CASH_GROUP_KEYS.includes(a.reservedKey),
      ),
    [accounts],
  );
  const defaultLedger = useMemo(
    () => resolveDefaultFlowLedger(accounts, flow.id),
    [accounts, flow.id],
  );

  const getTodayIst = (): string => {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  };

  const hydrated = useMemo(
    () =>
      initialVoucher && mode !== "create"
        ? hydrateFlowStateFromVoucher({
            detail: initialVoucher,
            flow,
            mode,
            accounts,
            stockItems,
            taxRates,
            defaultLedger,
            companyStateCode: initialCompanyProfile?.stateCode ?? "",
            targetDate: getTodayIst(),
          })
        : null,
    // Hydrate once per initialVoucher / mode mount so live edits are never overwritten
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialVoucher?.voucher.id, mode],
  );

  const [partyAccountId, setPartyAccountId] = useState(
    hydrated?.partyAccountId ?? initialPartyId ?? "",
  );
  const selectedPartyLabel = useMemo(
    () => parties.find((p) => p.id === partyAccountId)?.name ?? null,
    [parties, partyAccountId],
  );
  useAssistantPageContext({
    pathname: "/vouchers/new",
    pageTitle: `Voucher Studio (${flow.label})`,
    module: "voucher_studio",
    activeEntity: selectedPartyLabel
      ? {
          kind: flow.party === "supplier" ? "supplier" : "customer",
          name: selectedPartyLabel,
        }
      : { kind: "flow", name: flow.label },
    visibleSummary: {
      flowType: flow.id,
      mode,
    },
  });
  const [cashAccountId, setCashAccountId] = useState(
    hydrated?.cashAccountId ?? cashAccounts[0]?.id ?? "",
  );
  const [toAccountId, setToAccountId] = useState(
    hydrated?.toAccountId ?? cashAccounts[1]?.id ?? "",
  );
  const [date, setDate] = useState(() => hydrated?.date ?? getTodayIst());
  const cpcContext = useCpcEntryContext(date);
  const [defaultCostCentreId, setDefaultCostCentreId] = useState<string | null>(
    hydrated?.defaultCostCentreId ?? null,
  );
  const [defaultProfitCentreId, setDefaultProfitCentreId] = useState<
    string | null
  >(hydrated?.defaultProfitCentreId ?? null);
  const userTouchedHeaderCcRef = useRef(Boolean(hydrated?.defaultCostCentreId));
  const userTouchedHeaderPcRef = useRef(
    Boolean(hydrated?.defaultProfitCentreId),
  );
  const [aiHeaderCc, setAiHeaderCc] = useState(false);
  const [aiHeaderPc, setAiHeaderPc] = useState(false);
  const [salesOrderId, setSalesOrderId] = useState<string | null>(
    hydrated?.salesOrderId ?? null,
  );
  const [deliveryNoteId, setDeliveryNoteId] = useState<string | null>(
    hydrated?.deliveryNoteId ?? null,
  );
  const [salesperson, setSalesperson] = useState<string | null>(
    hydrated?.salesperson ?? null,
  );
  const [internalOrderId, setInternalOrderId] = useState<string | null>(
    hydrated?.internalOrderId ?? null,
  );
  const [originalVoucherId] = useState<string | null>(
    hydrated?.originalVoucherId ?? null,
  );
  const [salesSourceLabel, setSalesSourceLabel] = useState<string | null>(null);
  const [cpcProvenanceLabel, setCpcProvenanceLabel] = useState<string | null>(
    () =>
      mode === "clone" && initialVoucher
        ? `Cloned from ${initialVoucher.voucher.voucherNumber}`
        : (mode === "credit-note-ref" || mode === "debit-note-ref") &&
            initialVoucher
          ? `Carried from ${initialVoucher.voucher.voucherNumber}`
          : null,
  );
  const [cpcTier, setCpcTier] = useState<
    "essentials" | "controller" | "enterprise"
  >("essentials");
  const [statisticalTrackingEnabled, setStatisticalTrackingEnabled] =
    useState(false);
  useEffect(() => {
    if (!cpcContext?.enabled) return;
    let active = true;
    void getCpcTierSettingsAction().then((res) => {
      if (!active || !res.ok) return;
      setCpcTier(res.data.cpcTier);
      setStatisticalTrackingEnabled(
        Boolean(res.data.cpcEnabledModules?.statistical) ||
          res.data.cpcTier === "controller" ||
          res.data.cpcTier === "enterprise",
      );
    });
    return () => {
      active = false;
    };
  }, [cpcContext?.enabled]);

  const [pendingHeaderApplyPrompt, setPendingHeaderApplyPrompt] = useState<{
    dimension: "costCentre" | "profitCentre" | "godown";
    nextId: string | null;
    nextLabel: string;
    blankCount: number;
    totalCount: number;
  } | null>(null);
  const [cpcConflictPrompt, setCpcConflictPrompt] = useState<{
    sourceLabel: string;
    costCentreId?: string | null;
    costCentreName?: string | null;
    profitCentreId?: string | null;
    profitCentreName?: string | null;
    lineOverrides?: Array<{
      lineKey: string;
      profitCentreId?: string | null;
      costCentreAllocations?: FlowLine["costCentreAllocations"];
      godownId?: string | null;
      accountId?: string | null;
    }>;
  } | null>(null);
  const lineTouchedRef = useRef<
    Record<
      string,
      { pc?: boolean; cc?: boolean; godown?: boolean; ledger?: boolean }
    >
  >(
    hydrated &&
      (mode === "debit-note-ref" ||
        mode === "credit-note-ref" ||
        mode === "edit-draft" ||
        mode === "amend")
      ? Object.fromEntries(
          hydrated.items.map((it) => [
            it.key,
            {
              pc: Boolean(it.profitCentreId),
              cc: Boolean(
                it.costCentreAllocations && it.costCentreAllocations.length > 0,
              ),
              godown: Boolean(it.godownId),
              ledger: Boolean(it.accountId),
            },
          ]),
        )
      : {},
  );
  const userTouchedGodownRef = useRef(Boolean(hydrated?.selectedGodownId));
  const cloneValidatedRef = useRef(false);
  const [businessProfileOpen, setBusinessProfileOpen] = useState(false);
  const [signatureModalOpen, setSignatureModalOpen] = useState(false);
  const [reference, setReference] = useState(
    hydrated?.reference ?? initialReference ?? "",
  );
  const [narration, setNarration] = useState(
    hydrated?.narration ?? initialNarration ?? "",
  );
  const [amount, setAmount] = useState(
    hydrated?.amount ?? initialAmount ?? "0.00",
  );
  const [taxInclusive, setTaxInclusive] = useState(false);
  const [items, setItems] = useState<FlowLine[]>(() =>
    hydrated
      ? hydrated.items
      : flow.hasItems
        ? [emptyLine(defaultLedger, "line-1")]
        : [],
  );
  const [lineMeta, setLineMeta] = useState<Record<string, LineExtraMeta>>(
    () => hydrated?.lineMeta ?? {},
  );
  const [createdStockItems, setCreatedStockItems] = useState<
    InventoryMasters["stockItems"]
  >([]);
  const [quickItemOpen, setQuickItemOpen] = useState(false);
  const [quickItemInitialName, setQuickItemInitialName] = useState("");
  const [activeItemLineIndex, setActiveItemLineIndex] = useState<number | null>(
    null,
  );
  const [procurementLink, setProcurementLink] =
    useState<PurchaseBillProcurementLink | null>(null);
  const [overrideReason, setOverrideReason] = useState("");
  const [threeWayRequiresOverride, setThreeWayRequiresOverride] =
    useState(false);

  const handleOpenCreateItem = useCallback(
    (initialName?: string, lineIdx?: number) => {
      setQuickItemInitialName(initialName ?? "");
      setActiveItemLineIndex(typeof lineIdx === "number" ? lineIdx : null);
      setQuickItemOpen(true);
    },
    [],
  );

  const handleItemCreated = useCallback(
    (newItem: StockItemOption) => {
      setCreatedStockItems((prev) => [...prev, newItem]);
      if (activeItemLineIndex !== null && activeItemLineIndex >= 0) {
        const idx = activeItemLineIndex;
        const targetLine = items[idx];
        if (targetLine) {
          const isSales = flow.party === "customer";
          const rawExpenseAcct = newItem.expenseAccountId
            ? accountsById.get(newItem.expenseAccountId)
            : undefined;
          const safeExpenseAcctId =
            rawExpenseAcct && !isImportPurchaseLedger(rawExpenseAcct)
              ? rawExpenseAcct.id
              : defaultLedger;
          let matchedTaxRateId = targetLine.taxRateId;
          if (newItem.gstRate && taxRates.length > 0) {
            const parsedGst = Number(newItem.gstRate);
            const found = taxRates.find((t) => Number(t.rate) === parsedGst);
            if (found) matchedTaxRateId = found.id;
          }
          const lineAccountId = isSales
            ? newItem.incomeAccountId || defaultLedger
            : safeExpenseAcctId;

          const updated = items.map((l, i) =>
            i === idx
              ? {
                  ...l,
                  stockItemId: newItem.id,
                  description: newItem.name,
                  rate:
                    (isSales
                      ? newItem.standardSellingPrice
                      : newItem.standardCost) ||
                    l.rate ||
                    "0.00",
                  accountId: lineAccountId,
                  taxRateId: matchedTaxRateId,
                }
              : l,
          );
          setItems(updated);
          setLineMeta((prev) => ({
            ...prev,
            [targetLine.key]: {
              hsnSac: newItem.hsnSac || "",
              unit:
                newItem.baseUnit ||
                (newItem.itemType === "service" ? "Hrs" : "Nos"),
              discountMode: "amount",
              discountPercent: "0",
            },
          }));
          setSaveStatus("dirty");
        }
      }
    },
    [activeItemLineIndex, defaultLedger, flow.party, items, taxRates],
  );
  const [captureMultiMatches, setCaptureMultiMatches] = useState<
    Array<{
      stockItemId: string;
      name: string;
      sku: string | null;
      barcode: string | null;
      unitName: string | null;
      conversionFactor: string;
      hsnSac: string | null;
      gstRate: string | null;
      standardCost: string | null;
      standardSellingPrice: string | null;
    }>
  >([]);
  const [captureQuickPrefill, setCaptureQuickPrefill] =
    useState<CaptureQuickCreatePrefill | null>(null);
  const [captureQuickOpen, setCaptureQuickOpen] = useState(false);
  const [captureNotice, setCaptureNotice] = useState<string | null>(null);

  const appendOrIncrementScannedItem = useCallback(
    (match: {
      stockItemId: string;
      name: string;
      unitName: string | null;
      hsnSac: string | null;
      gstRate: string | null;
      standardCost: string | null;
      standardSellingPrice: string | null;
      incomeAccountId?: string | null;
      expenseAccountId?: string | null;
      incrementBy?: string;
    }) => {
      const inc = new Decimal(match.incrementBy || "1");
      const isSales = flow.party === "customer";
      const targetRate =
        (isSales ? match.standardSellingPrice : match.standardCost) || "0.00";
      const parsedGst = match.gstRate ? Number(match.gstRate) : NaN;
      const foundTax = Number.isFinite(parsedGst)
        ? taxRates.find((t) => Number(t.rate) === parsedGst)
        : undefined;
      const rawExpenseAcct = match.expenseAccountId
        ? accountsById.get(match.expenseAccountId)
        : undefined;
      const safeExpenseAcctId =
        rawExpenseAcct && !isImportPurchaseLedger(rawExpenseAcct)
          ? rawExpenseAcct.id
          : defaultLedger;
      const lineAccountId = isSales
        ? match.incomeAccountId || defaultLedger
        : safeExpenseAcctId;

      setItems((prev) => {
        const existingIdx = prev.findIndex(
          (l) => l.stockItemId === match.stockItemId,
        );
        if (existingIdx >= 0) {
          return prev.map((l, idx) =>
            idx === existingIdx
              ? {
                  ...l,
                  quantity: new Decimal(l.quantity || "0")
                    .plus(inc)
                    .toDecimalPlaces(2)
                    .toString(),
                }
              : l,
          );
        }
        const firstBlankIdx = prev.findIndex((l) => isBlankFlowLine(l));
        const nextLine: FlowLine = {
          ...(firstBlankIdx >= 0
            ? prev[firstBlankIdx]!
            : emptyLine(
                defaultLedger,
                `scan-${Date.now()}-${prev.length + 1}`,
              )),
          stockItemId: match.stockItemId,
          description: match.name,
          quantity: inc.toString(),
          rate: targetRate,
          accountId: lineAccountId,
          taxRateId: foundTax?.id ?? prev[0]?.taxRateId ?? "",
        };
        if (firstBlankIdx >= 0) {
          return prev.map((l, idx) => (idx === firstBlankIdx ? nextLine : l));
        }
        return [...prev, nextLine];
      });
      setSaveStatus("dirty");
      setCaptureNotice(`Added ${match.name}`);
    },
    [defaultLedger, flow.party, taxRates],
  );

  const urlPrefillAppliedRef = useRef(false);
  useEffect(() => {
    if (urlPrefillAppliedRef.current || mode !== "create") return;
    if (initialItemId && flow.hasItems) {
      const found = stockItems.find((s) => s.id === initialItemId);
      if (found) {
        urlPrefillAppliedRef.current = true;
        appendOrIncrementScannedItem({
          stockItemId: found.id,
          name: found.name,
          unitName: found.baseUnit,
          hsnSac: found.hsnSac,
          gstRate: found.gstRate,
          standardCost: found.standardCost,
          standardSellingPrice: found.standardSellingPrice,
          incomeAccountId: found.incomeAccountId,
          expenseAccountId: found.expenseAccountId,
          incrementBy: "1",
        });
        return;
      }
    }
    if (initialScannedBarcode && flow.hasItems) {
      urlPrefillAppliedRef.current = true;
      setCaptureQuickPrefill({
        barcode: initialScannedBarcode,
        name: initialSuggestedName ?? undefined,
      });
      setCaptureQuickOpen(true);
    }
  }, [
    appendOrIncrementScannedItem,
    flow.hasItems,
    initialItemId,
    initialScannedBarcode,
    initialSuggestedName,
    mode,
    stockItems,
  ]);

  useCaptureConsumer(
    ["barcode"],
    (event) => {
      const code = event.rawValue?.trim();
      if (!flow.hasItems || !code) return;
      void (async () => {
        try {
          const res = await fetch("/api/capture/resolve-barcode", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              barcode: code,
              allowExternalCatalog: false,
            }),
          });
          if (!res.ok) return;
          const json = (await res.json()) as {
            matchType: string;
            gs1?: { hint?: string };
            items: Array<{
              stockItemId: string;
              name: string;
              sku: string | null;
              barcode: string | null;
              unitName: string | null;
              conversionFactor: string;
              hsnSac: string | null;
              gstRate: string | null;
              standardCost: string | null;
              standardSellingPrice: string | null;
            }>;
            suggestion?: {
              name: string;
              brand: string | null;
              packSize: string | null;
              mrp: string | null;
              attribution: string;
            } | null;
          };
          if (json.matchType === "invalid_check_digit") {
            setCaptureNotice(
              json.gs1?.hint ?? "Scanned barcode check digit did not validate.",
            );
            return;
          }
          if (json.matchType === "local" && json.items[0]) {
            appendOrIncrementScannedItem({
              ...json.items[0],
              incrementBy:
                json.items[0].conversionFactor &&
                Number(json.items[0].conversionFactor) > 0
                  ? json.items[0].conversionFactor
                  : "1",
            });
            return;
          }
          if (json.matchType === "multiple" && json.items.length > 1) {
            setCaptureMultiMatches(json.items);
            return;
          }
          setCaptureQuickPrefill({
            barcode: code,
            name: json.suggestion?.name,
            brand: json.suggestion?.brand,
            packSize: json.suggestion?.packSize,
            mrp: json.suggestion?.mrp,
            attribution: json.suggestion?.attribution,
            sourceRef: event.id ?? code,
          });
          setCaptureQuickOpen(true);
        } catch {
          setCaptureNotice("Could not resolve scanned barcode right now.");
        }
      })();
    },
    { enabled: flow.hasItems, priority: 10 },
  );
  const [journal, setJournal] = useState<FlowSubmission["journal"]>(() =>
    hydrated
      ? hydrated.journal
      : flow.id === "adjustment"
        ? [
            { accountId: accounts[0]?.id ?? "", debit: "0.00", credit: "0.00" },
            { accountId: accounts[1]?.id ?? "", debit: "0.00", credit: "0.00" },
          ]
        : [],
  );
  const [settleMode, _setSettleMode] = useState<SettleMode>(
    hydrated?.settleMode ?? "invoices",
  );
  const [openBills, setOpenBills] = useState<OpenBill[]>([]);
  const [allocated, setAllocated] = useState<Record<string, string>>(
    () => hydrated?.allocated ?? {},
  );
  const preserveInitialAllocRef = useRef(
    Boolean(hydrated && Object.keys(hydrated.allocated).length > 0),
  );
  const [settlementMode, setSettlementMode] = useState<
    "on_credit" | "paid_full" | "partly_paid"
  >(hydrated?.settlementMode ?? "on_credit");
  const [settlementUserTouched, setSettlementUserTouched] = useState(false);
  const [amountPaidNow, setAmountPaidNow] = useState("0.00");
  const isMultiGodown = multiGodownEnabled ?? godowns.length > 1;
  const defaultGodown = useMemo(
    () => (isMultiGodown ? null : (godowns[0] ?? null)),
    [godowns, isMultiGodown],
  );
  const [selectedGodownId, setSelectedGodownId] = useState<string>(() => {
    if (
      hydrated?.selectedGodownId &&
      godowns.some((g) => g.id === hydrated.selectedGodownId)
    ) {
      return hydrated.selectedGodownId;
    }
    if (!isMultiGodown) {
      return defaultGodown?.id ?? "";
    }
    return "";
  });
  const [confirmNegativeStock, setConfirmNegativeStock] = useState(false);
  const [attachments, setAttachments] = useState<VoucherAttachmentItem[]>([]);
  /** The party these rows were fetched for; anything else is stale. */
  const [billsFor, setBillsFor] = useState("");
  const [preview, setPreview] = useState<FlowPreview | null>(null);
  const [evaluatedPreviewKey, setEvaluatedPreviewKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const [serverErrors, setServerErrors] = useState<MappedErrorItem[]>([]);
  const [savedVoucherId, setSavedVoucherId] = useState<string | undefined>(
    mode === "edit-draft" ? initialVoucher?.voucher.id : undefined,
  );
  const [newPartyOpen, setNewPartyOpen] = useState(false);
  const [newPartyInitialName, setNewPartyInitialName] = useState("");
  /** A party created from this form is not in the list the server sent. */
  const [createdParties, setCreatedParties] = useState<FlowAccount[]>([]);
  const [templateGalleryOpen, setTemplateGalleryOpen] = useState(false);
  const [accountingSheetOpen, setAccountingSheetOpen] = useState(false);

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

  const defaultSeriesNumber = useMemo(() => {
    if (initialNextNumber) return initialNextNumber;
    const prefixMap: Record<string, string> = {
      sale: "INV",
      purchase: "PUR",
      "sale-return": "CN",
      "purchase-return": "DN",
      "money-in": "RCT",
      "money-out": "PMT",
      transfer: "CTR",
      adjustment: "JRN",
    };
    const prefix = prefixMap[flow.id] ?? "INV";
    return `${prefix}/26-27/0001`;
  }, [flow.id, initialNextNumber]);

  const resolvedSeriesPrefix = useMemo(() => {
    if (activeSeriesPrefix) return activeSeriesPrefix;
    const match = /^(.+?)\d+$/.exec(defaultSeriesNumber);
    return match?.[1] ?? (companyProfile.invoicePrefix || "INV/26-27/");
  }, [activeSeriesPrefix, companyProfile.invoicePrefix, defaultSeriesNumber]);

  const [voucherNumber, setVoucherNumber] = useState(
    hydrated?.voucherNumber ?? defaultSeriesNumber,
  );
  const [isCustomVoucherNumber, setIsCustomVoucherNumber] = useState(
    hydrated?.isCustomVoucherNumber ?? false,
  );
  const [voucherNumberUnique, setVoucherNumberUnique] = useState(true);
  const [voucherNumberValidFormat, setVoucherNumberValidFormat] =
    useState(true);
  const [dueDateOverride, setDueDateOverride] = useState<string | null>(
    hydrated?.dueDateOverride ?? null,
  );
  const [poNumber, setPoNumber] = useState("");
  const [originalInvoiceNumber, setOriginalInvoiceNumber] = useState(
    hydrated?.originalInvoiceLinks?.[0]?.invoiceNumber ?? "",
  );
  const [originalInvoiceDate, setOriginalInvoiceDate] = useState(
    hydrated?.originalInvoiceLinks?.[0]?.invoiceDate ?? "",
  );
  const [originalInvoiceValue, setOriginalInvoiceValue] = useState(
    hydrated?.originalInvoiceLinks?.[0]?.invoiceValue ?? "",
  );
  const [noteReasonCode, setNoteReasonCode] = useState(
    hydrated?.noteReasonCode ?? "",
  );
  const [supplyCategory, setSupplyCategory] = useState<SupplyCategory>(
    hydrated?.supplyCategory ?? "B2B",
  );
  const [placeOfSupplyStateCode, setPlaceOfSupplyStateCode] = useState(
    hydrated?.placeOfSupplyStateCode ??
      initialCompanyProfile?.stateCode ??
      "27",
  );
  const [billingAddress, setBillingAddress] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [sameAsBilling, setSameAsBilling] = useState(true);
  const [terms, setTerms] = useState(
    initialCompanyProfile?.defaultTerms ??
      "Payment is due within the agreed credit period.",
  );
  const [copyLabel, setCopyLabel] = useState<PrintCopyLabel>(
    "Original for Recipient",
  );
  const [transportDetails, setTransportDetails] = useState<{
    transporterId?: string;
    vehicleNo?: string;
    distanceKm?: string;
  }>({});
  const [overallDiscount, setOverallDiscount] = useState(
    hydrated?.overallDiscount ?? "0.00",
  );
  const [discountMode, setDiscountMode] = useState<"amount" | "percent">(
    "amount",
  );
  const [reverseCharge, setReverseCharge] = useState(false);
  const [autoRoundOff, setAutoRoundOff] = useState(true);
  const [paymentTermsDays, setPaymentTermsDays] = useState<number>(
    hydrated?.paymentTermsDays ?? 30,
  );
  const [charges, setCharges] = useState<ChargeItemInput[]>([]);
  const [availableCharges, setAvailableCharges] = useState<ChargeMasterRow[]>(
    [],
  );
  const [tdsRate, setTdsRate] = useState("0");
  const [tdsSectionCode, setTdsSectionCode] = useState("");
  const [tcsRate, setTcsRate] = useState("0");
  const [tcsSectionCode, setTcsSectionCode] = useState("");
  const [isServiceVoucher, setIsServiceVoucher] = useState(false);
  const [serviceBillingMode, setServiceBillingMode] = useState<
    "one_time" | "recurring" | "milestone"
  >("one_time");
  const [serviceMilestoneLabel, setServiceMilestoneLabel] = useState("");
  const [fixDialogOpen, setFixDialogOpen] = useState(false);
  const [fixPlan, setFixPlan] = useState<FixWithIndiResult | null>(null);
  const [fixLoading, setFixLoading] = useState(false);
  const [roundOff, setRoundOff] = useState("0.00");
  const [customizePdfOpen, setCustomizePdfOpen] = useState(false);
  const [splitByLine, setSplitByLine] = useState<boolean>(() =>
    Boolean(
      hydrated?.items?.some(
        (l) =>
          Boolean(l.profitCentreId) ||
          (Array.isArray(l.costCentreAllocations) &&
            l.costCentreAllocations.length > 0),
      ) ||
      hydrated?.journal?.some(
        (j) =>
          Boolean(j.profitCentreId) ||
          (Array.isArray(j.costCentreAllocations) &&
            j.costCentreAllocations.length > 0),
      ),
    ),
  );
  const [cpcWarnings, setCpcWarnings] = useState<CpcMistakeWarning[]>([]);
  const [dismissedCpcWarningKeys, setDismissedCpcWarningKeys] = useState<
    Record<string, boolean>
  >({});
  const [aiIntelSuggestion, setAiIntelSuggestion] = useState<{
    costCentre: { id: string; reason: string; confidenceLabel: string } | null;
    profitCentre: {
      id: string;
      reason: string;
      confidenceLabel: string;
    } | null;
    recommendedCostCentreNa?: boolean;
    naReason?: string | null;
    canSaveAsRule?: boolean;
  }>({ costCentre: null, profitCentre: null });
  const [savingLearnedRule, setSavingLearnedRule] = useState(false);
  const [savedLearnedRuleKey, setSavedLearnedRuleKey] = useState<string | null>(
    null,
  );
  const [smartLineBundlesByKey, setSmartLineBundlesByKey] = useState<
    Record<string, ExtendedSmartLineBundleResult>
  >({});
  const [dismissedLineSuggestionKeys, setDismissedLineSuggestionKeys] =
    useState<Record<string, boolean>>({});
  const [smartFillLoading, setSmartFillLoading] = useState(false);
  const smartFillInFlightRef = useRef(false);
  const [settlementRatios, setSettlementRatios] =
    useState<SettlementAnalysisRatios | null>(null);
  const [billRatiosByVoucherId, setBillRatiosByVoucherId] = useState<
    Record<string, SettlementAnalysisRatios>
  >({});

  // AI Diff / Undo / Smart Defaults State (Phase H & I)
  const [isAiSuggested, setIsAiSuggested] = useState(false);
  const [aiFilledFields, setAiFilledFields] = useState<{
    party?: boolean;
    pos?: boolean;
    dates?: boolean;
    discount?: boolean;
  }>({});
  const [aiUndoSnapshot, setAiUndoSnapshot] = useState<{
    partyAccountId: string;
    date: string;
    dueDate: string | null;
    paymentTermsDays: number;
    items: FlowLine[];
    lineMeta: Record<string, LineExtraMeta>;
    amount: string;
    pos: string;
    overallDiscount: string;
    discountMode: "amount" | "percent";
  } | null>(null);
  const [lastVoucherPrompt, setLastVoucherPrompt] = useState<{
    voucherNumber: string;
    items: Array<{
      description: string;
      quantity: string;
      unit: string;
      rate: string;
      discount: string;
      hsnSac: string;
      stockItemId: string | null;
      taxRateId: string | null;
    }>;
  } | null>(null);

  useEffect(() => {
    if (!partyAccountId) {
      setLastVoucherPrompt(null);
      return;
    }
    getLastVoucherForPartyAction(partyAccountId)
      .then((res) => {
        if (res.ok && res.data && res.data.items && res.data.items.length > 0) {
          setLastVoucherPrompt({
            voucherNumber: res.data.voucherNumber,
            items: res.data.items,
          });
        } else {
          setLastVoucherPrompt(null);
        }
      })
      .catch(() => {
        setLastVoucherPrompt(null);
      });
  }, [partyAccountId]);

  const blueprint = useMemo(() => getBlueprint(flow.id), [flow.id]);
  const paginated = useMemo(() => {
    if (!flow.hasItems) {
      return {
        pages: [
          {
            pageNumber: 1,
            totalPages: 1,
            isFirst: true,
            isLast: true,
            items,
            startIndex: 0,
          },
        ],
      };
    }
    return paginateLines(items);
  }, [flow.hasItems, items]);

  const [currentPage, setCurrentPage] = useState(1);
  const [styleConfig, setStyleConfig] = useState<InvoiceStyleConfig>(
    DEFAULT_INVOICE_STYLE,
  );
  const [studioTab, setStudioTab] = useState<StudioSidebarTab>("sections");
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(
    null,
  );
  // Clean Edit mode by default; side panels hidden until Customize is clicked
  const [inspectMode, setInspectMode] = useState<boolean>(false);
  const [leftSidebarOpen, setLeftSidebarOpen] = useState<boolean>(false);
  const [paperMode, setPaperMode] = useState<StudioPaperMode>("a4");
  const [showNotesBlock, setShowNotesBlock] = useState<boolean>(true);
  const [showTermsBlock, setShowTermsBlock] = useState<boolean>(true);
  const studioHistory = useStudioHistory<InvoiceStyleConfig>({
    onApplySnapshot: (snap) => setStyleConfig(snap),
  });
  const updateStyleWithHistory = useCallback(
    (updater: (prev: InvoiceStyleConfig) => InvoiceStyleConfig) => {
      setStyleConfig((prev) => {
        studioHistory.pushSnapshot(prev);
        return updater(prev);
      });
    },
    [studioHistory],
  );
  const studioSections = useMemo<StudioSectionItem[]>(
    () => [
      { id: "header", label: "Header & Logo", visible: true, canHide: false },
      { id: "party", label: "Party & Billing", visible: true, canHide: false },
      { id: "items", label: "Line Items", visible: true, canHide: false },
      {
        id: "tax-totals",
        label: "Totals & Taxes",
        visible: true,
        canHide: false,
      },
      {
        id: "hsn-summary",
        label: "HSN / SAC Summary",
        visible: styleConfig.showHsnSummary,
        canHide: true,
      },
      {
        id: "notes",
        label: "Notes",
        visible: showNotesBlock,
        canHide: true,
      },
      {
        id: "terms",
        label: "Terms & Conditions",
        visible: showTermsBlock,
        canHide: true,
      },
      {
        id: "bank",
        label: "Bank Details",
        visible: styleConfig.showBankDetails,
        canHide: true,
      },
      {
        id: "upi-qr",
        label: "UPI QR Code",
        visible: styleConfig.showUpiQr,
        canHide: true,
      },
      {
        id: "signature",
        label: "Authorised Signatory",
        visible: styleConfig.showSignatureBlock,
        canHide: true,
      },
    ],
    [styleConfig, showNotesBlock, showTermsBlock],
  );
  const handleToggleStudioSection = useCallback(
    (sectionId: string) => {
      if (sectionId === "notes") {
        setShowNotesBlock((p) => !p);
      } else if (sectionId === "terms") {
        setShowTermsBlock((p) => !p);
      } else if (sectionId === "hsn-summary") {
        updateStyleWithHistory((prev) => ({
          ...prev,
          showHsnSummary: !prev.showHsnSummary,
        }));
      } else if (sectionId === "bank") {
        updateStyleWithHistory((prev) => ({
          ...prev,
          showBankDetails: !prev.showBankDetails,
        }));
      } else if (sectionId === "upi-qr") {
        updateStyleWithHistory((prev) => ({
          ...prev,
          showUpiQr: !prev.showUpiQr,
        }));
      } else if (sectionId === "signature") {
        updateStyleWithHistory((prev) => ({
          ...prev,
          showSignatureBlock: !prev.showSignatureBlock,
        }));
      }
    },
    [updateStyleWithHistory],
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
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [aiDescribeOpen, setAiDescribeOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [sendDialogOpen, setSendDialogOpen] = useState(false);
  const [_ghostSuggestion, _setGhostSuggestion] =
    useState<AiGhostSuggestion | null>(null);
  const [anomalies, setAnomalies] = useState<AiAnomalyItem[]>([]);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("clean");
  const [isVoucherPosted, setIsVoucherPosted] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const savingDraftRef = useRef(false);
  const [isPosting, startPost] = useTransition();

  const [tourStep, setTourStep] = useState<number | null>(null);

  useEffect(() => {
    if (mode !== "create") return;
    try {
      const completed = window.localStorage.getItem(
        "indisoftpro:voucher-studio-tour",
      );
      if (completed !== "true") {
        setTourStep(1);
      }
    } catch {
      // ignore storage error
    }
  }, [mode]);
  const [_showAdvanced, _setShowAdvanced] = useState(false);

  const handleDismissTour = () => {
    setTourStep(null);
    try {
      window.localStorage.setItem("indisoftpro:voucher-studio-tour", "true");
    } catch {
      // ignore storage error
    }
  };

  const _handleNextTourStep = () => {
    if (!tourStep) return;
    if (tourStep < 3) {
      setTourStep(tourStep + 1);
    } else {
      handleDismissTour();
    }
  };

  const [postSuccessData, setPostSuccessData] = useState<{
    open: boolean;
    voucherId: string;
    voucherNumber: string;
    totalAmount: string;
  }>({
    open: false,
    voucherId: "",
    voucherNumber: "",
    totalAmount: "0.00",
  });
  const [isTourOpen, setIsTourOpen] = useState(false);

  const handleReplayTour = () => {
    setIsTourOpen(true);
  };

  const _handleToggleAdvanced = () => {
    _setShowAdvanced((prev) => {
      const next = !prev;
      setStyleConfig((current) => ({
        ...current,
        showLedgerColumn: next,
      }));
      return next;
    });
  };

  const allParties = useMemo(
    () => [...parties, ...createdParties],
    [createdParties, parties],
  );
  const allStockItems = useMemo(
    () => [...stockItems, ...createdStockItems],
    [createdStockItems, stockItems],
  );
  const accountsById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts],
  );
  const stockItemsById = useMemo(
    () => new Map(allStockItems.map((s) => [s.id, s])),
    [allStockItems],
  );
  const party = allParties.find((a) => a.id === partyAccountId) ?? null;

  const activeHeaderGodown = useMemo(
    () => godowns.find((g) => g.id === selectedGodownId) ?? defaultGodown,
    [godowns, selectedGodownId, defaultGodown],
  );

  const firstStockItemId = useMemo(
    () => items.find((l) => Boolean(l.stockItemId))?.stockItemId ?? null,
    [items],
  );
  const firstLineAccountId = useMemo(
    () => items.find((l) => Boolean(l.accountId))?.accountId ?? defaultLedger,
    [defaultLedger, items],
  );

  const primaryLineItemContext = useMemo(() => {
    if (!firstStockItemId) return { item: null, group: null };
    const item = allStockItems.find((s) => s.id === firstStockItemId) ?? null;
    const group =
      item?.stockGroupId && stockGroups
        ? (stockGroups.find((g) => g.id === item.stockGroupId) ?? null)
        : null;
    return { item, group };
  }, [firstStockItemId, allStockItems, stockGroups]);

  const headerCpcSuggestion = useMemo(() => {
    if (!cpcContext?.enabled) {
      return { costCentre: null, profitCentre: null };
    }
    return suggestCpcForContext({
      flowType: flow.id,
      postingDate: date,
      costCentres: cpcContext.costCentres,
      profitCentres: cpcContext.profitCentres,
      selectedCostCentreId: defaultCostCentreId,
      party,
      godown: activeHeaderGodown,
      stockItem: primaryLineItemContext.item,
      stockGroup: primaryLineItemContext.group,
      companyDefaultProfitCentreId:
        cpcContext.settings?.defaultProfitCentreId ?? null,
    });
  }, [
    cpcContext,
    flow.id,
    date,
    defaultCostCentreId,
    party,
    activeHeaderGodown,
    primaryLineItemContext,
  ]);

  const batchedIntelBody = useMemo(() => {
    if (!cpcContext?.enabled) return null;
    if (flow.hasItems) {
      const targetLines = items.slice(0, 50);
      if (targetLines.length === 0) return null;
      const hasSignal = Boolean(
        partyAccountId ||
        defaultCostCentreId ||
        defaultProfitCentreId ||
        targetLines.some(
          (l) =>
            Boolean(l.stockItemId) ||
            l.description.trim().length >= 3 ||
            (l.accountId && l.accountId !== defaultLedger) ||
            Boolean(l.profitCentreId) ||
            Boolean(l.costCentreAllocations?.length),
        ),
      );
      if (!hasSignal) return null;
      return {
        postingDate: date,
        flowId: flow.id,
        partyAccountId: toUuidOrNull(partyAccountId),
        godownId: toUuidOrNull(selectedGodownId),
        documentDefaultCostCentreId: toUuidOrNull(defaultCostCentreId),
        documentDefaultProfitCentreId: toUuidOrNull(defaultProfitCentreId),
        allowAiFallback: false,
        lines: targetLines.map((line) => ({
          lineKey: line.key,
          accountId: toUuidOrNull(line.accountId),
          stockItemId: toUuidOrNull(line.stockItemId),
          godownId: toUuidOrNull(line.godownId ?? selectedGodownId),
          description: line.description.trim().slice(0, 300) || null,
          amountPaise: decimalToPaise(lineAmount(line).toFixed(2)),
          selectedCostCentreId: toUuidOrNull(
            line.costCentreAllocations?.[0]?.costCentreId,
          ),
          selectedProfitCentreId: toUuidOrNull(line.profitCentreId),
        })),
      };
    }

    if (flow.id === "adjustment" && journal.length > 0) {
      const targetRows = journal.slice(0, 50);
      const hasSignal = Boolean(
        defaultCostCentreId ||
        defaultProfitCentreId ||
        narration.trim().length >= 3 ||
        targetRows.some(
          (r) =>
            Boolean(r.accountId) ||
            Boolean(r.narration?.trim()) ||
            Boolean(r.profitCentreId) ||
            Boolean(r.costCentreAllocations?.length),
        ),
      );
      if (!hasSignal) return null;
      return {
        postingDate: date,
        flowId: flow.id,
        partyAccountId: null,
        godownId: toUuidOrNull(selectedGodownId),
        documentDefaultCostCentreId: toUuidOrNull(defaultCostCentreId),
        documentDefaultProfitCentreId: toUuidOrNull(defaultProfitCentreId),
        allowAiFallback: false,
        lines: targetRows.map((row, idx) => ({
          lineKey: `journal-${idx}`,
          accountId: toUuidOrNull(row.accountId),
          stockItemId: null,
          godownId: toUuidOrNull(row.godownId ?? selectedGodownId),
          description:
            (row.narration?.trim() || narration.trim() || "").slice(0, 300) ||
            null,
          amountPaise: decimalToPaise(
            safeDecimal(row.debit).gt(0) ? row.debit : row.credit,
          ),
          selectedCostCentreId: toUuidOrNull(
            row.costCentreAllocations?.[0]?.costCentreId,
          ),
          selectedProfitCentreId: toUuidOrNull(row.profitCentreId),
        })),
      };
    }

    return null;
  }, [
    cpcContext?.enabled,
    date,
    defaultCostCentreId,
    defaultLedger,
    defaultProfitCentreId,
    flow.hasItems,
    flow.id,
    items,
    journal,
    narration,
    partyAccountId,
    selectedGodownId,
  ]);

  const batchedIntelBodyJson = useMemo(
    () => (batchedIntelBody ? JSON.stringify(batchedIntelBody) : null),
    [batchedIntelBody],
  );

  useEffect(() => {
    if (!cpcContext?.enabled) {
      setCpcWarnings([]);
      setAiIntelSuggestion({ costCentre: null, profitCentre: null });
      setSmartLineBundlesByKey({});
      return;
    }
    if (!batchedIntelBodyJson) return;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch("/api/cpc/intelligence", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: batchedIntelBodyJson,
          });
          if (!res.ok) return;
          const json = (await res.json()) as {
            ok?: boolean;
            data?: {
              enabled: boolean;
              lines: ExtendedSmartLineBundleResult[];
              aiUsed: boolean;
            };
          };
          if (!json.ok || !json.data?.enabled) return;

          const nextMap: Record<string, ExtendedSmartLineBundleResult> = {};
          const warningMap = new Map<string, CpcMistakeWarning>();
          for (const lineResult of json.data.lines ?? []) {
            nextMap[lineResult.lineKey] = lineResult;
            for (const w of lineResult.warnings ?? []) {
              const key = `${w.dimension}:${w.code}:${w.suggestedId}`;
              if (!warningMap.has(key)) {
                warningMap.set(key, w);
              }
            }
          }
          setSmartLineBundlesByKey(nextMap);
          setCpcWarnings(Array.from(warningMap.values()));

          const firstBundle =
            json.data.lines.find(
              (l) =>
                l.costCentre || l.profitCentre || l.recommendedCostCentreNa,
            ) ?? json.data.lines[0];

          if (firstBundle) {
            setAiIntelSuggestion({
              costCentre: firstBundle.costCentre
                ? {
                    id: firstBundle.costCentre.id,
                    reason: firstBundle.costCentre.reason,
                    confidenceLabel: firstBundle.costCentre.confidenceLabel,
                  }
                : null,
              profitCentre: firstBundle.profitCentre
                ? {
                    id: firstBundle.profitCentre.id,
                    reason: firstBundle.profitCentre.reason,
                    confidenceLabel: firstBundle.profitCentre.confidenceLabel,
                  }
                : null,
              recommendedCostCentreNa: firstBundle.recommendedCostCentreNa,
              naReason: firstBundle.naReason ?? null,
              canSaveAsRule: firstBundle.canSaveAsRule,
            });

            if (
              mode === "create" &&
              !userTouchedHeaderCcRef.current &&
              !defaultCostCentreId &&
              !firstBundle.recommendedCostCentreNa &&
              firstBundle.costCentre
            ) {
              setDefaultCostCentreId(firstBundle.costCentre.id);
              setAiHeaderCc(true);
            }
            if (
              mode === "create" &&
              !userTouchedHeaderPcRef.current &&
              !defaultProfitCentreId &&
              firstBundle.profitCentre
            ) {
              setDefaultProfitCentreId(firstBundle.profitCentre.id);
              setAiHeaderPc(true);
            }
          }
        } catch {
          // Aborted or network unavailable — keep deterministic rules only
        }
      })();
    }, 600);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [
    batchedIntelBodyJson,
    cpcContext?.enabled,
    defaultCostCentreId,
    defaultProfitCentreId,
    mode,
  ]);

  const headerCcSuggestedProp = useMemo(() => {
    const pick = headerCpcSuggestion.costCentre ?? aiIntelSuggestion.costCentre;
    return pick
      ? {
          id: pick.id,
          confidenceLabel: pick.confidenceLabel,
          reason: pick.reason,
        }
      : null;
  }, [aiIntelSuggestion.costCentre, headerCpcSuggestion.costCentre]);

  const headerPcSuggestedProp = useMemo(() => {
    const pick =
      headerCpcSuggestion.profitCentre ?? aiIntelSuggestion.profitCentre;
    return pick
      ? {
          id: pick.id,
          confidenceLabel: pick.confidenceLabel,
          reason: pick.reason,
        }
      : null;
  }, [aiIntelSuggestion.profitCentre, headerCpcSuggestion.profitCentre]);

  useEffect(() => {
    if (mode !== "create" || !cpcContext?.enabled) return;
    if (
      !userTouchedHeaderCcRef.current &&
      headerCpcSuggestion.costCentre &&
      headerCpcSuggestion.costCentre.id !== defaultCostCentreId &&
      (!defaultCostCentreId || aiHeaderCc)
    ) {
      setDefaultCostCentreId(headerCpcSuggestion.costCentre.id);
      setAiHeaderCc(true);
    }
    if (
      !userTouchedHeaderPcRef.current &&
      headerCpcSuggestion.profitCentre &&
      headerCpcSuggestion.profitCentre.id !== defaultProfitCentreId &&
      (!defaultProfitCentreId || aiHeaderPc)
    ) {
      setDefaultProfitCentreId(headerCpcSuggestion.profitCentre.id);
      setAiHeaderPc(true);
    }
  }, [
    mode,
    cpcContext?.enabled,
    headerCpcSuggestion,
    defaultCostCentreId,
    defaultProfitCentreId,
    aiHeaderCc,
    aiHeaderPc,
  ]);

  const cpcContextWithSuggestions = useMemo<
    | (CpcEntryContext & {
        smartLineBundlesByKey?: Record<string, ExtendedSmartLineBundleResult>;
      })
    | null
  >(() => {
    if (!cpcContext) return null;
    const lineSuggestions: Record<string, CpcLineSuggestion> = {};

    for (const line of items) {
      const item = line.stockItemId
        ? (allStockItems.find((s) => s.id === line.stockItemId) ?? null)
        : null;
      const group =
        item?.stockGroupId && stockGroups
          ? (stockGroups.find((g) => g.id === item.stockGroupId) ?? null)
          : null;
      const lineGodown =
        (line.godownId ? godowns.find((g) => g.id === line.godownId) : null) ??
        activeHeaderGodown;
      const lineLedger = line.accountId
        ? (accounts.find((a) => a.id === line.accountId) ?? null)
        : null;
      const sug = suggestCpcForContext({
        flowType: flow.id,
        postingDate: date,
        costCentres: cpcContext.costCentres,
        profitCentres: cpcContext.profitCentres,
        selectedCostCentreId:
          line.costCentreAllocations?.[0]?.costCentreId ?? defaultCostCentreId,
        party,
        godown: lineGodown,
        stockItem: item,
        stockGroup: group,
        ledger: lineLedger,
        lineDescription: line.description,
        documentDefaultCostCentreId: defaultCostCentreId,
        documentDefaultProfitCentreId: defaultProfitCentreId,
        companyDefaultProfitCentreId:
          cpcContext.settings?.defaultProfitCentreId ?? null,
      });
      const batch = smartLineBundlesByKey[line.key];
      const bestCc = batch?.costCentre ?? sug.costCentre;
      const bestPc = batch?.profitCentre ?? sug.profitCentre;
      if (bestCc || bestPc) {
        lineSuggestions[line.key] = {
          suggestedCostCentreId: bestCc?.id ?? null,
          suggestedCostCentreName: bestCc?.name ?? null,
          suggestedProfitCentreId: bestPc?.id ?? null,
          suggestedProfitCentreName: bestPc?.name ?? null,
          suggestionLabel: bestCc?.reason ?? bestPc?.reason ?? null,
        };
      }
    }

    journal.forEach((jLine, idx) => {
      const jKey = `journal-${idx}`;
      const ledger = jLine.accountId
        ? (accounts.find((a) => a.id === jLine.accountId) ?? null)
        : null;
      const sug = suggestCpcForContext({
        flowType: flow.id,
        postingDate: date,
        costCentres: cpcContext.costCentres,
        profitCentres: cpcContext.profitCentres,
        selectedCostCentreId:
          jLine.costCentreAllocations?.[0]?.costCentreId ?? defaultCostCentreId,
        party,
        godown: activeHeaderGodown,
        ledger,
        documentDefaultCostCentreId: defaultCostCentreId,
        documentDefaultProfitCentreId: defaultProfitCentreId,
        companyDefaultProfitCentreId:
          cpcContext.settings?.defaultProfitCentreId ?? null,
      });
      const batch = smartLineBundlesByKey[jKey];
      const bestCc = batch?.costCentre ?? sug.costCentre;
      const bestPc = batch?.profitCentre ?? sug.profitCentre;
      if (bestCc || bestPc) {
        lineSuggestions[jKey] = {
          suggestedCostCentreId: bestCc?.id ?? null,
          suggestedCostCentreName: bestCc?.name ?? null,
          suggestedProfitCentreId: bestPc?.id ?? null,
          suggestedProfitCentreName: bestPc?.name ?? null,
          suggestionLabel: bestCc?.reason ?? bestPc?.reason ?? null,
        };
      }
    });

    return {
      ...cpcContext,
      lineSuggestions,
      smartLineBundlesByKey,
    };
  }, [
    cpcContext,
    items,
    journal,
    allStockItems,
    stockGroups,
    godowns,
    activeHeaderGodown,
    accounts,
    flow.id,
    date,
    defaultCostCentreId,
    defaultProfitCentreId,
    party,
    smartLineBundlesByKey,
  ]);

  const handleSmartItemsChange = useCallback(
    (nextLines: FlowLine[]) => {
      ensureMoneyDecimalConfig();
      const prevByKey = new Map(items.map((it) => [it.key, it]));
      const enriched = nextLines.map((line, idx) => {
        const prevLine = prevByKey.get(line.key) ?? items[idx];
        const isBrandNewLine = !prevByKey.has(line.key);

        if (isBrandNewLine) {
          const newAcct = accountsById.get(line.accountId || defaultLedger);
          const newItem = line.stockItemId
            ? (stockItemsById.get(line.stockItemId) ?? null)
            : null;
          const ccBlocked = isLineCostCentreNotApplicable({
            flowId: flow.id,
            account: newAcct,
            stockItem: newItem,
          });
          return {
            ...line,
            godownId: line.godownId ?? (selectedGodownId || null),
            profitCentreId:
              line.profitCentreId ?? defaultProfitCentreId ?? null,
            profitCentreSource:
              line.profitCentreSource ??
              (defaultProfitCentreId ? ("default" as const) : null),
            costCentreAllocations:
              line.costCentreAllocations &&
              line.costCentreAllocations.length > 0
                ? line.costCentreAllocations
                : defaultCostCentreId && !ccBlocked
                  ? [
                      {
                        costCentreId: defaultCostCentreId,
                        shareBasis: "derived" as const,
                        source: "default" as const,
                      },
                    ]
                  : undefined,
          };
        }

        const itemChanged = Boolean(
          line.stockItemId && line.stockItemId !== prevLine?.stockItemId,
        );
        const itemCleared = Boolean(!line.stockItemId && prevLine?.stockItemId);
        const descChanged =
          !line.stockItemId &&
          line.description !== prevLine?.description &&
          line.description.trim().length >= 3;
        const godownChanged = Boolean(
          line.godownId !== prevLine?.godownId && !itemChanged,
        );
        const ledgerChanged = Boolean(
          !itemChanged &&
          prevLine &&
          line.accountId &&
          line.accountId !== prevLine.accountId,
        );

        const touched = lineTouchedRef.current[line.key] ?? {};
        if (!itemChanged && !itemCleared && prevLine) {
          if (line.profitCentreId !== prevLine.profitCentreId) {
            touched.pc = true;
          }
          if (line.costCentreAllocations !== prevLine.costCentreAllocations) {
            touched.cc = true;
          }
          if (godownChanged) {
            touched.godown = true;
          }
          if (ledgerChanged) {
            touched.ledger = true;
          }
          lineTouchedRef.current[line.key] = touched;
        }

        const amountInputsChanged = Boolean(
          prevLine &&
          (line.quantity !== prevLine.quantity ||
            line.rate !== prevLine.rate ||
            line.discount !== prevLine.discount),
        );

        let updatedLine = line;
        if (
          amountInputsChanged &&
          line.costCentreAllocations &&
          line.costCentreAllocations.length > 0 &&
          line.costCentreAllocations === prevLine?.costCentreAllocations
        ) {
          const netDec = lineAmount(line);
          const nextPaise = parseInt(
            roundTo(netDec.times(100), 0).toString(),
            10,
          );
          if (nextPaise > 0) {
            updatedLine = {
              ...line,
              costCentreAllocations: rescaleFlowLineAllocations(
                line.costCentreAllocations,
                nextPaise,
              ),
            };
          }
        }

        if (
          !itemChanged &&
          !itemCleared &&
          !descChanged &&
          !godownChanged &&
          !ledgerChanged
        ) {
          return updatedLine;
        }

        const item = updatedLine.stockItemId
          ? (stockItemsById.get(updatedLine.stockItemId) ?? null)
          : null;
        const group =
          item?.stockGroupId && stockGroups
            ? (stockGroups.find((g) => g.id === item.stockGroupId) ?? null)
            : null;

        let nextGodownId = updatedLine.godownId;
        if (itemChanged && !updatedLine.godownOverridden && !touched.godown) {
          const gSug = suggestGodownForContext({
            godowns,
            stockItem: item,
            party,
            headerGodownId: selectedGodownId,
          });
          if (gSug && gSug.confidence >= 0.84) {
            nextGodownId = gSug.id;
          } else if (!nextGodownId && selectedGodownId) {
            nextGodownId = selectedGodownId;
          }
        }

        let nextAccountId = updatedLine.accountId;
        if (
          (itemChanged || descChanged) &&
          (!touched.ledger || !nextAccountId || nextAccountId === defaultLedger)
        ) {
          const lSug = suggestLedgerForLineContext({
            flowType: flow.id,
            stockItem: item,
            description: updatedLine.description,
            accounts,
          });
          if (lSug && lSug.confidence >= 0.85) {
            nextAccountId = lSug.id;
          }
        }

        const lineLedger = nextAccountId
          ? (accountsById.get(nextAccountId) ?? null)
          : null;
        const ccBlockedByRule = isLineCostCentreNotApplicable({
          flowId: flow.id,
          account: lineLedger,
          stockItem: item,
        });

        let nextPcId = updatedLine.profitCentreId;
        let nextPcSource = updatedLine.profitCentreSource;
        let nextAllocs = updatedLine.costCentreAllocations;
        if (
          cpcContext?.enabled &&
          (itemChanged || itemCleared || godownChanged || ledgerChanged)
        ) {
          const lineGodown =
            (nextGodownId
              ? godowns.find((g) => g.id === nextGodownId)
              : null) ?? activeHeaderGodown;
          const cpcSug = suggestCpcForContext({
            flowType: flow.id,
            postingDate: date,
            costCentres: cpcContext.costCentres,
            profitCentres: cpcContext.profitCentres,
            party,
            godown: lineGodown,
            stockItem: item,
            stockGroup: group,
            ledger: lineLedger,
            lineDescription: updatedLine.description,
            documentDefaultCostCentreId: defaultCostCentreId,
            documentDefaultProfitCentreId: defaultProfitCentreId,
          });
          if (ccBlockedByRule || cpcSug.recommendedCostCentreNa) {
            nextAllocs = undefined;
          } else if (!touched.cc) {
            if (
              cpcSug.costCentre &&
              cpcSug.costCentre.confidence >= 0.88 &&
              (itemChanged || !nextAllocs || nextAllocs.length === 0)
            ) {
              nextAllocs = [
                {
                  costCentreId: cpcSug.costCentre.id,
                  shareBasis: "derived",
                  source: "rule",
                },
              ];
            } else if (
              defaultCostCentreId &&
              (!nextAllocs || nextAllocs.length === 0)
            ) {
              nextAllocs = [
                {
                  costCentreId: defaultCostCentreId,
                  shareBasis: "derived",
                  source: "default",
                },
              ];
            }
          }
          if (!touched.pc) {
            if (itemChanged) {
              if (
                cpcSug.profitCentre &&
                cpcSug.profitCentre.confidence >= 0.88
              ) {
                nextPcId = cpcSug.profitCentre.id;
                nextPcSource = "rule";
              } else if (defaultProfitCentreId) {
                nextPcId = defaultProfitCentreId;
                nextPcSource = "default";
              } else {
                nextPcId = null;
                nextPcSource = null;
              }
              if (cpcSug.profitCentre?.reason) {
                setCpcProvenanceLabel(cpcSug.profitCentre.reason);
              }
            } else if (itemCleared) {
              nextPcId = defaultProfitCentreId ?? null;
              nextPcSource = defaultProfitCentreId ? "default" : null;
            } else if (!nextPcId) {
              if (
                cpcSug.profitCentre &&
                cpcSug.profitCentre.confidence >= 0.88
              ) {
                nextPcId = cpcSug.profitCentre.id;
                nextPcSource = "rule";
              } else if (defaultProfitCentreId) {
                nextPcId = defaultProfitCentreId;
                nextPcSource = "default";
              }
            }
          }
        } else if (ccBlockedByRule) {
          nextAllocs = undefined;
        }

        const nextItcEligibility =
          itemChanged &&
          !updatedLine.itcEligibility &&
          (flow.id === "purchase" || flow.id === "purchase-return") &&
          item?.itemType === "service"
            ? ("input_services" as const)
            : updatedLine.itcEligibility;

        const nextTdsSection =
          itemChanged && !updatedLine.tdsSection && party?.defaultTdsSection
            ? party.defaultTdsSection
            : updatedLine.tdsSection;

        return {
          ...updatedLine,
          ...(nextGodownId !== undefined ? { godownId: nextGodownId } : {}),
          accountId: nextAccountId,
          ...(nextPcId !== undefined ? { profitCentreId: nextPcId } : {}),
          ...(nextPcSource !== undefined
            ? { profitCentreSource: nextPcSource }
            : {}),
          costCentreAllocations: nextAllocs,
          ...(itemChanged && item
            ? {
                hsnSac: updatedLine.hsnSac ?? item.hsnSac ?? null,
                gstRate: updatedLine.gstRate ?? item.gstRate ?? null,
                uomId: updatedLine.uomId ?? item.unitId ?? null,
                unitSymbol: updatedLine.unitSymbol ?? item.baseUnit ?? null,
                isServiceLine: item.itemType === "service" ? true : null,
              }
            : {}),
          ...(nextItcEligibility !== undefined
            ? { itcEligibility: nextItcEligibility }
            : {}),
          ...(nextTdsSection !== undefined
            ? { tdsSection: nextTdsSection }
            : {}),
        };
      });
      setItems(enriched);
      setSaveStatus("dirty");
    },
    [
      items,
      accountsById,
      stockItemsById,
      stockGroups,
      godowns,
      party,
      selectedGodownId,
      defaultLedger,
      flow.id,
      accounts,
      cpcContext,
      activeHeaderGodown,
      date,
      defaultCostCentreId,
      defaultProfitCentreId,
    ],
  );

  const handleSmartJournalChange = useCallback(
    (nextJournal: FlowSubmission["journal"]) => {
      const enriched = nextJournal.map((row, idx) => {
        const jKey = `journal-${idx}`;
        const prevRow = journal[idx];
        const touched = lineTouchedRef.current[jKey] ?? {};
        if (prevRow) {
          if (row.profitCentreId !== prevRow.profitCentreId) touched.pc = true;
          if (row.costCentreAllocations !== prevRow.costCentreAllocations) {
            touched.cc = true;
          }
          if (row.godownId !== prevRow.godownId) touched.godown = true;
          if (row.accountId !== prevRow.accountId) touched.ledger = true;
          lineTouchedRef.current[jKey] = touched;
        }
        const accChanged =
          row.accountId && row.accountId !== prevRow?.accountId;
        if (!accChanged || !cpcContext?.enabled) return row;

        const ledger = accounts.find((a) => a.id === row.accountId) ?? null;
        const sug = suggestCpcForContext({
          flowType: flow.id,
          postingDate: date,
          costCentres: cpcContext.costCentres,
          profitCentres: cpcContext.profitCentres,
          party,
          godown: activeHeaderGodown,
          ledger,
          documentDefaultCostCentreId: defaultCostCentreId,
          documentDefaultProfitCentreId: defaultProfitCentreId,
        });

        let nextAllocs = row.costCentreAllocations;
        let nextPcId = row.profitCentreId;
        if (
          ledger?.ccApplicability === "not_applicable" ||
          ledger?.ccApplicability === "excluded"
        ) {
          nextAllocs = undefined;
        } else if (
          !touched.cc &&
          (!nextAllocs || nextAllocs.length === 0) &&
          sug.costCentre &&
          sug.costCentre.confidence >= 0.88 &&
          !sug.recommendedCostCentreNa
        ) {
          nextAllocs = [
            { costCentreId: sug.costCentre.id, shareBasis: "derived" },
          ];
        }
        if (
          !touched.pc &&
          !nextPcId &&
          sug.profitCentre &&
          sug.profitCentre.confidence >= 0.88
        ) {
          nextPcId = sug.profitCentre.id;
        }
        return {
          ...row,
          ...(nextPcId !== undefined ? { profitCentreId: nextPcId } : {}),
          ...(nextAllocs !== undefined
            ? { costCentreAllocations: nextAllocs }
            : { costCentreAllocations: undefined }),
        };
      });
      setJournal(enriched);
      setSaveStatus("dirty");
    },
    [
      journal,
      cpcContext,
      accounts,
      flow.id,
      date,
      party,
      activeHeaderGodown,
      defaultCostCentreId,
      defaultProfitCentreId,
    ],
  );

  const applyBundlePatchToItemLine = useCallback(
    (
      line: FlowLine,
      bundle: ExtendedSmartLineBundleResult,
      respectTouched: boolean,
    ): { nextLine: FlowLine; changed: boolean } => {
      const touched = respectTouched
        ? (lineTouchedRef.current[line.key] ?? {})
        : {};
      let nextAccountId = line.accountId;
      let changed = false;

      if (
        (!nextAccountId || nextAccountId === defaultLedger) &&
        !touched.ledger &&
        bundle.suggestedLedger &&
        accountsById.has(bundle.suggestedLedger.id)
      ) {
        nextAccountId = bundle.suggestedLedger.id;
        changed = true;
      }

      const item = line.stockItemId
        ? (stockItemsById.get(line.stockItemId) ?? null)
        : null;
      const acct = accountsById.get(nextAccountId);
      const isNa =
        isLineCostCentreNotApplicable({
          flowId: flow.id,
          account: acct,
          stockItem: item,
        }) || Boolean(bundle.recommendedCostCentreNa);

      let nextGodownId = line.godownId;
      if (
        godowns.length > 0 &&
        item?.itemType !== "service" &&
        !nextGodownId &&
        !touched.godown &&
        bundle.suggestedGodown &&
        godowns.some((g) => g.id === bundle.suggestedGodown!.id)
      ) {
        nextGodownId = bundle.suggestedGodown.id;
        changed = true;
      }

      let nextPcId = line.profitCentreId;
      let nextPcSource = line.profitCentreSource;
      if (
        cpcContext?.settings?.trackProfitCentres !== false &&
        !nextPcId &&
        !touched.pc &&
        bundle.profitCentre
      ) {
        nextPcId = bundle.profitCentre.id;
        nextPcSource =
          bundle.profitCentre.source === "rule" ? "rule" : "suggestion";
        changed = true;
      }

      let nextAllocs = line.costCentreAllocations;
      const linePaise = decimalToPaise(lineAmount(line).toFixed(2));
      if (
        cpcContext?.settings?.trackCostCentres !== false &&
        !isNa &&
        (!nextAllocs || nextAllocs.length === 0) &&
        !touched.cc
      ) {
        if (
          bundle.suggestedSplitTemplate &&
          bundle.suggestedSplitTemplate.rows.length > 0 &&
          cpcContext?.settings?.allowMultiCentreSplits !== false
        ) {
          const tplAllocs = bundle.suggestedSplitTemplate.rows.map((r) => ({
            costCategoryId: bundle.suggestedSplitTemplate!.costCategoryId,
            costCentreId: r.costCentreId,
            costCentreName: r.costCentreName ?? null,
            percent: r.percent,
            shareBasis: "percent" as const,
            source: "suggestion" as const,
          }));
          nextAllocs =
            linePaise > 0
              ? rescaleFlowLineAllocations(tplAllocs, linePaise)
              : tplAllocs;
          changed = true;
        } else if (bundle.costCentre) {
          nextAllocs = [
            {
              costCentreId: bundle.costCentre.id,
              costCentreName: bundle.costCentre.name,
              amountPaise: linePaise,
              amount: paiseToRupees(linePaise),
              percent: "100.00",
              shareBasis: "derived",
              source:
                bundle.costCentre.source === "rule" ? "rule" : "suggestion",
            },
          ];
          changed = true;
        }
      }

      if (!changed) return { nextLine: line, changed: false };
      return {
        changed: true,
        nextLine: {
          ...line,
          accountId: nextAccountId,
          ...(nextGodownId !== undefined ? { godownId: nextGodownId } : {}),
          ...(nextPcId !== undefined ? { profitCentreId: nextPcId } : {}),
          ...(nextPcSource !== undefined
            ? { profitCentreSource: nextPcSource }
            : {}),
          costCentreAllocations: nextAllocs,
        },
      };
    },
    [
      accountsById,
      cpcContext?.settings?.allowMultiCentreSplits,
      cpcContext?.settings?.trackCostCentres,
      cpcContext?.settings?.trackProfitCentres,
      defaultLedger,
      flow.id,
      godowns,
      stockItemsById,
    ],
  );

  const handleAcceptLineSuggestion = useCallback(
    (lineKey: string, bundle: ExtendedSmartLineBundleResult) => {
      if (lineKey.startsWith("journal-")) {
        const idx = Number.parseInt(lineKey.slice("journal-".length), 10);
        if (!Number.isFinite(idx)) return;
        setJournal((prev) =>
          prev.map((row, rIdx) => {
            if (rIdx !== idx) return row;
            const linePaise = decimalToPaise(
              safeDecimal(row.debit).gt(0) ? row.debit : row.credit,
            );
            const nextPcId =
              row.profitCentreId ?? bundle.profitCentre?.id ?? null;
            const nextPcSource = row.profitCentreId
              ? row.profitCentreSource
              : bundle.profitCentre
                ? bundle.profitCentre.source === "rule"
                  ? "rule"
                  : "suggestion"
                : row.profitCentreSource;
            const nextAllocs =
              row.costCentreAllocations && row.costCentreAllocations.length > 0
                ? row.costCentreAllocations
                : !bundle.recommendedCostCentreNa && bundle.costCentre
                  ? [
                      {
                        costCentreId: bundle.costCentre.id,
                        costCentreName: bundle.costCentre.name,
                        amountPaise: linePaise,
                        amount: paiseToRupees(linePaise),
                        percent: "100.00",
                        shareBasis: "derived" as const,
                        source:
                          bundle.costCentre.source === "rule"
                            ? ("rule" as const)
                            : ("suggestion" as const),
                      },
                    ]
                  : row.costCentreAllocations;
            return {
              ...row,
              profitCentreId: nextPcId,
              profitCentreSource: nextPcSource,
              costCentreAllocations: nextAllocs,
            };
          }),
        );
      } else {
        setItems((prev) =>
          prev.map((line) => {
            if (line.key !== lineKey) return line;
            return applyBundlePatchToItemLine(line, bundle, false).nextLine;
          }),
        );
      }
      setDismissedLineSuggestionKeys((prev) => ({ ...prev, [lineKey]: true }));
      setSaveStatus("dirty");
    },
    [applyBundlePatchToItemLine],
  );

  const handleAcceptAndRememberLineRule = useCallback(
    async (lineKey: string, bundle: ExtendedSmartLineBundleResult) => {
      handleAcceptLineSuggestion(lineKey, bundle);

      let accountId: string | null = bundle.suggestedLedger?.id ?? null;
      let stockItemId: string | null = null;
      let stockGroupId: string | null = null;
      let costCentreId: string | null = bundle.recommendedCostCentreNa
        ? null
        : (bundle.costCentre?.id ?? null);
      let profitCentreId: string | null = bundle.profitCentre?.id ?? null;
      let descLabel = "";

      if (lineKey.startsWith("journal-")) {
        const idx = Number.parseInt(lineKey.slice("journal-".length), 10);
        const row = Number.isFinite(idx) ? journal[idx] : undefined;
        if (row) {
          accountId = accountId ?? (row.accountId || null);
          costCentreId =
            costCentreId ??
            row.costCentreAllocations?.[0]?.costCentreId ??
            null;
          profitCentreId = profitCentreId ?? row.profitCentreId ?? null;
          descLabel =
            row.narration?.trim() ||
            accountsById.get(row.accountId)?.name ||
            "";
        }
      } else {
        const line = items.find((l) => l.key === lineKey);
        if (line) {
          accountId = accountId ?? (line.accountId || null);
          stockItemId = line.stockItemId ?? null;
          const sItem = stockItemId
            ? (stockItemsById.get(stockItemId) ?? null)
            : null;
          stockGroupId = sItem?.stockGroupId ?? null;
          costCentreId =
            costCentreId ??
            line.costCentreAllocations?.[0]?.costCentreId ??
            null;
          profitCentreId = profitCentreId ?? line.profitCentreId ?? null;
          descLabel = line.description?.trim() || sItem?.name || "";
        }
      }

      if (!costCentreId && !profitCentreId) return;

      const ruleNameParts = [
        flow.label,
        party?.name,
        descLabel ? descLabel.slice(0, 32) : null,
      ].filter(Boolean);
      const res = await saveLearnedCpcRuleAction({
        ruleName: ruleNameParts.join(" · ") || `${flow.label} rule`,
        voucherType: flow.id,
        accountId: toUuidOrNull(accountId),
        partyAccountId: toUuidOrNull(partyAccountId),
        stockItemId: toUuidOrNull(stockItemId),
        stockGroupId: toUuidOrNull(stockGroupId),
        costCentreId: toUuidOrNull(costCentreId),
        profitCentreId: toUuidOrNull(profitCentreId),
      });
      if (res.ok) {
        toastManager.add({
          title: "Saved rule for future vouchers (Tier 0)",
          type: "success",
        });
      } else {
        toastManager.add({
          title: res.error,
          type: "error",
        });
      }
    },
    [
      accountsById,
      flow.id,
      flow.label,
      handleAcceptLineSuggestion,
      items,
      journal,
      party?.name,
      partyAccountId,
      stockItemsById,
    ],
  );

  const handleDismissLineSuggestion = useCallback((lineKey: string) => {
    setDismissedLineSuggestionKeys((prev) => ({ ...prev, [lineKey]: true }));
  }, []);

  const handleSmartFillUnassigned = useCallback(async () => {
    if (!cpcContext?.enabled || smartFillInFlightRef.current) return;

    const trackPc = cpcContext.settings?.trackProfitCentres !== false;
    const trackCc = cpcContext.settings?.trackCostCentres !== false;

    const targetPayloadLines = flow.hasItems
      ? items
          .slice(0, 50)
          .filter((line) => {
            const hasContent =
              Boolean(line.stockItemId) ||
              line.description.trim().length > 0 ||
              safeDecimal(line.rate).gt(0) ||
              (line.accountId && line.accountId !== defaultLedger);
            if (!hasContent) return false;
            const item = line.stockItemId
              ? (stockItemsById.get(line.stockItemId) ?? null)
              : null;
            const acct = accountsById.get(line.accountId);
            const isNa = isLineCostCentreNotApplicable({
              flowId: flow.id,
              account: acct,
              stockItem: item,
            });
            const missingPc = trackPc && !line.profitCentreId;
            const missingCc =
              trackCc &&
              !isNa &&
              (!line.costCentreAllocations ||
                line.costCentreAllocations.length === 0);
            const missingLedger =
              !line.accountId || line.accountId === defaultLedger;
            const missingGodown =
              godowns.length > 0 &&
              item?.itemType !== "service" &&
              !line.godownId &&
              !selectedGodownId;
            return missingPc || missingCc || missingLedger || missingGodown;
          })
          .map((line) => ({
            lineKey: line.key,
            accountId: toUuidOrNull(line.accountId),
            stockItemId: toUuidOrNull(line.stockItemId),
            godownId: toUuidOrNull(line.godownId ?? selectedGodownId),
            description: line.description.trim().slice(0, 300) || null,
            amountPaise: decimalToPaise(lineAmount(line).toFixed(2)),
            selectedCostCentreId: toUuidOrNull(
              line.costCentreAllocations?.[0]?.costCentreId,
            ),
            selectedProfitCentreId: toUuidOrNull(line.profitCentreId),
          }))
      : flow.id === "adjustment"
        ? journal
            .slice(0, 50)
            .map((row, idx) => ({ row, lineKey: `journal-${idx}` }))
            .filter(({ row }) => {
              const hasContent =
                Boolean(row.accountId) ||
                Boolean(row.narration?.trim()) ||
                safeDecimal(row.debit).gt(0) ||
                safeDecimal(row.credit).gt(0);
              if (!hasContent) return false;
              const acct = accountsById.get(row.accountId);
              const isNa =
                acct?.ccApplicability === "not_applicable" ||
                acct?.ccApplicability === "excluded";
              const missingPc = trackPc && !row.profitCentreId;
              const missingCc =
                trackCc &&
                !isNa &&
                (!row.costCentreAllocations ||
                  row.costCentreAllocations.length === 0);
              return missingPc || missingCc;
            })
            .map(({ row, lineKey }) => ({
              lineKey,
              accountId: toUuidOrNull(row.accountId),
              stockItemId: null,
              godownId: toUuidOrNull(row.godownId ?? selectedGodownId),
              description:
                (row.narration?.trim() || narration.trim() || "").slice(
                  0,
                  300,
                ) || null,
              amountPaise: decimalToPaise(
                safeDecimal(row.debit).gt(0) ? row.debit : row.credit,
              ),
              selectedCostCentreId: toUuidOrNull(
                row.costCentreAllocations?.[0]?.costCentreId,
              ),
              selectedProfitCentreId: toUuidOrNull(row.profitCentreId),
            }))
        : [];

    if (targetPayloadLines.length === 0) {
      toastManager.add({
        title: "All lines already have Cost, Profit & Ledger assigned.",
        type: "info",
      });
      return;
    }

    smartFillInFlightRef.current = true;
    setSmartFillLoading(true);
    try {
      const res = await fetch("/api/cpc/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          postingDate: date,
          flowId: flow.id,
          partyAccountId: toUuidOrNull(partyAccountId),
          godownId: toUuidOrNull(selectedGodownId),
          documentDefaultCostCentreId: toUuidOrNull(defaultCostCentreId),
          documentDefaultProfitCentreId: toUuidOrNull(defaultProfitCentreId),
          allowAiFallback: true,
          lines: targetPayloadLines,
        }),
      });
      if (!res.ok) {
        toastManager.add({
          title: "Could not fetch suggestions right now.",
          type: "error",
        });
        return;
      }
      const json = (await res.json()) as {
        ok?: boolean;
        data?: {
          enabled: boolean;
          lines: ExtendedSmartLineBundleResult[];
          aiUsed: boolean;
        };
      };
      if (!json.ok || !json.data?.enabled) return;

      const byKey = new Map<string, ExtendedSmartLineBundleResult>();
      for (const b of json.data.lines ?? []) {
        byKey.set(b.lineKey, b);
      }
      setSmartLineBundlesByKey((prev) => {
        const merged = { ...prev };
        for (const [k, v] of byKey.entries()) {
          merged[k] = v;
        }
        return merged;
      });

      let filledCount = 0;
      if (flow.hasItems) {
        setItems((prev) =>
          prev.map((line) => {
            const bundle = byKey.get(line.key);
            if (!bundle) return line;
            const resLine = applyBundlePatchToItemLine(line, bundle, true);
            if (resLine.changed) filledCount++;
            return resLine.nextLine;
          }),
        );
      } else if (flow.id === "adjustment") {
        setJournal((prev) =>
          prev.map((row, idx) => {
            const jKey = `journal-${idx}`;
            const bundle = byKey.get(jKey);
            if (!bundle) return row;
            const touched = lineTouchedRef.current[jKey] ?? {};
            const linePaise = decimalToPaise(
              safeDecimal(row.debit).gt(0) ? row.debit : row.credit,
            );
            let changed = false;
            let nextPcId = row.profitCentreId;
            let nextPcSource = row.profitCentreSource;
            if (trackPc && !nextPcId && !touched.pc && bundle.profitCentre) {
              nextPcId = bundle.profitCentre.id;
              nextPcSource =
                bundle.profitCentre.source === "rule" ? "rule" : "suggestion";
              changed = true;
            }
            let nextAllocs = row.costCentreAllocations;
            if (
              trackCc &&
              !bundle.recommendedCostCentreNa &&
              (!nextAllocs || nextAllocs.length === 0) &&
              !touched.cc &&
              bundle.costCentre
            ) {
              nextAllocs = [
                {
                  costCentreId: bundle.costCentre.id,
                  costCentreName: bundle.costCentre.name,
                  amountPaise: linePaise,
                  amount: paiseToRupees(linePaise),
                  percent: "100.00",
                  shareBasis: "derived",
                  source:
                    bundle.costCentre.source === "rule" ? "rule" : "suggestion",
                },
              ];
              changed = true;
            }
            if (!changed) return row;
            filledCount++;
            return {
              ...row,
              profitCentreId: nextPcId,
              profitCentreSource: nextPcSource,
              costCentreAllocations: nextAllocs,
            };
          }),
        );
      }

      if (filledCount > 0) {
        setSaveStatus("dirty");
        toastManager.add({
          title: json.data.aiUsed
            ? `Smart-filled ${filledCount} line${filledCount === 1 ? "" : "s"} using rules + AI`
            : `Smart-filled ${filledCount} line${filledCount === 1 ? "" : "s"} from Tier 0–2 rules (₹0 AI)`,
          type: "success",
        });
      } else {
        toastManager.add({
          title: "No additional unassigned matches found.",
          type: "info",
        });
      }
    } finally {
      smartFillInFlightRef.current = false;
      setSmartFillLoading(false);
    }
  }, [
    accountsById,
    applyBundlePatchToItemLine,
    cpcContext?.enabled,
    cpcContext?.settings?.trackCostCentres,
    cpcContext?.settings?.trackProfitCentres,
    date,
    defaultCostCentreId,
    defaultLedger,
    defaultProfitCentreId,
    flow.hasItems,
    flow.id,
    godowns.length,
    items,
    journal,
    narration,
    partyAccountId,
    selectedGodownId,
    stockItemsById,
  ]);
  const computedDueDate =
    dueDateOverride ?? dueDateFrom(date, paymentTermsDays) ?? date;
  const supportsImmediateSettlement =
    flow.id === "sale" || flow.id === "purchase";
  const settlementLabel =
    flow.id === "purchase" ? "Payment paid now" : "Payment received now";

  const handleSelectParty = useCallback(
    (accountId: string) => {
      if (accountId !== partyAccountId) {
        setProcurementLink(null);
        setOverrideReason("");
        setThreeWayRequiresOverride(false);
      }
      setPartyAccountId(accountId);
      setAiFilledFields((prev) => ({
        ...prev,
        party: false,
      }));
      if (accountId === "walk-in" || accountId === "owner") {
        setPlaceOfSupplyStateCode(companyProfile.stateCode ?? "27");
        setSupplyCategory("B2CS");
        setPaymentTermsDays(0);
        setDueDateOverride(null);
      } else {
        const chosen = allParties.find((p) => p.id === accountId) ?? null;
        if (chosen) {
          if (flow.party !== "supplier" && chosen.stateCode) {
            setPlaceOfSupplyStateCode(chosen.stateCode);
          } else if (flow.party === "supplier" && companyProfile.stateCode) {
            setPlaceOfSupplyStateCode(companyProfile.stateCode);
          }
          setSupplyCategory(chosen.gstin ? "B2B" : "B2CS");
          setPaymentTermsDays(chosen.creditPeriodDays ?? 30);
          setDueDateOverride(null);
          if (chosen.defaultSalesperson) {
            setSalesperson(chosen.defaultSalesperson);
          }
          if (chosen.defaultTdsSection && !tdsSectionCode) {
            setTdsSectionCode(chosen.defaultTdsSection);
          }
          let resolvedPartyGodownId: string | null = null;
          if (
            chosen.defaultGodownId &&
            !userTouchedGodownRef.current &&
            godowns.some((g) => g.id === chosen.defaultGodownId)
          ) {
            resolvedPartyGodownId = chosen.defaultGodownId;
            setSelectedGodownId(chosen.defaultGodownId);
          }
          let resolvedPartyPcId: string | null = null;
          let resolvedPartyCcId: string | null = null;
          if (cpcContext?.enabled) {
            const pcDefault =
              chosen.defaultProfitCentreId ?? chosen.groupDefaultProfitCentreId;
            if (pcDefault && !userTouchedHeaderPcRef.current) {
              resolvedPartyPcId = pcDefault;
              setDefaultProfitCentreId(pcDefault);
              setCpcProvenanceLabel(`From ${chosen.name} default`);
            }
            const ccDefault =
              chosen.defaultCostCentreId ?? chosen.groupDefaultCostCentreId;
            if (
              ccDefault &&
              !userTouchedHeaderCcRef.current &&
              flow.id !== "purchase" &&
              flow.id !== "purchase-return"
            ) {
              resolvedPartyCcId = ccDefault;
              setDefaultCostCentreId(ccDefault);
              setCpcProvenanceLabel(`From ${chosen.name} default`);
            }
          }
          if (resolvedPartyGodownId || resolvedPartyPcId || resolvedPartyCcId) {
            setItems((prev) =>
              prev.map((line) => {
                const t = lineTouchedRef.current[line.key] ?? {};
                const acct = accountsById.get(line.accountId);
                const sItem = line.stockItemId
                  ? (stockItemsById.get(line.stockItemId) ?? null)
                  : null;
                const ccBlocked = isLineCostCentreNotApplicable({
                  flowId: flow.id,
                  account: acct,
                  stockItem: sItem,
                });
                const canUpdatePc =
                  Boolean(resolvedPartyPcId) &&
                  !t.pc &&
                  (!line.profitCentreId ||
                    line.profitCentreSource === "default" ||
                    line.profitCentreSource === "suggestion");
                const canUpdateCc =
                  Boolean(resolvedPartyCcId) &&
                  !t.cc &&
                  !ccBlocked &&
                  (!line.costCentreAllocations ||
                    line.costCentreAllocations.length === 0 ||
                    line.costCentreAllocations.every(
                      (a) =>
                        a.source === "default" || a.source === "suggestion",
                    ));
                return {
                  ...line,
                  ...(resolvedPartyGodownId &&
                  !t.godown &&
                  !line.godownId &&
                  !line.godownOverridden
                    ? { godownId: resolvedPartyGodownId }
                    : {}),
                  ...(canUpdatePc
                    ? {
                        profitCentreId: resolvedPartyPcId,
                        profitCentreSource: "default" as const,
                      }
                    : {}),
                  ...(canUpdateCc
                    ? {
                        costCentreAllocations: [
                          {
                            costCentreId: resolvedPartyCcId!,
                            shareBasis: "derived" as const,
                            source: "default" as const,
                          },
                        ],
                      }
                    : {}),
                };
              }),
            );
          }
        }
      }
      if (supportsImmediateSettlement) {
        const isWalkIn =
          accountId === "walk-in" ||
          allParties.find((p) => p.id === accountId)?.name ===
            "Walk-in / Cash Customer";
        if (isWalkIn) {
          setSettlementMode("paid_full");
          setSettlementUserTouched(false);
        } else if (!settlementUserTouched) {
          setSettlementMode("on_credit");
        }
      }
      setSaveStatus("dirty");
    },
    [
      accountsById,
      allParties,
      companyProfile.stateCode,
      cpcContext?.enabled,
      flow.id,
      flow.party,
      godowns,
      partyAccountId,
      settlementUserTouched,
      stockItemsById,
      supportsImmediateSettlement,
      tdsSectionCode,
    ],
  );

  const handleApplyImportedProcurement = useCallback(
    (payload: ImportedProcurementPayload) => {
      ensureMoneyDecimalConfig();
      if (payload.supplierAccountId) {
        setPartyAccountId(payload.supplierAccountId);
        const chosen = allParties.find(
          (p) => p.id === payload.supplierAccountId,
        );
        if (chosen) {
          if (flow.party !== "supplier" && chosen.stateCode) {
            setPlaceOfSupplyStateCode(chosen.stateCode);
          } else if (flow.party === "supplier" && companyProfile.stateCode) {
            setPlaceOfSupplyStateCode(companyProfile.stateCode);
          }
          setSupplyCategory(chosen.gstin ? "B2B" : "B2CS");
          setPaymentTermsDays(chosen.creditPeriodDays ?? 30);
          setDueDateOverride(null);
        }
      }
      if (payload.internalOrderId) {
        setInternalOrderId(payload.internalOrderId);
      }

      const acctById = new Map(accounts.map((a) => [a.id, a]));
      const nextMeta: Record<string, LineExtraMeta> = {};
      const lineOverrides: NonNullable<
        typeof cpcConflictPrompt
      >["lineOverrides"] = [];
      const nextItems: FlowLine[] = payload.lines.map((l, idx) => {
        const lineKey = `imp-${idx + 1}`;
        const extLine = l as typeof l & {
          itcEligibility?: FlowLine["itcEligibility"];
          tdsSection?: string | null;
          tdsRate?: string | null;
        };
        const prevMatch =
          (l.stockItemId
            ? items.find((it) => it.stockItemId === l.stockItemId)
            : undefined) ?? items[idx];
        const prevTouched = prevMatch
          ? lineTouchedRef.current[prevMatch.key]
          : undefined;
        if (prevTouched) {
          lineTouchedRef.current[lineKey] = { ...prevTouched };
        }

        const parsedRate = D(l.gstRate || "0");
        const matchedTax = taxRates.find((r) =>
          D(r.rate || "0")
            .minus(parsedRate)
            .abs()
            .lt("0.01"),
        );
        const masterItem = l.stockItemId
          ? stockItems.find((s) => s.id === l.stockItemId)
          : undefined;
        const rawImportedLedgerId =
          masterItem?.expenseAccountId || l.expenseAccountId || defaultLedger;
        const rawImportedAcct = acctById.get(rawImportedLedgerId);
        const importedLedgerId =
          rawImportedAcct && !isImportPurchaseLedger(rawImportedAcct)
            ? rawImportedAcct.id
            : defaultLedger;
        const resolvedLineLedgerId =
          prevTouched?.ledger && prevMatch?.accountId
            ? prevMatch.accountId
            : importedLedgerId;
        const lineAcct = acctById.get(resolvedLineLedgerId);
        const isResaleStockLine =
          (l.itemType ?? masterItem?.itemType) !== "service" &&
          (l.ccApplicability === "not_applicable" ||
            l.ccApplicability === "excluded" ||
            lineAcct?.ccApplicability === "not_applicable" ||
            lineAcct?.ccApplicability === "excluded" ||
            lineAcct?.reservedKey === "purchase_accounts");

        nextMeta[lineKey] = {
          hsnSac: (l.hsnSac ?? masterItem?.hsnSac ?? "").trim(),
          unit: (l.unitSymbol ?? masterItem?.baseUnit ?? "Nos").trim() || "Nos",
          discountMode: "amount",
          discountPercent: "",
        };
        const rawAllocs = Array.isArray(l.allocationsJson)
          ? (
              l.allocationsJson as Array<{
                costCategoryId?: string | null;
                costCentreId?: string | null;
                amountPaise?: number | null;
                amount?: string | null;
                percent?: string | number | null;
                shareBasis?: "amount" | "percent" | "equal" | "derived";
              }>
            )
              .filter(
                (a) =>
                  a && typeof a.costCentreId === "string" && a.costCentreId,
              )
              .map((a) => ({
                costCategoryId: a.costCategoryId ?? null,
                costCentreId: a.costCentreId as string,
                amountPaise: a.amountPaise ?? null,
                amount: a.amount ?? null,
                percent: a.percent ?? null,
                shareBasis: a.shareBasis ?? "derived",
              }))
          : [];
        const baseAllocs =
          rawAllocs.length > 0
            ? rawAllocs
            : l.costCentreId
              ? [
                  {
                    costCentreId: l.costCentreId,
                    shareBasis: "derived" as const,
                  },
                ]
              : undefined;
        const lineNet = D(l.quantity || "0")
          .times(D(l.rate || "0"))
          .minus(D(l.discount || "0"));
        const lineNetPaise = parseInt(
          roundTo((lineNet.gt(0) ? lineNet : D(0)).times(100), 0).toString(),
          10,
        );
        const guardedAllocs = isResaleStockLine
          ? undefined
          : baseAllocs && lineNetPaise > 0
            ? rescaleFlowLineAllocations(baseAllocs, lineNetPaise)
            : baseAllocs;
        const importedPcId = l.profitCentreId ?? payload.profitCentreId ?? null;
        const importedGodownId = l.godownId ?? null;

        const keepManualPc = Boolean(
          prevTouched?.pc && prevMatch?.profitCentreId,
        );
        const keepManualCc = Boolean(
          prevTouched?.cc && prevMatch?.costCentreAllocations?.length,
        );
        const keepManualGodown = Boolean(
          prevTouched?.godown && prevMatch?.godownId,
        );
        const keepManualLedger = Boolean(
          prevTouched?.ledger && prevMatch?.accountId,
        );

        if (
          (keepManualPc &&
            importedPcId &&
            importedPcId !== prevMatch?.profitCentreId) ||
          (keepManualCc && guardedAllocs && guardedAllocs.length > 0) ||
          (keepManualGodown &&
            importedGodownId &&
            importedGodownId !== prevMatch?.godownId) ||
          (keepManualLedger && importedLedgerId !== prevMatch?.accountId)
        ) {
          lineOverrides.push({
            lineKey,
            profitCentreId: importedPcId,
            costCentreAllocations: guardedAllocs,
            godownId: importedGodownId,
            accountId: importedLedgerId,
          });
        }

        const finalPcId = keepManualPc
          ? prevMatch!.profitCentreId!
          : importedPcId;
        const finalAllocs = keepManualCc
          ? lineNetPaise > 0
            ? rescaleFlowLineAllocations(
                prevMatch!.costCentreAllocations,
                lineNetPaise,
              )
            : prevMatch!.costCentreAllocations
          : guardedAllocs;
        const finalGodownId = keepManualGodown
          ? prevMatch!.godownId!
          : importedGodownId;

        return {
          ...emptyLine(resolvedLineLedgerId, lineKey),
          description: l.itemName,
          stockItemId: l.stockItemId,
          taxRateId: matchedTax?.id ?? null,
          quantity: l.quantity,
          rate: l.rate,
          discount: l.discount,
          accountId: resolvedLineLedgerId,
          batchName: l.batchName ?? null,
          manufacturingDate:
            (l as { manufacturingDate?: string | null }).manufacturingDate ??
            null,
          expiryDate: l.expiryDate ?? null,
          godownId: finalGodownId,
          godownOverridden: Boolean(
            finalGodownId && finalGodownId !== selectedGodownId,
          ),
          profitCentreId: finalPcId,
          profitCentreSource: finalPcId
            ? keepManualPc
              ? (prevMatch?.profitCentreSource ?? "user")
              : "default"
            : null,
          costCentreAllocations: finalAllocs,
          internalOrderId: l.internalOrderId ?? payload.internalOrderId ?? null,
          itcEligibility: extLine.itcEligibility ?? null,
          tdsSection: extLine.tdsSection ?? null,
          tdsRate: extLine.tdsRate ?? null,
          sourceOrderLineId: l.purchaseOrderLineId ?? null,
          sourceGrnLineId: l.grnLineId ?? null,
        };
      });

      const hasExpenseLine = nextItems.some((it) =>
        Boolean(
          it.costCentreAllocations && it.costCentreAllocations.length > 0,
        ),
      );
      const srcLabel = payload.sourceLabel || "PO / GRN";
      setCpcProvenanceLabel(`Carried from ${srcLabel}`);

      const conflictCc =
        hasExpenseLine &&
        payload.costCentreId &&
        userTouchedHeaderCcRef.current &&
        defaultCostCentreId &&
        defaultCostCentreId !== payload.costCentreId
          ? payload.costCentreId
          : null;
      const conflictPc =
        payload.profitCentreId &&
        userTouchedHeaderPcRef.current &&
        defaultProfitCentreId &&
        defaultProfitCentreId !== payload.profitCentreId
          ? payload.profitCentreId
          : null;

      if (conflictCc || conflictPc || lineOverrides.length > 0) {
        const ccName = conflictCc
          ? (cpcContext?.costCentres.find((c) => c.id === conflictCc)?.name ??
            null)
          : null;
        const pcName = conflictPc
          ? (cpcContext?.profitCentres.find((p) => p.id === conflictPc)?.name ??
            null)
          : null;
        setCpcConflictPrompt({
          sourceLabel: srcLabel,
          costCentreId: conflictCc,
          costCentreName: ccName,
          profitCentreId: conflictPc,
          profitCentreName: pcName,
          ...(lineOverrides.length > 0 ? { lineOverrides } : {}),
        });
      } else {
        setCpcConflictPrompt(null);
      }

      if (
        hasExpenseLine &&
        payload.costCentreId &&
        !userTouchedHeaderCcRef.current
      ) {
        setDefaultCostCentreId((prev) => prev ?? payload.costCentreId ?? null);
      }
      if (payload.profitCentreId && !userTouchedHeaderPcRef.current) {
        setDefaultProfitCentreId(
          (prev) => prev ?? payload.profitCentreId ?? null,
        );
      }

      const hasImportedLineCpc = nextItems.some(
        (it) =>
          Boolean(it.profitCentreId) ||
          (Array.isArray(it.costCentreAllocations) &&
            it.costCentreAllocations.length > 0),
      );
      if (hasImportedLineCpc) {
        setSplitByLine(true);
      }
      setItems(nextItems);
      setLineMeta((prev) => ({ ...prev, ...nextMeta }));
      setProcurementLink({
        purchaseOrderId: payload.purchaseOrderId,
        grnIds: payload.grnIds,
        overrideReason: null,
        lines: payload.lines.map((l, idx) => ({
          itemKey: `imp-${idx + 1}`,
          stockItemId: l.stockItemId,
          itemName: l.itemName,
          purchaseOrderLineId: l.purchaseOrderLineId,
          grnLineId: l.grnLineId,
          billedQty: l.quantity,
          billedRate: l.rate,
        })),
      });
      setSaveStatus("dirty");
    },
    [
      accounts,
      allParties,
      companyProfile.stateCode,
      cpcContext?.costCentres,
      cpcContext?.profitCentres,
      defaultCostCentreId,
      defaultLedger,
      defaultProfitCentreId,
      flow.party,
      items,
      stockItems,
      taxRates,
      selectedGodownId,
    ],
  );

  const handleApplyImportedSalesSources = useCallback(
    (payload: ImportedSalesSourcePayload) => {
      ensureMoneyDecimalConfig();
      if (payload.customerAccountId) {
        setPartyAccountId(payload.customerAccountId);
        const chosen = allParties.find(
          (p) => p.id === payload.customerAccountId,
        );
        if (chosen) {
          if (chosen.stateCode) {
            setPlaceOfSupplyStateCode(chosen.stateCode);
          }
          setSupplyCategory(chosen.gstin ? "B2B" : "B2CS");
          setPaymentTermsDays(
            payload.creditDays ?? chosen.creditPeriodDays ?? 30,
          );
          setDueDateOverride(null);
        }
      }
      if (payload.placeOfSupply) {
        const match = payload.placeOfSupply.match(/\b(\d{2})\b/);
        if (match?.[1]) setPlaceOfSupplyStateCode(match[1]);
      }
      if (payload.salesperson) {
        setSalesperson(payload.salesperson);
      }
      if (payload.internalOrderId) {
        setInternalOrderId(payload.internalOrderId);
      }
      setSalesOrderId(payload.salesOrderId);
      setDeliveryNoteId(payload.deliveryNoteId);
      setSalesSourceLabel(payload.sourceLabel);
      setCpcProvenanceLabel(`Carried from ${payload.sourceLabel}`);

      const conflictCc =
        payload.costCentreId &&
        userTouchedHeaderCcRef.current &&
        defaultCostCentreId &&
        defaultCostCentreId !== payload.costCentreId
          ? payload.costCentreId
          : null;
      const conflictPc =
        payload.profitCentreId &&
        userTouchedHeaderPcRef.current &&
        defaultProfitCentreId &&
        defaultProfitCentreId !== payload.profitCentreId
          ? payload.profitCentreId
          : null;

      if (conflictCc || conflictPc) {
        const ccName = conflictCc
          ? (cpcContext?.costCentres.find((c) => c.id === conflictCc)?.name ??
            null)
          : null;
        const pcName = conflictPc
          ? (cpcContext?.profitCentres.find((p) => p.id === conflictPc)?.name ??
            null)
          : null;
        setCpcConflictPrompt({
          sourceLabel: payload.sourceLabel,
          costCentreId: conflictCc,
          costCentreName: ccName,
          profitCentreId: conflictPc,
          profitCentreName: pcName,
        });
      } else {
        setCpcConflictPrompt(null);
      }

      if (payload.costCentreId && !userTouchedHeaderCcRef.current) {
        setDefaultCostCentreId((prev) => prev ?? payload.costCentreId ?? null);
      }
      if (payload.profitCentreId && !userTouchedHeaderPcRef.current) {
        setDefaultProfitCentreId(
          (prev) => prev ?? payload.profitCentreId ?? null,
        );
      }

      const salesLineOverrides: NonNullable<
        typeof cpcConflictPrompt
      >["lineOverrides"] = [];
      const nextMeta: Record<string, LineExtraMeta> = {};
      const nextItems: FlowLine[] = payload.lines.map((l, idx) => {
        const lineKey = `imp-so-${idx + 1}`;
        const extLine = l as typeof l & {
          itcEligibility?: FlowLine["itcEligibility"];
          tdsSection?: string | null;
          tdsRate?: string | null;
        };
        const prevMatch =
          (l.stockItemId
            ? items.find((it) => it.stockItemId === l.stockItemId)
            : undefined) ?? items[idx];
        const prevTouched = prevMatch
          ? lineTouchedRef.current[prevMatch.key]
          : undefined;
        if (prevTouched) {
          lineTouchedRef.current[lineKey] = { ...prevTouched };
        }

        const parsedRate = D(l.gstRate || "0");
        const matchedTax = taxRates.find((r) =>
          D(r.rate || "0")
            .minus(parsedRate)
            .abs()
            .lt("0.01"),
        );
        const masterItem = l.stockItemId
          ? stockItems.find((s) => s.id === l.stockItemId)
          : undefined;
        const importedLedgerId = masterItem?.incomeAccountId || defaultLedger;
        const resolvedLedgerId =
          prevTouched?.ledger && prevMatch?.accountId
            ? prevMatch.accountId
            : importedLedgerId;
        nextMeta[lineKey] = {
          hsnSac: (l.hsnSac ?? masterItem?.hsnSac ?? "").trim(),
          unit: (l.unitSymbol ?? masterItem?.baseUnit ?? "Nos").trim() || "Nos",
          discountMode: "amount",
          discountPercent: "",
        };

        const qtyDec = D(l.remainingBillableQty || "0");
        const rateDec = D(l.rate || "0");
        const discPct = D(l.discountPct || "0").div(100);
        const gross = qtyDec.times(rateDec);
        const discAmt = D(roundTo(gross.times(discPct), 2));
        const netDec = gross.minus(discAmt);
        const netPaise = parseInt(
          roundTo((netDec.gt(0) ? netDec : D(0)).times(100), 0).toString(),
          10,
        );

        const rawAllocs = Array.isArray(l.allocationsJson)
          ? (
              l.allocationsJson as Array<{
                costCategoryId?: string | null;
                costCentreId?: string | null;
                amountPaise?: number | null;
                amount?: string | null;
                percent?: string | number | null;
                shareBasis?: "amount" | "percent" | "equal" | "derived";
              }>
            )
              .filter(
                (a) =>
                  a && typeof a.costCentreId === "string" && a.costCentreId,
              )
              .map((a) => ({
                costCategoryId: a.costCategoryId ?? null,
                costCentreId: a.costCentreId as string,
                amountPaise: a.amountPaise ?? null,
                amount: a.amount ?? null,
                percent: a.percent ?? null,
                shareBasis: a.shareBasis ?? "derived",
              }))
          : [];
        const baseAllocs =
          rawAllocs.length > 0
            ? rawAllocs
            : l.costCentreId
              ? [
                  {
                    costCentreId: l.costCentreId,
                    shareBasis: "derived" as const,
                  },
                ]
              : undefined;
        const ccBlocked = isLineCostCentreNotApplicable({
          flowId: flow.id,
          account: accountsById.get(resolvedLedgerId),
          stockItem: masterItem ?? null,
        });
        const scaledAllocs = ccBlocked
          ? undefined
          : baseAllocs && netPaise > 0
            ? rescaleFlowLineAllocations(baseAllocs, netPaise)
            : baseAllocs;

        const importedPcId = l.profitCentreId ?? payload.profitCentreId ?? null;
        const importedGodownId = l.godownId ?? null;
        const keepManualPc = Boolean(
          prevTouched?.pc && prevMatch?.profitCentreId,
        );
        const keepManualCc = Boolean(
          prevTouched?.cc && prevMatch?.costCentreAllocations?.length,
        );
        const keepManualGodown = Boolean(
          prevTouched?.godown && prevMatch?.godownId,
        );
        const keepManualLedger = Boolean(
          prevTouched?.ledger && prevMatch?.accountId,
        );

        if (
          (keepManualPc &&
            importedPcId &&
            importedPcId !== prevMatch?.profitCentreId) ||
          (keepManualCc && scaledAllocs && scaledAllocs.length > 0) ||
          (keepManualGodown &&
            importedGodownId &&
            importedGodownId !== prevMatch?.godownId) ||
          (keepManualLedger && importedLedgerId !== prevMatch?.accountId)
        ) {
          salesLineOverrides.push({
            lineKey,
            profitCentreId: importedPcId,
            costCentreAllocations: scaledAllocs,
            godownId: importedGodownId,
            accountId: importedLedgerId,
          });
        }

        const finalPcId = keepManualPc
          ? prevMatch!.profitCentreId!
          : importedPcId;
        const finalAllocs = keepManualCc
          ? netPaise > 0
            ? rescaleFlowLineAllocations(
                prevMatch!.costCentreAllocations,
                netPaise,
              )
            : prevMatch!.costCentreAllocations
          : scaledAllocs;
        const finalGodownId = keepManualGodown
          ? prevMatch!.godownId!
          : importedGodownId;

        return {
          ...emptyLine(resolvedLedgerId, lineKey),
          description: l.itemName,
          stockItemId: l.stockItemId,
          taxRateId: matchedTax?.id ?? null,
          quantity: l.remainingBillableQty,
          rate: formatMoney(rateDec),
          discount: formatMoney(discAmt),
          accountId: resolvedLedgerId,
          godownId: finalGodownId,
          godownOverridden: Boolean(
            finalGodownId && finalGodownId !== selectedGodownId,
          ),
          profitCentreId: finalPcId,
          profitCentreSource: finalPcId
            ? keepManualPc
              ? (prevMatch?.profitCentreSource ?? "user")
              : "default"
            : null,
          costCentreAllocations: finalAllocs,
          internalOrderId: l.internalOrderId ?? payload.internalOrderId ?? null,
          itcEligibility: extLine.itcEligibility ?? null,
          tdsSection: extLine.tdsSection ?? null,
          tdsRate: extLine.tdsRate ?? null,
          sourceOrderLineId: l.salesOrderLineId ?? null,
          sourceChallanLineId: l.deliveryNoteLineId ?? null,
        };
      });
      if (salesLineOverrides.length > 0 && !conflictCc && !conflictPc) {
        setCpcConflictPrompt({
          sourceLabel: payload.sourceLabel,
          lineOverrides: salesLineOverrides,
        });
      } else if (salesLineOverrides.length > 0) {
        setCpcConflictPrompt((prev) =>
          prev ? { ...prev, lineOverrides: salesLineOverrides } : prev,
        );
      }
      if (
        nextItems.some(
          (it) =>
            Boolean(it.profitCentreId) ||
            Boolean(it.costCentreAllocations?.length),
        )
      ) {
        setSplitByLine(true);
      }
      setItems(nextItems);
      setLineMeta((prev) => ({ ...prev, ...nextMeta }));
      setSaveStatus("dirty");
    },
    [
      accountsById,
      allParties,
      cpcContext?.costCentres,
      cpcContext?.profitCentres,
      defaultCostCentreId,
      defaultLedger,
      defaultProfitCentreId,
      flow.id,
      items,
      selectedGodownId,
      stockItems,
      taxRates,
    ],
  );

  const negativeStockWarnings = useMemo(() => {
    const isOutbound = flow.id === "sale" || flow.id === "purchase-return";
    if (!isOutbound)
      return [] as Array<{
        name: string;
        requested: string;
        available: string;
      }>;
    const warnings: Array<{
      name: string;
      requested: string;
      available: string;
    }> = [];
    for (const line of items) {
      if (!line.stockItemId) continue;
      const item = allStockItems.find((s) => s.id === line.stockItemId);
      if (!item || item.itemType === "service") continue;
      const requested = new Decimal(line.quantity || "0");
      const available = new Decimal(item.currentStock || "0");
      if (requested.gt(0) && available.lt(requested)) {
        warnings.push({
          name: item.name,
          requested: requested.toFixed(2),
          available: available.toFixed(2),
        });
      }
    }
    return warnings;
  }, [allStockItems, flow.id, items]);

  const docCalculated = useVoucherCalculations({
    documentType: blueprint.flowId,
    supplierStateCode:
      flow.party === "supplier"
        ? (party?.stateCode ?? companyProfile.stateCode ?? "")
        : (companyProfile.stateCode ?? ""),
    placeOfSupplyStateCode:
      placeOfSupplyStateCode || companyProfile.stateCode || "",
    party,
    partyAccountId,
    defaultLedgerId: defaultLedger,
    lines: items,
    lineMeta,
    stockItems: allStockItems,
    taxRates,
    discountMode,
    discountValue: overallDiscount,
    charges,
    tdsRate,
    tdsSectionCode,
    tcsRate,
    tcsSectionCode,
    taxInclusive,
    reverseCharge,
    autoRoundOff,
    manualRoundOff: roundOff,
    amountPaid: amountPaidNow,
  });

  useEffect(() => {
    if (!flow.hasItems) return;
    const dir =
      flow.id === "purchase" || flow.id === "purchase-return"
        ? "purchase"
        : "sale";
    let active = true;
    fetchChargesDeduped(dir).then((res) => {
      if (active && res.ok) setAvailableCharges(res.data);
    });
    return () => {
      active = false;
    };
  }, [flow.hasItems, flow.id]);

  // Apply party's default TDS/TCS section automatically when party changes
  useEffect(() => {
    if (!party) return;
    if (party.defaultTdsSection && !tdsSectionCode) {
      const rule = TDS_TCS_RULES.find(
        (r) => r.code === party.defaultTdsSection,
      );
      if (rule) {
        setTdsSectionCode(rule.code);
        setTdsRate(rule.ratePercent);
      }
    }
    if (party.defaultTcsSection && !tcsSectionCode) {
      const rule = TDS_TCS_RULES.find(
        (r) => r.code === party.defaultTcsSection,
      );
      if (rule && !rule.isRepealed) {
        setTcsSectionCode(rule.code);
        setTcsRate(rule.ratePercent);
      }
    }
  }, [party, tdsSectionCode, tcsSectionCode]);

  const chargeLedgerOptions = useMemo(
    () =>
      accounts
        .filter(
          (a) =>
            !a.isParty &&
            (a.reservedKey === "direct_expenses" ||
              a.reservedKey === "indirect_expenses" ||
              a.reservedKey === "indirect_incomes" ||
              a.reservedKey === "direct_incomes" ||
              a.reservedKey === "purchase_accounts" ||
              a.reservedKey === "sales_accounts"),
        )
        .map((a) => ({ id: a.id, name: a.name })),
    [accounts],
  );

  const handleChargeCreated = useCallback((c: ChargeMasterRow) => {
    setAvailableCharges((prev) =>
      [...prev, c].sort((a, b) => a.name.localeCompare(b.name)),
    );
  }, []);

  useEffect(() => {
    if (!supportsImmediateSettlement) return;
    if (settlementMode === "paid_full") {
      const target = docCalculated.totals.grandTotal || "0.00";
      if (amountPaidNow !== target) {
        setAmountPaidNow(target);
      }
    } else if (settlementMode === "on_credit") {
      if (amountPaidNow !== "0.00") {
        setAmountPaidNow("0.00");
      }
    }
  }, [
    amountPaidNow,
    docCalculated.totals.grandTotal,
    settlementMode,
    supportsImmediateSettlement,
  ]);

  const handleSettlementModeChange = useCallback(
    (mode: "on_credit" | "paid_full" | "partly_paid") => {
      setSettlementUserTouched(true);
      setSettlementMode(mode);
      if (mode === "paid_full") {
        setAmountPaidNow(docCalculated.totals.grandTotal || "0.00");
      } else if (mode === "on_credit") {
        setAmountPaidNow("0.00");
      }
      setSaveStatus("dirty");
    },
    [docCalculated.totals.grandTotal],
  );

  const handleManualAmountPaidChange = useCallback(
    (amt: string) => {
      setSettlementUserTouched(true);
      setAmountPaidNow(amt);
      const paidDec = new Decimal(amt || "0");
      const totalDec = new Decimal(docCalculated.totals.grandTotal || "0");
      if (paidDec.lte(0)) {
        setSettlementMode("on_credit");
      } else if (totalDec.gt(0) && paidDec.gte(totalDec)) {
        setSettlementMode("paid_full");
      } else {
        setSettlementMode("partly_paid");
      }
      setSaveStatus("dirty");
    },
    [docCalculated.totals.grandTotal],
  );

  useEffect(() => {
    if (!flow.settlesBills || !partyAccountId) return;
    let cancelled = false;
    getOpenBillsAction(partyAccountId).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setOpenBills(res.data);
        if (preserveInitialAllocRef.current) {
          preserveInitialAllocRef.current = false;
        } else {
          setAllocated(
            Object.fromEntries(
              res.data.map((b) => [b.billName, b.outstanding]),
            ),
          );
        }
        setBillsFor(partyAccountId);
      } else {
        setError(res.error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [flow.settlesBills, partyAccountId]);

  useEffect(() => {
    if (
      !flow.settlesBills ||
      settleMode !== "invoices" ||
      openBills.length === 0
    ) {
      setSettlementRatios(null);
      return;
    }
    const settledBills = openBills
      .map((b) => ({
        voucherId: b.voucherId,
        voucherNumber: b.voucherNumber ?? b.billName,
        allocatedAmount: allocated[b.billName] ?? "0",
      }))
      .filter((b) => b.voucherId && safeDecimal(b.allocatedAmount).gt(0));
    if (settledBills.length === 0) {
      setSettlementRatios(null);
      return;
    }

    let cancelled = false;
    const timerId = setTimeout(() => {
      void (async () => {
        const res = await computeSettlementRatiosAction(settledBills);
        if (cancelled || !res.ok) return;
        setSettlementRatios(res.data);
        if (!userTouchedHeaderPcRef.current && res.data.defaultProfitCentreId) {
          setDefaultProfitCentreId(res.data.defaultProfitCentreId);
        }
        if (!userTouchedHeaderCcRef.current && res.data.defaultCostCentreId) {
          setDefaultCostCentreId(res.data.defaultCostCentreId);
        }
        if (res.data.provenanceLabel) {
          setCpcProvenanceLabel(res.data.provenanceLabel);
        }
      })();
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timerId);
    };
  }, [allocated, flow.settlesBills, openBills, settleMode]);

  useEffect(() => {
    if (!flow.settlesBills || !cpcContext?.enabled || openBills.length === 0) {
      return;
    }
    const billsToFetch = openBills
      .filter(
        (b): b is OpenBill & { voucherId: string } =>
          Boolean(b.voucherId) && !billRatiosByVoucherId[b.voucherId!],
      )
      .slice(0, 10);
    if (billsToFetch.length === 0) return;

    let cancelled = false;
    void (async () => {
      const results = await Promise.all(
        billsToFetch.map(async (b) => {
          try {
            const res = await computeSettlementRatiosAction([
              {
                voucherId: b.voucherId,
                voucherNumber: b.voucherNumber ?? b.billName,
                allocatedAmount: safeDecimal(b.outstanding).gt(0)
                  ? b.outstanding
                  : "1.00",
              },
            ]);
            return res.ok ? ([b.voucherId, res.data] as const) : null;
          } catch {
            return null;
          }
        }),
      );
      if (cancelled) return;
      setBillRatiosByVoucherId((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const entry of results) {
          if (entry) {
            next[entry[0]] = entry[1];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [
    billRatiosByVoucherId,
    cpcContext?.enabled,
    flow.settlesBills,
    openBills,
  ]);

  useEffect(() => {
    if (mode !== "clone" || cloneValidatedRef.current || !cpcContext?.enabled) {
      return;
    }
    cloneValidatedRef.current = true;
    const refs: Array<{
      dimension: "cost_centre" | "profit_centre";
      id: string;
    }> = [];
    if (defaultCostCentreId) {
      refs.push({ dimension: "cost_centre", id: defaultCostCentreId });
    }
    if (defaultProfitCentreId) {
      refs.push({ dimension: "profit_centre", id: defaultProfitCentreId });
    }
    for (const it of items) {
      if (it.profitCentreId) {
        refs.push({ dimension: "profit_centre", id: it.profitCentreId });
      }
      for (const a of it.costCentreAllocations ?? []) {
        if (a.costCentreId) {
          refs.push({ dimension: "cost_centre", id: a.costCentreId });
        }
      }
    }
    if (refs.length === 0) return;
    void (async () => {
      const res = await validateClonedCentresAction({
        targetDate: date as IsoDate,
        refs,
        postingKind: flow.voucherType === "sales" ? "revenue" : "expense",
      });
      if (!res.ok || res.data.warnings.length === 0) return;
      const validCc = new Set(res.data.validCostCentreIds);
      const validPc = new Set(res.data.validProfitCentreIds);
      if (defaultCostCentreId && !validCc.has(defaultCostCentreId)) {
        setDefaultCostCentreId(null);
      }
      if (defaultProfitCentreId && !validPc.has(defaultProfitCentreId)) {
        setDefaultProfitCentreId(null);
      }
      setItems((prev) =>
        prev.map((it) => ({
          ...it,
          profitCentreId:
            it.profitCentreId && !validPc.has(it.profitCentreId)
              ? null
              : it.profitCentreId,
          costCentreAllocations: it.costCentreAllocations?.filter(
            (a) => !a.costCentreId || validCc.has(a.costCentreId),
          ),
        })),
      );
      toastManager.add({
        title: "Expired or locked centres cleared from cloned entry",
        description: res.data.warnings
          .map((w) => `${w.centreName}: ${w.reason}`)
          .join("; "),
        type: "warning",
      });
    })();
  }, [
    cpcContext?.enabled,
    date,
    defaultCostCentreId,
    defaultProfitCentreId,
    flow.voucherType,
    items,
    mode,
  ]);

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

  const handleVoucherNumberChange = useCallback((nextNum: string) => {
    setVoucherNumber(nextNum);
    const trimmed = nextNum.trim();
    setIsCustomVoucherNumber(trimmed.length > 0);
    if (!trimmed) {
      setVoucherNumberUnique(true);
      setVoucherNumberValidFormat(true);
    } else {
      setVoucherNumberValidFormat(validateGstVoucherNumber(trimmed));
    }
    setSaveStatus("dirty");
  }, []);

  const initialDateRef = useRef(date);
  const initialNumberProvidedRef = useRef(Boolean(initialNextNumber));

  useEffect(() => {
    if (isVoucherPosted || isCustomVoucherNumber) return;
    // Do not clobber or refocus the active voucher number on first silent autosave.
    if (savedVoucherId && voucherNumber.trim().length > 0) {
      return;
    }
    // Skip redundant round-trip on mount when server already provided initialNextNumber for initial date
    if (
      initialNumberProvidedRef.current &&
      !savedVoucherId &&
      date === initialDateRef.current
    ) {
      return;
    }
    let cancelled = false;
    checkVoucherNumberDeduped(flow.id, "", savedVoucherId ?? null, date).then(
      (res) => {
        if (cancelled || !res.ok) return;
        setVoucherNumber(res.data.suggestedNext);
        setVoucherNumberUnique(true);
        setVoucherNumberValidFormat(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [
    date,
    flow.id,
    isCustomVoucherNumber,
    isVoucherPosted,
    savedVoucherId,
    voucherNumber,
  ]);

  useEffect(() => {
    if (isVoucherPosted || !isCustomVoucherNumber) return;
    const trimmed = voucherNumber.trim();
    if (!trimmed) {
      setVoucherNumberUnique(true);
      setVoucherNumberValidFormat(true);
      return;
    }
    const formatOk = validateGstVoucherNumber(trimmed);
    setVoucherNumberValidFormat(formatOk);
    let cancelled = false;
    const handle = setTimeout(() => {
      checkVoucherNumberAction(
        flow.id,
        trimmed,
        savedVoucherId ?? null,
        date,
      ).then((res) => {
        if (cancelled || !res.ok) return;
        setVoucherNumberUnique(res.data.unique);
        setVoucherNumberValidFormat(res.data.validFormat);
      });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [
    date,
    flow.id,
    isCustomVoucherNumber,
    isVoucherPosted,
    savedVoucherId,
    voucherNumber,
  ]);

  const applyHeaderDefaultToLines = useCallback(
    (
      dimension: "costCentre" | "profitCentre" | "godown",
      nextId: string | null,
      scope: "blank" | "all",
    ) => {
      setItems((prev) =>
        prev.map((line) => {
          const t = lineTouchedRef.current[line.key] ?? {};
          const acct = accountsById.get(line.accountId);
          const sItem = line.stockItemId
            ? (stockItemsById.get(line.stockItemId) ?? null)
            : null;
          const ccBlocked = isLineCostCentreNotApplicable({
            flowId: flow.id,
            account: acct,
            stockItem: sItem,
          });

          if (dimension === "profitCentre") {
            const isBlankDim = !line.profitCentreId && !t.pc;
            if (scope === "blank" && !isBlankDim) return line;
            if (scope === "all") {
              lineTouchedRef.current[line.key] = { ...t, pc: false };
            }
            return {
              ...line,
              profitCentreId: nextId,
              profitCentreSource: nextId ? ("default" as const) : null,
            };
          }

          if (dimension === "costCentre") {
            if (ccBlocked) return line;
            const isBlankDim =
              (!line.costCentreAllocations ||
                line.costCentreAllocations.length === 0) &&
              !t.cc;
            if (scope === "blank" && !isBlankDim) return line;
            if (scope === "all") {
              lineTouchedRef.current[line.key] = { ...t, cc: false };
            }
            return {
              ...line,
              costCentreAllocations: nextId
                ? [
                    {
                      costCentreId: nextId,
                      shareBasis: "derived" as const,
                      source: "default" as const,
                    },
                  ]
                : undefined,
            };
          }

          // godown
          const isBlankDim =
            !line.godownId && !line.godownOverridden && !t.godown;
          if (scope === "blank" && !isBlankDim) return line;
          if (scope === "all") {
            lineTouchedRef.current[line.key] = { ...t, godown: false };
          }
          return {
            ...line,
            godownId: nextId || null,
            godownOverridden: false,
          };
        }),
      );
    },
    [accountsById, flow.id, stockItemsById],
  );

  const applyHeaderDefaultChange = useCallback(
    (
      dimension: "costCentre" | "profitCentre" | "godown",
      nextId: string | null,
    ) => {
      if (dimension === "costCentre") {
        userTouchedHeaderCcRef.current = true;
        setAiHeaderCc(false);
        setDefaultCostCentreId(nextId);
      } else if (dimension === "profitCentre") {
        userTouchedHeaderPcRef.current = true;
        setAiHeaderPc(false);
        setDefaultProfitCentreId(nextId);
      } else {
        userTouchedGodownRef.current = true;
        setSelectedGodownId(nextId ?? "");
        try {
          window.localStorage.setItem("isp:lastGodownId", nextId ?? "");
        } catch {
          // ignore storage errors
        }
      }

      if (!flow.hasItems) {
        setSaveStatus("dirty");
        return;
      }

      const relevantLines = items.filter((l) => !isBlankFlowLine(l));
      const checkLines = relevantLines.length > 0 ? relevantLines : items;

      let distinctOrTouched = false;
      let blankCount = 0;

      for (const line of checkLines) {
        const t = lineTouchedRef.current[line.key] ?? {};
        const acct = accountsById.get(line.accountId);
        const sItem = line.stockItemId
          ? (stockItemsById.get(line.stockItemId) ?? null)
          : null;
        if (dimension === "profitCentre") {
          if (!line.profitCentreId && !t.pc) {
            blankCount++;
          } else if (
            t.pc ||
            (line.profitCentreId && line.profitCentreId !== nextId)
          ) {
            distinctOrTouched = true;
          }
        } else if (dimension === "costCentre") {
          if (
            isLineCostCentreNotApplicable({
              flowId: flow.id,
              account: acct,
              stockItem: sItem,
            })
          ) {
            continue;
          }
          if (
            (!line.costCentreAllocations ||
              line.costCentreAllocations.length === 0) &&
            !t.cc
          ) {
            blankCount++;
          } else if (
            t.cc ||
            (line.costCentreAllocations &&
              line.costCentreAllocations.length > 0 &&
              line.costCentreAllocations[0]?.costCentreId !== nextId)
          ) {
            distinctOrTouched = true;
          }
        } else {
          if (!line.godownId && !line.godownOverridden && !t.godown) {
            blankCount++;
          } else if (
            line.godownOverridden ||
            t.godown ||
            (line.godownId && line.godownId !== nextId)
          ) {
            distinctOrTouched = true;
          }
        }
      }

      if (!distinctOrTouched) {
        applyHeaderDefaultToLines(dimension, nextId, "blank");
        setPendingHeaderApplyPrompt(null);
      } else {
        const nextLabel =
          dimension === "costCentre"
            ? (cpcContext?.costCentres.find((c) => c.id === nextId)?.name ??
              "Cleared")
            : dimension === "profitCentre"
              ? (cpcContext?.profitCentres.find((p) => p.id === nextId)?.name ??
                "Cleared")
              : (godowns.find((g) => g.id === nextId)?.name ?? "Cleared");
        setPendingHeaderApplyPrompt({
          dimension,
          nextId,
          nextLabel,
          blankCount,
          totalCount: checkLines.length,
        });
      }

      setSaveStatus("dirty");
    },
    [
      accountsById,
      applyHeaderDefaultToLines,
      cpcContext?.costCentres,
      cpcContext?.profitCentres,
      flow.hasItems,
      flow.id,
      godowns,
      items,
      stockItemsById,
    ],
  );

  const handleCopyDimensionsToAll = useCallback(
    (sourceLine: FlowLine) => {
      ensureMoneyDecimalConfig();
      setItems((prev) =>
        prev.map((line) => {
          if (line.key === sourceLine.key) return line;
          const acct = accountsById.get(line.accountId);
          const sItem = line.stockItemId
            ? (stockItemsById.get(line.stockItemId) ?? null)
            : null;
          const ccBlocked = isLineCostCentreNotApplicable({
            flowId: flow.id,
            account: acct,
            stockItem: sItem,
          });
          const netDec = lineAmount(line);
          const nextPaise = Number.parseInt(
            roundTo((netDec.gt(0) ? netDec : D(0)).times(100), 0).toString(),
            10,
          );
          const rescaledAllocs =
            !ccBlocked &&
            sourceLine.costCentreAllocations &&
            sourceLine.costCentreAllocations.length > 0
              ? nextPaise > 0
                ? rescaleFlowLineAllocations(
                    sourceLine.costCentreAllocations,
                    nextPaise,
                  )
                : sourceLine.costCentreAllocations
              : ccBlocked
                ? undefined
                : line.costCentreAllocations;

          lineTouchedRef.current[line.key] = {
            ...lineTouchedRef.current[line.key],
            pc: Boolean(sourceLine.profitCentreId),
            cc: !ccBlocked && Boolean(sourceLine.costCentreAllocations?.length),
            godown: Boolean(sourceLine.godownId),
          };

          return {
            ...line,
            profitCentreId:
              sourceLine.profitCentreId ?? line.profitCentreId ?? null,
            profitCentreSource: sourceLine.profitCentreId
              ? "user"
              : line.profitCentreSource,
            costCentreAllocations: rescaledAllocs,
            postingType: sourceLine.postingType ?? line.postingType ?? null,
            internalOrderId:
              sourceLine.internalOrderId ?? line.internalOrderId ?? null,
            costCategoryValues: sourceLine.costCategoryValues
              ? { ...sourceLine.costCategoryValues }
              : line.costCategoryValues,
            godownId: sourceLine.godownId ?? line.godownId ?? null,
            godownOverridden: Boolean(
              sourceLine.godownId &&
              selectedGodownId &&
              sourceLine.godownId !== selectedGodownId,
            ),
            itcEligibility:
              sourceLine.itcEligibility ?? line.itcEligibility ?? null,
            tdsSection: sourceLine.tdsSection ?? line.tdsSection ?? null,
            tdsRate: sourceLine.tdsRate ?? line.tdsRate ?? null,
          };
        }),
      );
      setSaveStatus("dirty");
    },
    [accountsById, flow.id, selectedGodownId, stockItemsById],
  );

  const handleGodownChange = useCallback(
    (nextId: string) => {
      applyHeaderDefaultChange("godown", nextId || null);
    },
    [applyHeaderDefaultChange],
  );

  const submission = useMemo((): FlowSubmission => {
    const direction: "in" | "out" =
      flow.id === "purchase" || flow.id === "sale-return" ? "in" : "out";
    const chosenGodown =
      godowns.find((g) => g.id === selectedGodownId) ?? defaultGodown;
    const submittedItems = items.filter((line) => !isBlankFlowLine(line));
    const stock = isServiceVoucher
      ? []
      : submittedItems
          .filter((line) => line.stockItemId !== null)
          .map((line) => {
            const item = allStockItems.find((s) => s.id === line.stockItemId);
            if (item?.itemType === "service") return null;
            const lineGodown =
              (line.godownId
                ? godowns.find((g) => g.id === line.godownId)
                : null) ?? chosenGodown;
            const lineAcct = accountsById.get(line.accountId);
            const ccBlocked = isLineCostCentreNotApplicable({
              flowId: flow.id,
              account: lineAcct,
              stockItem: item ?? null,
            });
            const resolvedCcId = ccBlocked
              ? null
              : (line.costCentreAllocations?.[0]?.costCentreId ??
                defaultCostCentreId ??
                null);
            const resolvedPcId =
              line.profitCentreId ?? defaultProfitCentreId ?? null;
            const resolvedDiscPct =
              line.discountPercent ??
              (lineMeta[line.key]?.discountMode === "percent"
                ? lineMeta[line.key]?.discountPercent
                : null) ??
              null;
            const enteredUnitSym =
              lineMeta[line.key]?.unit ??
              line.unitSymbol ??
              item?.baseUnit ??
              null;
            const enteredQtyStr = new Decimal(line.quantity || "0").toFixed(4);
            const enteredRateStr = new Decimal(line.rate || "0").toFixed(2);
            return {
              stockItemId: line.stockItemId as string,
              stockItemName: item?.name ?? line.description,
              godownId: lineGodown?.id ?? null,
              godownName: lineGodown?.name ?? null,
              quantity: enteredQtyStr,
              enteredQty: enteredQtyStr,
              enteredUnitId: line.uomId ?? lineMeta[line.key]?.unitId ?? null,
              enteredUnitSymbol: enteredUnitSym,
              conversionFactor:
                line.conversionFactor ??
                lineMeta[line.key]?.conversionFactor ??
                undefined,
              ratePerEnteredUnit: enteredRateStr,
              unitSymbol: enteredUnitSym,
              rate: enteredRateStr,
              amount: lineAmount(line).toFixed(2),
              direction,
              batchName: line.batchName?.trim() || null,
              serialNumber: line.serialNumber?.trim() || null,
              manufacturingDate: line.manufacturingDate?.trim() || null,
              expiryDate: line.expiryDate?.trim() || null,
              godownOverridden: Boolean(line.godownOverridden),
              accountId: line.accountId || null,
              profitCentreId: resolvedPcId,
              costCentreId: resolvedCcId,
              internalOrderId: line.internalOrderId ?? internalOrderId ?? null,
              itcEligibility: line.itcEligibility ?? null,
              tdsSection: line.tdsSection ?? null,
              tdsRate: line.tdsRate ?? null,
              discountPercent: resolvedDiscPct,
              sourceOrderLineId: line.sourceOrderLineId ?? null,
              sourceGrnLineId: line.sourceGrnLineId ?? null,
              sourceChallanLineId: line.sourceChallanLineId ?? null,
            };
          })
          .filter((s): s is NonNullable<typeof s> => s !== null);
    const settledAmtStr =
      settlementMode === "paid_full"
        ? docCalculated.totals.grandTotal || "0.00"
        : settlementMode === "partly_paid"
          ? new Decimal(amountPaidNow || "0").toFixed(2)
          : "0.00";
    const isNoteVoucher =
      flow.voucherType === "credit_note" || flow.voucherType === "debit_note";
    const parsedOrigLinks =
      isNoteVoucher && originalInvoiceNumber.trim()
        ? [
            {
              invoiceNumber: originalInvoiceNumber.trim(),
              invoiceDate: originalInvoiceDate || date,
              invoiceValue:
                originalInvoiceValue.trim() ||
                docCalculated.totals.grandTotal ||
                "0.00",
            },
          ]
        : undefined;
    return {
      flow,
      partyAccountId,
      cashAccountId,
      toAccountId,
      date,
      narration: narration || null,
      defaultCostCentreId,
      defaultProfitCentreId,
      salesOrderId,
      deliveryNoteId,
      salesperson,
      internalOrderId,
      originalVoucherId,
      reference: reference || (isCustomVoucherNumber ? voucherNumber : ""),
      ...(parsedOrigLinks ? { originalInvoices: parsedOrigLinks } : {}),
      ...(isNoteVoucher && noteReasonCode
        ? {
            reasonCode: noteReasonCode as FlowSubmission["reasonCode"],
          }
        : {}),
      voucherNumber: isCustomVoucherNumber ? voucherNumber : undefined,
      customVoucherNumber: isCustomVoucherNumber,
      dueDate: computedDueDate,
      creditPeriodDays: party?.creditPeriodDays ?? null,
      taxInclusive,
      documentDiscount: docCalculated.effectiveDiscountAmount,
      roundOff: autoRoundOff ? "1" : "none",
      confirmNegativeStock,
      settlement: supportsImmediateSettlement
        ? {
            mode: settlementMode,
            cashAccountId:
              settlementMode === "on_credit" ? null : cashAccountId || null,
            amount: settledAmtStr,
          }
        : undefined,
      items: submittedItems.map((line) => {
        const matchedItem = allStockItems.find(
          (s) => s.id === line.stockItemId,
        );
        const matchedTax = taxRates.find((t) => t.id === line.taxRateId);
        const resolvedHsn =
          lineMeta[line.key]?.hsnSac ??
          line.hsnSac ??
          matchedItem?.hsnSac ??
          null;
        return {
          ...line,
          hsnSac: resolvedHsn,
          sacCode: resolvedHsn,
          gstRate:
            matchedTax?.rate ?? line.gstRate ?? matchedItem?.gstRate ?? null,
          uomId: line.uomId ?? matchedItem?.unitId ?? null,
          unitSymbol:
            lineMeta[line.key]?.unit ??
            line.unitSymbol ??
            matchedItem?.baseUnit ??
            null,
          discountPercent:
            line.discountPercent ??
            (lineMeta[line.key]?.discountMode === "percent"
              ? lineMeta[line.key]?.discountPercent
              : null) ??
            null,
        };
      }),
      charges: charges
        .filter((c) => !new Decimal(c.amount || "0").isZero())
        .map((c) => ({
          chargeMasterId: c.chargeMasterId ?? null,
          label: c.label,
          accountId: c.accountId ?? null,
          amount: c.amount,
          gstHandling: c.gstHandling ?? "follow_principal",
          sacCode: c.sacCode ?? null,
          gstRate: c.gstRate ?? "0.00",
          affectsLandedCost: Boolean(c.affectsLandedCost),
          landedCostBasis: c.landedCostBasis ?? "value",
          costCentreId: c.costCentreId ?? defaultCostCentreId ?? null,
          profitCentreId: c.profitCentreId ?? defaultProfitCentreId ?? null,
          costCentreAllocations: c.costCentreAllocations,
        })),
      tds: tdsSectionCode
        ? {
            sectionCode: tdsSectionCode,
            rate:
              tdsRate && Number(tdsRate) > 0 && tdsSectionCode === "CUSTOM"
                ? tdsRate
                : undefined,
            partyPan: party?.pan ?? null,
          }
        : null,
      tcs: tcsSectionCode
        ? {
            sectionCode: tcsSectionCode,
            rate:
              tcsRate && Number(tcsRate) > 0 && tcsSectionCode === "CUSTOM"
                ? tcsRate
                : undefined,
            partyPan: party?.pan ?? null,
          }
        : null,
      isServiceVoucher,
      isReverseCharge: reverseCharge,
      serviceBillingMode: isServiceVoucher ? serviceBillingMode : null,
      serviceMilestoneLabel:
        isServiceVoucher && serviceBillingMode === "milestone"
          ? serviceMilestoneLabel.trim() || null
          : null,
      journal: journal.map((row) => ({
        accountId: row.accountId,
        debit: row.debit,
        credit: row.credit,
        profitCentreId: row.profitCentreId ?? null,
        profitCentreSource: row.profitCentreSource ?? null,
        costCentreAllocations: row.costCentreAllocations,
        templateId: row.templateId ?? null,
        internalOrderId: row.internalOrderId ?? null,
        costCategoryValues: row.costCategoryValues ?? null,
        godownId: row.godownId ?? null,
        itcEligibility: row.itcEligibility ?? null,
        tdsSection: row.tdsSection ?? null,
        tdsRate: row.tdsRate ?? null,
        discountAmount: row.discountAmount ?? null,
        discountPercent: row.discountPercent ?? null,
        narration: row.narration ?? null,
        postingType: row.postingType ?? null,
      })),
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
      procurement:
        flow.id === "purchase" && procurementLink
          ? {
              ...procurementLink,
              overrideReason: overrideReason.trim() || null,
              lines: procurementLink.lines.map((pl, idx) => {
                const uiLine = submittedItems[idx];
                return {
                  ...pl,
                  billedQty: uiLine?.quantity ?? pl.billedQty,
                  billedRate: uiLine?.rate ?? pl.billedRate,
                };
              }),
            }
          : null,
    };
  }, [
    allocationRows,
    amount,
    amountPaidNow,
    autoRoundOff,
    cashAccountId,
    computedDueDate,
    confirmNegativeStock,
    date,
    defaultGodown,
    docCalculated.effectiveDiscountAmount,
    docCalculated.totals.grandTotal,
    flow,
    godowns,
    isCustomVoucherNumber,
    isServiceVoucher,
    items,
    journal,
    lineMeta,
    narration,
    noteReasonCode,
    originalInvoiceDate,
    originalInvoiceNumber,
    originalInvoiceValue,
    overrideReason,
    party,
    partyAccountId,
    procurementLink,
    reference,
    reverseCharge,
    selectedGodownId,
    serviceBillingMode,
    serviceMilestoneLabel,
    settleMode,
    settlementMode,
    allStockItems,
    accountsById,
    defaultCostCentreId,
    defaultProfitCentreId,
    taxRates,
    salesOrderId,
    deliveryNoteId,
    salesperson,
    internalOrderId,
    originalVoucherId,
    supportsImmediateSettlement,
    taxInclusive,
    charges,
    tdsRate,
    tdsSectionCode,
    tcsRate,
    tcsSectionCode,
    toAccountId,
    voucherNumber,
  ]);

  const previewKey = JSON.stringify(submission);
  const previewPending = evaluatedPreviewKey !== previewKey;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewReqIdRef = useRef(0);

  const hasMeaningfulDraft = useMemo(() => {
    if (flow.hasItems) {
      return items.some((l) => !isBlankFlowLine(l));
    }
    if (flow.id === "adjustment") {
      return journal.some(
        (j) =>
          Boolean(j.accountId) &&
          (Number(j.debit || 0) > 0 || Number(j.credit || 0) > 0),
      );
    }
    return Number(amount || 0) > 0;
  }, [flow.hasItems, flow.id, items, journal, amount]);

  /**
   * Debounced live effect with monotonic request ID so out-of-order responses
   * never overwrite newer state. Skips untouched empty drafts to avoid noisy
   * server action traffic on initial page load.
   */
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!hasMeaningfulDraft) {
      setEvaluatedPreviewKey(previewKey);
      return;
    }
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
            partyId: partyAccountId || null,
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
  }, [previewKey, flow.id, hasMeaningfulDraft]);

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

  const handleUndoAiSuggestion = useCallback(() => {
    if (aiUndoSnapshot) {
      setPartyAccountId(aiUndoSnapshot.partyAccountId);
      setDate(aiUndoSnapshot.date);
      setDueDateOverride(aiUndoSnapshot.dueDate);
      setPaymentTermsDays(aiUndoSnapshot.paymentTermsDays);
      setItems(aiUndoSnapshot.items);
      setLineMeta(aiUndoSnapshot.lineMeta);
      setAmount(aiUndoSnapshot.amount);
      setPlaceOfSupplyStateCode(aiUndoSnapshot.pos);
      setOverallDiscount(aiUndoSnapshot.overallDiscount);
      setDiscountMode(aiUndoSnapshot.discountMode);
    }
    setIsAiSuggested(false);
    setAiFilledFields({});
    setAiUndoSnapshot(null);
  }, [aiUndoSnapshot]);

  const handleCreditDaysChange = useCallback(
    (days: number) => {
      setPaymentTermsDays(days);
      setDueDateOverride(dueDateFrom(date, days) ?? date);
      setAiFilledFields((prev) => ({ ...prev, dates: false }));
      setSaveStatus("dirty");
    },
    [date],
  );

  const handleGstinAutofill = useCallback(
    async (payload: GstinAutofillPayload) => {
      setPlaceOfSupplyStateCode(payload.stateCode);
      setSupplyCategory("B2B");
      const normalizedGstin = payload.gstin.trim().toUpperCase();
      const existing = allParties.find(
        (p) => p.gstin && p.gstin.trim().toUpperCase() === normalizedGstin,
      );
      if (existing) {
        setPartyAccountId(existing.id);
        setPaymentTermsDays(existing.creditPeriodDays ?? 30);
        setSaveStatus("dirty");
        return;
      }
      const partyName =
        payload.legalName?.trim() || `GSTIN Party ${normalizedGstin}`;
      const res = await createPartyAction({
        name: partyName,
        partyType: flow.party === "supplier" ? "creditor" : "debtor",
        gstin: normalizedGstin,
        stateCode: payload.stateCode,
        pan: payload.pan ?? null,
        address: payload.address || null,
        gstinStatus: payload.gstinStatus ?? null,
        gstTaxpayerType: payload.gstTaxpayerType ?? null,
        gstConstitution: payload.gstConstitution ?? null,
        gstRegistrationType: payload.gstRegistrationType ?? null,
        phone: null,
        email: null,
        creditPeriodDays: 30,
      });
      if (!res.ok) {
        const mapped = mapRawErrorToHuman(res.error);
        setError(mapped.map((m) => m.plainMessage).join(" "));
        return;
      }
      setCreatedParties((prev) => [
        ...prev,
        {
          id: res.data.id,
          name: res.data.name,
          isParty: true,
          partyType: flow.party === "supplier" ? "creditor" : "debtor",
          reservedKey: null,
          nature: flow.party === "supplier" ? "expense" : "income",
          balance: "0.00",
          balanceType: flow.party === "supplier" ? "Cr" : "Dr",
          creditPeriodDays: 30,
          stateCode: payload.stateCode,
          gstin: normalizedGstin,
          pan: payload.pan ?? null,
          gstinStatus: payload.gstinStatus ?? null,
          gstTaxpayerType: payload.gstTaxpayerType ?? null,
          gstRegistrationType: payload.gstRegistrationType ?? null,
        },
      ]);
      setPartyAccountId(res.data.id);
      setPaymentTermsDays(30);
      setSaveStatus("dirty");
    },
    [allParties, flow.party],
  );

  const hasPartyOrNotRequired =
    flow.party === "none" || Boolean(partyAccountId);
  const hasValidLines = useMemo(() => {
    if (flow.hasItems) {
      return items.some(
        (l) =>
          Boolean(l.stockItemId) &&
          new Decimal(l.quantity || "0").greaterThan(0),
      );
    }
    if (flow.id === "adjustment") {
      return journal.length >= 2;
    }
    return new Decimal(amount || "0").greaterThan(0);
  }, [amount, flow.hasItems, flow.id, items, journal.length]);

  const applyValidationPatch = useCallback((patch: Record<string, unknown>) => {
    if (typeof patch.placeOfSupplyStateCode === "string") {
      setPlaceOfSupplyStateCode(patch.placeOfSupplyStateCode);
    }
    if (typeof patch.roundOff === "string") {
      setRoundOff(patch.roundOff);
    }
    if (typeof patch.autoRoundOff === "boolean") {
      setAutoRoundOff(patch.autoRoundOff);
    }
    if (typeof patch.tdsSectionCode === "string") {
      setTdsSectionCode(patch.tdsSectionCode);
    }
    if (typeof patch.tdsRate === "string") {
      setTdsRate(patch.tdsRate);
    }
    if (typeof patch.creditPeriodDays === "number") {
      setPaymentTermsDays(patch.creditPeriodDays);
    }
    if (typeof patch.voucherNumber === "string") {
      setVoucherNumber(patch.voucherNumber);
    }
    setSaveStatus("dirty");
  }, []);

  const sharedValidationInput = useMemo(
    () => ({
      flowId: flow.id,
      date,
      voucherNumber,
      voucherNumberUnique,
      customVoucherNumber: isCustomVoucherNumber,
      supplierBillNumber: reference,
      party: party
        ? {
            id: party.id,
            name: party.name,
            partyType: party.partyType,
            gstin: party.gstin,
            pan: party.pan ?? null,
            stateCode: party.stateCode,
            creditPeriodDays: party.creditPeriodDays,
          }
        : null,
      placeOfSupplyStateCode,
      companyStateCode: companyProfile.stateCode,
      isServiceVoucher,
      isReverseCharge: reverseCharge,
      items: items
        .filter((item) => !isBlankFlowLine(item))
        .map((item) => ({
          key: item.key,
          description: item.description,
          quantity: item.quantity,
          rate: item.rate,
          stockItemId: item.stockItemId,
          hsnSac:
            lineMeta[item.key]?.hsnSac ??
            allStockItems.find((s) => s.id === item.stockItemId)?.hsnSac ??
            null,
        })),
      journalLines: journal,
      cashAccountId,
      toAccountId,
      grandTotal: docCalculated.totals.grandTotal,
      roundOff,
      tdsSectionCode: tdsSectionCode || null,
      tcsSectionCode: tcsSectionCode || null,
      creditPeriodDays: paymentTermsDays,
    }),
    [
      allStockItems,
      cashAccountId,
      companyProfile.stateCode,
      date,
      docCalculated.totals.grandTotal,
      flow.id,
      isCustomVoucherNumber,
      isServiceVoucher,
      items,
      journal,
      lineMeta,
      party,
      paymentTermsDays,
      placeOfSupplyStateCode,
      reference,
      reverseCharge,
      roundOff,
      tcsSectionCode,
      tdsSectionCode,
      toAccountId,
      voucherNumber,
      voucherNumberUnique,
    ],
  );

  const sharedValidation = useMemo(
    () => validateVoucherCandidate(sharedValidationInput),
    [sharedValidationInput],
  );

  const reviewIssues = useMemo((): ReviewIssue[] => {
    const list: ReviewIssue[] = [];
    const coveredCodes = new Set<string>();
    if (!voucherNumberUnique) {
      coveredCodes.add("DUPLICATE_VOUCHER_NO");
      list.push({
        id: "dup-no",
        type: "blocking",
        title: "Duplicate document number",
        label: "Voucher number is already in use.",
        fieldId: "voucher-number-button",
        targetId: "voucher-number-button",
      });
    }
    if (isCustomVoucherNumber && !voucherNumberValidFormat) {
      coveredCodes.add("INVALID_VOUCHER_NO");
      list.push({
        id: "bad-voucher-no-format",
        type: "blocking",
        title: "Invalid document number format",
        label:
          "Use up to 16 characters containing only A-Z, 0-9, / or - (CGST Rule 46).",
        fieldId: "voucher-number-button",
        targetId: "voucher-number-button",
      });
    }
    if (!hasPartyOrNotRequired) {
      coveredCodes.add("MISSING_PARTY");
      list.push({
        id: "missing-party",
        type: "blocking",
        title: "Missing contact",
        label: `Select a ${flow.party === "supplier" ? "supplier" : "customer"}.`,
        fieldId: "party-picker-button",
        targetId: "party-picker-button",
      });
    }
    if (!hasValidLines) {
      coveredCodes.add("EMPTY_ITEMS");
      list.push({
        id: "missing-lines",
        type: "blocking",
        title: "Missing line items",
        label: flow.hasItems
          ? "Add at least one line item with quantity > 0."
          : "Enter a valid amount > 0.",
        fieldId: flow.hasItems ? "line-0-desc" : "voucher-amount-input",
        targetId: flow.hasItems ? "line-0-desc" : "voucher-amount-input",
      });
    }
    if (flow.hasItems && !isServiceVoucher) {
      items.forEach((item, idx) => {
        if (!item.stockItemId && !isBlankFlowLine(item)) {
          coveredCodes.add("ITEM_NOT_IN_CATALOG");
          list.push({
            id: `missing-stock-item-${idx}`,
            type: "blocking",
            title: `Item #${idx + 1} not in catalog`,
            label:
              "Choose an item from your catalog, enable Service mode, or click '＋ Add'.",
            fieldId: `line-${idx}-item`,
            targetId: `line-${idx}-item`,
          });
        }
      });
    }
    for (const issue of sharedValidation.issues) {
      if (coveredCodes.has(issue.code)) continue;
      list.push({
        id: issue.id,
        type: issue.severity,
        title: issue.title,
        label: issue.messageEn,
        messageHi: issue.messageHi,
        fieldId: issue.targetId,
        targetId: issue.targetId,
        hasAutoFix: Boolean(issue.fix),
        onFix: issue.fix
          ? () => applyValidationPatch(issue.fix!.patch)
          : undefined,
      });
    }
    for (const sErr of serverErrors) {
      list.push({
        id: sErr.id,
        type: sErr.severity === "warning" ? "warning" : "blocking",
        title: "Validation error",
        label: sErr.plainMessage,
        fieldId: sErr.targetId,
        targetId: sErr.targetId,
      });
    }
    for (const a of anomalies) {
      if (a.id === "anom-b2b-no-gstin" && !partyAccountId) continue;
      list.push({
        id: a.id,
        type: "warning",
        title: "Anomaly warning",
        label: a.message,
      });
    }
    return list;
  }, [
    anomalies,
    applyValidationPatch,
    flow.hasItems,
    flow.party,
    hasPartyOrNotRequired,
    hasValidLines,
    isCustomVoucherNumber,
    isServiceVoucher,
    items,
    partyAccountId,
    serverErrors,
    sharedValidation.issues,
    voucherNumberUnique,
    voucherNumberValidFormat,
  ]);

  const fixableCount = useMemo(
    () => sharedValidation.issues.filter((i) => Boolean(i.fix)).length,
    [sharedValidation.issues],
  );

  const handleOpenFixWithIndi = useCallback(async () => {
    setFixLoading(true);
    setFixDialogOpen(true);
    const res = await fixWithIndiAction(sharedValidationInput);
    setFixLoading(false);
    if (res.ok) {
      setFixPlan(res.data);
    }
  }, [sharedValidationInput]);

  const fieldErrors = useMemo(() => {
    const map = buildFieldErrors(serverErrors);
    if (attemptedSubmit) {
      if (!voucherNumberUnique) {
        map["voucherNumber"] = "Voucher number is already in use.";
      }
      if (isCustomVoucherNumber && !voucherNumberValidFormat) {
        map["voucherNumber"] =
          "Use up to 16 characters containing only A-Z, 0-9, / or -.";
      }
      if (!hasPartyOrNotRequired) {
        map["partyAccountId"] =
          `Select a ${flow.party === "supplier" ? "supplier" : "customer"}.`;
      }
      if (!hasValidLines && flow.hasItems && items.length > 0) {
        map["lines.0.quantity"] = "Enter quantity > 0.";
      }
      if (flow.hasItems) {
        items.forEach((it, idx) => {
          if (!it.stockItemId && !isBlankFlowLine(it)) {
            map[`lines.${idx}.stockItemId`] =
              "Choose an item from your catalog or add a new one.";
          }
        });
      }
    }
    return map;
  }, [
    attemptedSubmit,
    flow.hasItems,
    flow.party,
    hasPartyOrNotRequired,
    hasValidLines,
    isCustomVoucherNumber,
    items,
    serverErrors,
    voucherNumberUnique,
    voucherNumberValidFormat,
  ]);

  const postInFlightRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSaveDraft = useCallback(() => {
    if (savingDraftRef.current) return;
    savingDraftRef.current = true;
    setError(null);
    setSaveStatus("saving");
    setIsSavingDraft(true);
    void (async () => {
      try {
        const res = await saveFlowDraftAction(
          flow.id,
          submission,
          savedVoucherId,
        );
        if (!res.ok) {
          const mapped = mapRawErrorToHuman(res.error);
          setServerErrors(mapped);
          setError(mapped.map((m) => m.plainMessage).join(" "));
          setSaveStatus("error");
          return;
        }
        setServerErrors([]);
        setSavedVoucherId(res.data.voucherId);
        setSaveStatus("saved");
        setLastSavedAt(
          new Date().toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        );
      } finally {
        savingDraftRef.current = false;
        setIsSavingDraft(false);
      }
    })();
  }, [flow.id, savedVoucherId, submission]);

  const handlePost = useCallback(
    (submitMode: "default" | "send" | "print" | "new" = "default") => {
      setAttemptedSubmit(true);
      setServerErrors([]);

      const previousServerErrorIds = new Set(serverErrors.map((i) => i.id));
      const blocking = reviewIssues.filter(
        (i) => i.type === "blocking" && !previousServerErrorIds.has(i.id),
      );
      if (blocking.length > 0) {
        const firstTarget = blocking[0]?.targetId || blocking[0]?.fieldId;
        if (firstTarget) {
          focusErrorTarget(firstTarget);
        }
        return;
      }

      if (negativeStockWarnings.length > 0 && !confirmNegativeStock) {
        setError(
          "Insufficient stock for one or more items. Check 'Confirm negative stock' above or reduce quantities.",
        );
        return;
      }

      if (
        flow.id === "purchase" &&
        threeWayRequiresOverride &&
        !overrideReason.trim()
      ) {
        setError(
          "3-way match variance exceeds configured tolerance. Enter an override reason in the Procurement Match bar before posting.",
        );
        return;
      }

      if (postInFlightRef.current || isPosting) return;
      postInFlightRef.current = true;
      setError(null);
      startPost(async () => {
        try {
          const res =
            mode === "amend" && initialVoucher?.voucher.id
              ? await amendFlowAction(
                  flow.id,
                  initialVoucher.voucher.id,
                  {
                    ...submission,
                    reminders,
                  },
                  { idempotencyKey: idempotencyKeyRef.current },
                )
              : await postFlowAction(
                  flow.id,
                  {
                    ...submission,
                    reminders,
                  },
                  {
                    draftVoucherId:
                      mode === "edit-draft" ? savedVoucherId : undefined,
                    idempotencyKey: idempotencyKeyRef.current,
                  },
                );
          if (!res.ok) {
            idempotencyKeyRef.current =
              typeof crypto !== "undefined" &&
              typeof crypto.randomUUID === "function"
                ? crypto.randomUUID()
                : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
            const mapped = mapRawErrorToHuman(res.error);
            setServerErrors(mapped);
            setError(mapped.map((m) => m.plainMessage).join(" "));
            if (mapped[0]?.targetId) {
              focusErrorTarget(mapped[0].targetId);
            }
            return;
          }
          setSavedVoucherId(res.data.voucherId);
          setIsVoucherPosted(true);
          setSaveStatus("saved");
          setVoucherNumber(res.data.voucherNumber);

          if (submitMode === "send") {
            setSendDialogOpen(true);
          } else if (submitMode === "print") {
            window.open(`/vouchers/${res.data.voucherId}/print`, "_blank");
            router.push(`/vouchers/${res.data.voucherId}`);
          } else if (submitMode === "new") {
            router.push(`/vouchers/new?type=${flow.id}`);
            router.refresh();
          } else {
            setPostSuccessData({
              open: true,
              voucherId: res.data.voucherId,
              voucherNumber: res.data.voucherNumber,
              totalAmount:
                docCalculated.totals.grandTotal ||
                docCalculated.balanceDue ||
                preview?.total ||
                amount ||
                "0.00",
            });
          }
        } finally {
          postInFlightRef.current = false;
        }
      });
    },
    [
      amount,
      confirmNegativeStock,
      docCalculated.balanceDue,
      docCalculated.totals.grandTotal,
      flow.id,
      initialVoucher?.voucher.id,
      isPosting,
      mode,
      negativeStockWarnings.length,
      overrideReason,
      preview?.total,
      reminders,
      reviewIssues,
      threeWayRequiresOverride,
      router,
      savedVoucherId,
      serverErrors,
      submission,
    ],
  );

  /**
   * 20-second dirty autosave draft timer. Only fires in create/edit-draft when valid
   * lines + party exist and the user pauses editing for 20 seconds.
   */
  useEffect(() => {
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    if (
      mode === "amend" ||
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
    mode,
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

  const allExpanded = false;
  const handleToggleExpandAll = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleJumpToSection = (sectionId: VoucherSectionId) => {
    if (sectionId === "accounting") {
      setAccountingSheetOpen(true);
      return;
    }
    const el = document.getElementById(`section-${sectionId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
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
  }, [allExpanded, handlePost, handleSaveDraft, postBlockReason]);

  const entityBackLabel =
    flow.id === "sale"
      ? "Invoices"
      : flow.id === "sale-return"
        ? "Credit notes"
        : flow.id === "purchase"
          ? "Purchase bills"
          : flow.id === "purchase-return"
            ? "Debit notes"
            : flow.label;

  const postActionLabel =
    mode === "amend"
      ? "Post amendment"
      : flow.id === "sale"
        ? "Post Invoice"
        : flow.id === "sale-return"
          ? "Post Credit Note"
          : flow.id === "purchase"
            ? "Post Bill"
            : flow.id === "purchase-return"
              ? "Post Debit Note"
              : "Post";

  const isStudioWorkspaceEdit = flow.hasItems && paperMode !== "preview";

  const studioTitle =
    mode === "amend"
      ? `Amend ${flow.noun.toLowerCase()}`
      : mode === "edit-draft"
        ? `Edit ${flow.noun.toLowerCase()}`
        : flow.hasItems
          ? entityBackLabel
          : flow.label;

  const matchPanelCurrentLines = useMemo(
    () =>
      items
        .filter((line) => !isBlankFlowLine(line))
        .map((l) => ({
          stockItemId: l.stockItemId,
          description: l.description,
          quantity: l.quantity,
          rate: l.rate,
        })),
    [items],
  );

  const cpcSummaryForInspector = useMemo(() => {
    if (!cpcContext?.enabled) return null;
    const headerCostCentreName =
      cpcContext.costCentres.find((c) => c.id === defaultCostCentreId)?.name ??
      null;
    const headerProfitCentreName =
      cpcContext.profitCentres.find((p) => p.id === defaultProfitCentreId)
        ?.name ?? null;
    const nonBlankItems = items.filter((l) => !isBlankFlowLine(l));
    const totalLinesCount = flow.hasItems
      ? nonBlankItems.length
      : journal.length;
    const allocatedLinesCount = flow.hasItems
      ? nonBlankItems.filter(
          (l) =>
            Boolean(defaultCostCentreId) ||
            Boolean(defaultProfitCentreId) ||
            Boolean(l.profitCentreId) ||
            (l.costCentreAllocations?.length ?? 0) > 0,
        ).length
      : journal.filter(
          (j) =>
            Boolean(defaultCostCentreId) ||
            Boolean(defaultProfitCentreId) ||
            Boolean(j.profitCentreId) ||
            (j.costCentreAllocations?.length ?? 0) > 0,
        ).length;
    return {
      enabled: true,
      headerCostCentreName,
      headerProfitCentreName,
      splitByLine,
      allocatedLinesCount,
      totalLinesCount,
    };
  }, [
    cpcContext?.costCentres,
    cpcContext?.enabled,
    cpcContext?.profitCentres,
    defaultCostCentreId,
    defaultProfitCentreId,
    flow.hasItems,
    items,
    journal,
    splitByLine,
  ]);

  const visibleCpcWarnings = useMemo(
    () =>
      cpcWarnings.filter(
        (w) =>
          !dismissedCpcWarningKeys[`${w.dimension}:${w.code}:${w.suggestedId}`],
      ),
    [cpcWarnings, dismissedCpcWarningKeys],
  );

  const handleApplyLastVoucher = useCallback(() => {
    if (!lastVoucherPrompt || lastVoucherPrompt.items.length === 0) return;
    setAiUndoSnapshot({
      partyAccountId,
      date,
      dueDate: dueDateOverride,
      paymentTermsDays,
      items: [...items],
      lineMeta: { ...lineMeta },
      amount,
      pos: placeOfSupplyStateCode,
      overallDiscount,
      discountMode,
    });
    setIsAiSuggested(true);
    setAiFilledFields({});
    const mappedLines: FlowLine[] = lastVoucherPrompt.items.map((itm) => {
      const matchedTax =
        taxRates.find((t) => Number(t.rate) === 18) ?? taxRates[0];
      return {
        key: `item-${crypto.randomUUID()}`,
        accountId: defaultLedger,
        description: itm.description,
        quantity: itm.quantity || "1",
        rate: itm.rate || "0.00",
        discount: itm.discount || "0.00",
        stockItemId: itm.stockItemId,
        taxRateId: matchedTax?.id ?? null,
      };
    });
    setItems(mappedLines);
    setSaveStatus("dirty");
  }, [
    amount,
    date,
    defaultLedger,
    discountMode,
    dueDateOverride,
    items,
    lastVoucherPrompt,
    lineMeta,
    overallDiscount,
    partyAccountId,
    paymentTermsDays,
    placeOfSupplyStateCode,
    taxRates,
  ]);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      {(mode === "amend" || mode === "edit-draft") && initialVoucher && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-2 text-xs sm:px-6 voucher-no-print print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="warning-light">
              {mode === "amend"
                ? `Amending ${initialVoucher.voucher.voucherNumber}`
                : "Editing draft"}
            </Badge>
            <span className="text-muted-foreground">
              {mode === "amend"
                ? "Posting atomically reverses the original entry and records this amended entry."
                : "Make your changes, then save the draft or post to the ledger."}
            </span>
          </div>
          {onCancelMode && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onCancelMode}
            >
              {mode === "amend" ? "Cancel amendment" : "Back to draft details"}
            </Button>
          )}
        </div>
      )}
      <EntryStudio
        title={studioTitle}
        onBack={() =>
          router.push(
            flow.id === "sale"
              ? "/sales/invoices"
              : flow.id === "purchase"
                ? "/purchases/bills"
                : "/vouchers",
          )
        }
        status={isVoucherPosted ? "posted" : "draft"}
        saveStatus={saveStatus}
        lastSavedAt={lastSavedAt}
        reviewIssues={reviewIssues}
        hasAttemptedSubmit={attemptedSubmit}
        onFixWithIndi={handleOpenFixWithIndi}
        fixableCount={fixableCount}
        isPosting={isPosting}
        isSavingDraft={isSavingDraft}
        canPost={true}
        showSaveDraft={mode !== "amend"}
        showPostOptions={mode !== "amend"}
        primaryActionLabel={mode === "amend" ? "Post amendment" : "Post"}
        primaryPendingLabel={mode === "amend" ? "Amending..." : "Posting..."}
        onSaveDraft={handleSaveDraft}
        onPost={(opts) => {
          if (opts?.andSend) handlePost("send");
          else if (opts?.andPrint) handlePost("print");
          else if (opts?.andNew) handlePost("new");
          else handlePost("default");
        }}
        onOpenTemplates={() => setTemplateGalleryOpen(true)}
        onOpenCustomizePdf={() => {
          setStudioTab("theme");
          setLeftSidebarOpen(true);
        }}
        leftSidebarOpen={leftSidebarOpen}
        onLeftSidebarOpenChange={setLeftSidebarOpen}
        paperMode={paperMode}
        onPaperModeChange={(nextMode) => {
          setPaperMode(nextMode);
          if (nextMode === "thermal-80") {
            updateStyleWithHistory((prev) => ({
              ...prev,
              templateId: "thermal-pos-80mm",
            }));
          } else if (nextMode === "a5") {
            updateStyleWithHistory((prev) => ({
              ...prev,
              templateId: "minimal-service-proforma",
            }));
          } else if (
            nextMode === "a4" &&
            (styleConfig.templateId === "thermal-pos-80mm" ||
              styleConfig.templateId === "minimal-service-proforma")
          ) {
            updateStyleWithHistory((prev) => ({
              ...prev,
              templateId: "modern-gst-a4",
            }));
          }
          if (nextMode === "preview") {
            setInspectMode(false);
            setLeftSidebarOpen(false);
          }
        }}
        canUndo={studioHistory.canUndo}
        canRedo={studioHistory.canRedo}
        onUndo={() => studioHistory.undo()}
        onRedo={() => studioHistory.redo()}
        inspectMode={inspectMode}
        onToggleInspectMode={() => setInspectMode((p) => !p)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onReplayTour={handleReplayTour}
        onPrintPreview={() => window.print()}
        onChangeVoucherType={
          mode === "create" ? () => router.push("/vouchers/new") : undefined
        }
        templateId={styleConfig.templateId}
        currentPage={currentPage}
        totalPages={paginated.pages.length}
        onPageChange={setCurrentPage}
        fullWidthEdit={isStudioWorkspaceEdit}
        hideCommitActions={isStudioWorkspaceEdit}
        fullWidthFooter={
          isStudioWorkspaceEdit ? (
            <VoucherStickyCommitBar
              itemCount={items.filter((l) => !isBlankFlowLine(l)).length}
              taxableAmount={docCalculated.totals.taxableAmount}
              taxAmount={docCalculated.totals.totalTax}
              grandTotal={docCalculated.totals.grandTotal}
              isSavingDraft={isSavingDraft}
              isPosting={isPosting}
              showSaveDraft={mode !== "amend"}
              showPostOptions={mode !== "amend"}
              primaryActionLabel={postActionLabel}
              onSaveDraft={handleSaveDraft}
              onPost={(opts) => {
                if (opts?.andSend) handlePost("send");
                else if (opts?.andPrint) handlePost("print");
                else if (opts?.andNew) handlePost("new");
                else handlePost("default");
              }}
            />
          ) : undefined
        }
        leftSidebar={
          <StudioSidebar
            activeTab={studioTab}
            onActiveTabChange={setStudioTab}
            sections={studioSections}
            selectedSectionId={selectedSectionId}
            onSelectSection={(id) => {
              setSelectedSectionId(id);
              if (
                id === "header" ||
                id === "party" ||
                id === "items" ||
                id === "tax-totals"
              ) {
                handleJumpToSection(id);
              }
            }}
            onToggleSectionVisibility={handleToggleStudioSection}
            renderSectionInspector={(secId) => {
              if (secId === "header") {
                return (
                  <div className="flex flex-col gap-3 text-xs">
                    <span className="font-medium text-foreground">
                      Logo placement
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(["left", "right", "hidden"] as const).map((pos) => (
                        <Button
                          key={pos}
                          type="button"
                          variant="tertiary"
                          size="sm"
                          shape="control"
                          onClick={() =>
                            updateStyleWithHistory((prev) => ({
                              ...prev,
                              logoPosition: pos,
                            }))
                          }
                          className={
                            styleConfig.logoPosition === pos
                              ? "h-7 rounded-md bg-primary/12 px-2 py-1.5 font-medium capitalize text-primary"
                              : "h-7 rounded-md bg-surface-secondary px-2 py-1.5 capitalize text-muted-foreground hover:text-foreground"
                          }
                        >
                          {pos}
                        </Button>
                      ))}
                    </div>
                  </div>
                );
              }
              return (
                <div className="flex flex-col gap-2 text-xs text-muted-foreground">
                  <p>
                    Click directly on the canvas to edit this section inline.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    shape="control"
                    onClick={() => setStudioTab("theme")}
                  >
                    Open Theme &amp; Style
                  </Button>
                </div>
              );
            }}
            themeContent={
              <div className="flex flex-col gap-4 text-xs">
                <div className="flex flex-col gap-1.5">
                  <span className="font-medium text-foreground">Template</span>
                  <div className="grid grid-cols-1 gap-1.5">
                    {(
                      [
                        { id: "modern-gst-a4", label: "Modern GST A4" },
                        { id: "classic-tally-gst", label: "Classic Tally GST" },
                        {
                          id: "minimal-service-proforma",
                          label: "Minimal Service",
                        },
                        { id: "thermal-pos-80mm", label: "Thermal POS 80mm" },
                      ] as const
                    ).map((tpl) => (
                      <Button
                        key={tpl.id}
                        type="button"
                        variant="tertiary"
                        size="sm"
                        shape="control"
                        inlineSize="fill"
                        onClick={() =>
                          updateStyleWithHistory((prev) => ({
                            ...prev,
                            templateId: tpl.id,
                          }))
                        }
                        className={
                          styleConfig.templateId === tpl.id
                            ? "h-8 justify-start rounded-md bg-primary/12 px-2.5 py-2 text-left font-medium text-primary"
                            : "h-8 justify-start rounded-md bg-surface-secondary px-2.5 py-2 text-left text-foreground hover:bg-surface-hover"
                        }
                      >
                        {tpl.label}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="font-medium text-foreground">
                    Paper density
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(["compact", "default", "spacious"] as const).map((d) => (
                      <Button
                        key={d}
                        type="button"
                        variant="tertiary"
                        size="sm"
                        shape="control"
                        onClick={() =>
                          updateStyleWithHistory((prev) => ({
                            ...prev,
                            density: d,
                          }))
                        }
                        className={
                          (styleConfig.density ?? "default") === d
                            ? "h-7 rounded-md bg-primary/12 px-2 py-1.5 font-medium capitalize text-primary"
                            : "h-7 rounded-md bg-surface-secondary px-2 py-1.5 capitalize text-muted-foreground hover:text-foreground"
                        }
                      >
                        {d}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            }
            booksContent={
              <SettingsRail
                flow={flow}
                companyProfile={companyProfile}
                numberingSeries={resolvedSeriesPrefix}
                selectedPartyName={party?.name ?? null}
                styleConfig={styleConfig}
                onStyleConfigChange={(next) =>
                  updateStyleWithHistory(() => next)
                }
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
                supplyCategory={supplyCategory}
                onSupplyCategoryChange={(cat) => {
                  setSupplyCategory(cat as SupplyCategory);
                  setSaveStatus("dirty");
                }}
                copyLabel={copyLabel}
                onCopyLabelChange={(l) => {
                  setCopyLabel(l as PrintCopyLabel);
                  setSaveStatus("dirty");
                }}
                reverseCharge={reverseCharge}
                onReverseChargeChange={(val) => {
                  setReverseCharge(val);
                  setSaveStatus("dirty");
                }}
                taxInclusive={taxInclusive}
                onTaxInclusiveChange={(val) => {
                  setTaxInclusive(val);
                  setSaveStatus("dirty");
                }}
                autoRoundOff={autoRoundOff}
                onAutoRoundOffChange={(val) => {
                  setAutoRoundOff(val);
                  setSaveStatus("dirty");
                }}
                godowns={godowns}
                selectedGodownId={selectedGodownId}
                onGodownChange={handleGodownChange}
                onOpenTemplatesGallery={() => setTemplateGalleryOpen(true)}
                cpcSummary={cpcSummaryForInspector}
                customizePdfOpen={customizePdfOpen}
                onCustomizePdfOpenChange={setCustomizePdfOpen}
                hasPartyOrNotRequired={hasPartyOrNotRequired}
                hasVoucherNumber={
                  Boolean(voucherNumber.trim()) && voucherNumberUnique
                }
                hasValidLines={hasValidLines}
                mobileOpen={mobileSettingsOpen}
                onMobileOpenChange={setMobileSettingsOpen}
              />
            }
          />
        }
        importAction={
          (flow.id === "purchase" || flow.id === "sale") &&
          mode === "create" ? (
            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    shape="control"
                    className="whitespace-nowrap"
                  />
                }
              >
                <span>
                  {flow.id === "purchase"
                    ? "Import PO / GRN"
                    : salesSourceLabel
                      ? `Linked: ${salesSourceLabel}`
                      : "Import SO / Challan"}
                </span>
              </PopoverTrigger>
              <PopoverPopup align="start" className="w-96 max-w-[90vw] p-3">
                {flow.id === "purchase" ? (
                  <PurchaseBillMatchPanel
                    supplierAccountId={partyAccountId}
                    initialPoId={initialPoId}
                    initialGrnId={initialGrnId}
                    currentLines={matchPanelCurrentLines}
                    procurementLink={procurementLink}
                    overrideReason={overrideReason}
                    onOverrideReasonChange={setOverrideReason}
                    onApplyImported={handleApplyImportedProcurement}
                    onClearLink={() => {
                      setProcurementLink(null);
                      setOverrideReason("");
                      setThreeWayRequiresOverride(false);
                      setCpcConflictPrompt(null);
                    }}
                    onRequiresOverrideChange={setThreeWayRequiresOverride}
                  />
                ) : (
                  <SalesInvoiceMatchPanel
                    customerAccountId={partyAccountId}
                    initialSoId={initialSoId}
                    initialDeliveryNoteId={initialDeliveryNoteId}
                    linkedLabel={salesSourceLabel}
                    onApplyImported={handleApplyImportedSalesSources}
                    onClearLink={() => {
                      setSalesOrderId(null);
                      setDeliveryNoteId(null);
                      setSalesSourceLabel(null);
                      setCpcConflictPrompt(null);
                    }}
                  />
                )}
              </PopoverPopup>
            </Popover>
          ) : undefined
        }
        entryModeControl={
          flow.hasItems && (flow.id === "sale" || flow.id === "purchase") ? (
            <div
              role="group"
              aria-label="Entry supply type"
              className="hidden items-center rounded-full bg-surface-secondary p-0.5 sm:inline-flex"
            >
              <Button
                type="button"
                size="sm"
                variant={!isServiceVoucher ? "secondary" : "tertiary"}
                shape="pill"
                onClick={() => {
                  setIsServiceVoucher(false);
                  setSaveStatus("dirty");
                }}
                className="h-6 px-2.5 text-xs"
              >
                Goods
              </Button>
              <Button
                type="button"
                size="sm"
                variant={isServiceVoucher ? "secondary" : "tertiary"}
                shape="pill"
                onClick={() => {
                  setIsServiceVoucher(true);
                  setSaveStatus("dirty");
                }}
                className="h-6 px-2.5 text-xs"
              >
                Service
              </Button>
            </div>
          ) : undefined
        }
        mobileFormContent={
          <MobileForm
            blueprint={blueprint}
            voucherNumber={voucherNumber}
            date={date}
            parties={allParties}
            selectedPartyId={partyAccountId}
            onSelectPartyId={handleSelectParty}
            items={items}
            onLinesChange={(newLines) => {
              setItems(newLines);
              setSaveStatus("dirty");
            }}
            onAddItem={() => {
              setItems((prev) => [
                ...prev,
                {
                  key: `item-${crypto.randomUUID()}`,
                  accountId: partyAccountId || "",
                  description: "",
                  quantity: "1",
                  rate: "0.00",
                  discount: "0.00",
                  stockItemId: null,
                  taxRateId: null,
                },
              ]);
              setSaveStatus("dirty");
            }}
            totalAmount={docCalculated.balanceDue}
            onOpenPaperPreview={() => window.print()}
            onPost={() => handlePost("default")}
            onSaveDraft={handleSaveDraft}
            isPosting={isPosting}
            canPost={!postBlockReason}
          />
        }
        railContent={
          <SettingsRail
            flow={flow}
            companyProfile={companyProfile}
            numberingSeries={resolvedSeriesPrefix}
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
            supplyCategory={supplyCategory}
            onSupplyCategoryChange={(cat) => {
              setSupplyCategory(cat as SupplyCategory);
              setSaveStatus("dirty");
            }}
            copyLabel={copyLabel}
            onCopyLabelChange={(l) => {
              setCopyLabel(l as PrintCopyLabel);
              setSaveStatus("dirty");
            }}
            reverseCharge={reverseCharge}
            onReverseChargeChange={(val) => {
              setReverseCharge(val);
              setSaveStatus("dirty");
            }}
            taxInclusive={taxInclusive}
            onTaxInclusiveChange={(val) => {
              setTaxInclusive(val);
              setSaveStatus("dirty");
            }}
            autoRoundOff={autoRoundOff}
            onAutoRoundOffChange={(val) => {
              setAutoRoundOff(val);
              setSaveStatus("dirty");
            }}
            godowns={godowns}
            selectedGodownId={selectedGodownId}
            onGodownChange={handleGodownChange}
            onOpenTemplatesGallery={() => setTemplateGalleryOpen(true)}
            cpcSummary={cpcSummaryForInspector}
            customizePdfOpen={customizePdfOpen}
            onCustomizePdfOpenChange={setCustomizePdfOpen}
            hasPartyOrNotRequired={hasPartyOrNotRequired}
            hasVoucherNumber={
              Boolean(voucherNumber.trim()) && voucherNumberUnique
            }
            hasValidLines={hasValidLines}
            mobileOpen={mobileSettingsOpen}
            onMobileOpenChange={setMobileSettingsOpen}
          />
        }
      >
        {isAiSuggested && (
          <div
            data-testid="ai-autofill-banner"
            className="voucher-no-print mb-3 flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-badge-ai px-3.5 py-2 text-body text-badge-ai-foreground"
          >
            <div className="flex items-center gap-2">
              <SparklesIcon className="size-4 shrink-0" />
              <Badge variant="info-light">AI Auto-filled</Badge>
              <span className="text-caption text-foreground">
                Assistant populated invoice fields. Review before posting.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleUndoAiSuggestion}
                data-testid="ai-autofill-undo"
                className="gap-1.5 rounded-control"
              >
                <UndoIcon className="size-3.5" />
                <span>Undo</span>
              </Button>
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={() => {
                  setIsAiSuggested(false);
                  setAiFilledFields({});
                  setAiUndoSnapshot(null);
                }}
                aria-label="Accept AI changes"
                className="gap-1 rounded-control"
              >
                <XIcon className="size-3.5" />
                <span>Keep</span>
              </Button>
            </div>
          </div>
        )}

        {negativeStockWarnings.length > 0 && (
          <div
            role="status"
            data-testid="negative-stock-warning"
            className="voucher-no-print mb-4 rounded-sm border border-warning/40 bg-warning/10 px-4 py-3 text-xs text-warning-foreground flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex flex-col gap-0.5">
              <span className="font-semibold">Insufficient stock warning</span>
              <span>
                {negativeStockWarnings
                  .map(
                    (w) =>
                      `${w.name} has ${w.available} available (selling ${w.requested})`,
                  )
                  .join("; ")}
                . Posting will make stock negative.
              </span>
            </div>
            <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
              <Checkbox
                checked={confirmNegativeStock}
                onCheckedChange={(checked) =>
                  setConfirmNegativeStock(checked === true)
                }
              />
              <span>Confirm negative stock</span>
            </label>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="voucher-no-print mb-4 rounded-sm border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs text-destructive flex items-center justify-between gap-3"
          >
            <span>{error}</span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setError(null)}
            >
              Dismiss
            </Button>
          </div>
        )}

        {!isStudioWorkspaceEdit &&
          (cpcContext?.enabled ||
            (flow.hasItems &&
              getVoucherSectionVisibility(flow.voucherType).godown &&
              godowns.length > 0)) && (
            <div
              data-testid="voucher-header-analysis-bar"
              data-print-hide=""
              className="voucher-no-print print:hidden order-last mt-4 flex w-full max-w-3xl flex-col gap-2 rounded-card bg-card px-4 py-2.5 text-xs shadow-container"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-foreground">
                    {cpcContext?.enabled
                      ? "Header defaults (Cost, Profit & Warehouse)"
                      : "Header defaults"}
                  </span>
                  {cpcProvenanceLabel && (
                    <Badge variant="outline">{cpcProvenanceLabel}</Badge>
                  )}
                  {(aiHeaderCc || aiHeaderPc) && (
                    <Badge variant="info-light">AI suggested</Badge>
                  )}
                  {cpcConflictPrompt && (
                    <div className="inline-flex flex-wrap items-center gap-1.5 rounded-control bg-muted px-2 py-1 text-xs text-foreground">
                      <span>
                        {cpcConflictPrompt.sourceLabel} specifies{" "}
                        {[
                          cpcConflictPrompt.costCentreName,
                          cpcConflictPrompt.profitCentreName,
                        ]
                          .filter(Boolean)
                          .join(" / ") || "different analysis"}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          if (cpcConflictPrompt.costCentreId) {
                            applyHeaderDefaultChange(
                              "costCentre",
                              cpcConflictPrompt.costCentreId,
                            );
                          }
                          if (cpcConflictPrompt.profitCentreId) {
                            applyHeaderDefaultChange(
                              "profitCentre",
                              cpcConflictPrompt.profitCentreId,
                            );
                          }
                          if (cpcConflictPrompt.lineOverrides?.length) {
                            const byKey = new Map(
                              cpcConflictPrompt.lineOverrides.map((o) => [
                                o.lineKey,
                                o,
                              ]),
                            );
                            setItems((prev) =>
                              prev.map((line) => {
                                const ov = byKey.get(line.key);
                                if (!ov) return line;
                                lineTouchedRef.current[line.key] = {};
                                return {
                                  ...line,
                                  ...(ov.accountId
                                    ? { accountId: ov.accountId }
                                    : {}),
                                  ...(ov.godownId !== undefined
                                    ? { godownId: ov.godownId }
                                    : {}),
                                  ...(ov.profitCentreId !== undefined
                                    ? {
                                        profitCentreId: ov.profitCentreId,
                                        profitCentreSource: ov.profitCentreId
                                          ? ("default" as const)
                                          : null,
                                      }
                                    : {}),
                                  ...(ov.costCentreAllocations !== undefined
                                    ? {
                                        costCentreAllocations:
                                          ov.costCentreAllocations,
                                      }
                                    : {}),
                                };
                              }),
                            );
                          }
                          setCpcProvenanceLabel(
                            `Applied from ${cpcConflictPrompt.sourceLabel}`,
                          );
                          setCpcConflictPrompt(null);
                          setSaveStatus("dirty");
                        }}
                      >
                        Apply from {cpcConflictPrompt.sourceLabel}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="tertiary"
                        onClick={() => setCpcConflictPrompt(null)}
                      >
                        Keep manual
                      </Button>
                    </div>
                  )}
                  {aiIntelSuggestion.recommendedCostCentreNa &&
                    !defaultCostCentreId && (
                      <Badge
                        variant="secondary"
                        title={aiIntelSuggestion.naReason ?? undefined}
                      >
                        Cost Centre: N/A (Inventory Stock)
                      </Badge>
                    )}
                  {cpcContext?.enabled &&
                    (aiIntelSuggestion.canSaveAsRule ||
                      aiHeaderCc ||
                      aiHeaderPc) &&
                    (defaultCostCentreId || defaultProfitCentreId) &&
                    savedLearnedRuleKey !==
                      `${flow.id}:${partyAccountId ?? ""}:${firstLineAccountId ?? ""}:${defaultCostCentreId ?? ""}:${defaultProfitCentreId ?? ""}` && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={savingLearnedRule}
                        loading={savingLearnedRule}
                        onClick={async () => {
                          setSavingLearnedRule(true);
                          const ruleKey = `${flow.id}:${partyAccountId ?? ""}:${firstLineAccountId ?? ""}:${defaultCostCentreId ?? ""}:${defaultProfitCentreId ?? ""}`;
                          const res = await saveLearnedCpcRuleAction({
                            ruleName: `${flow.label} rule${party?.name ? ` · ${party.name}` : ""}`,
                            voucherType: flow.id,
                            accountId: firstLineAccountId || null,
                            partyAccountId: partyAccountId || null,
                            stockItemId: firstStockItemId,
                            costCentreId: defaultCostCentreId,
                            profitCentreId: defaultProfitCentreId,
                          });
                          setSavingLearnedRule(false);
                          if (res.ok) {
                            setSavedLearnedRuleKey(ruleKey);
                            toastManager.add({
                              title: "Saved rule for future vouchers (Tier 0)",
                              type: "success",
                            });
                          } else {
                            toastManager.add({
                              title: res.error,
                              type: "error",
                            });
                          }
                        }}
                      >
                        <SparklesIcon className="size-3" aria-hidden="true" />
                        Remember for future
                      </Button>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {flow.hasItems &&
                    getVoucherSectionVisibility(flow.voucherType).godown &&
                    godowns.length > 0 && (
                      <div className="w-48">
                        <GodownPicker
                          id="header-default-godown"
                          godowns={godowns}
                          value={selectedGodownId}
                          allowClear
                          onValueChange={(nextWh) =>
                            applyHeaderDefaultChange("godown", nextWh || null)
                          }
                          placeholder="Default warehouse..."
                          size="sm"
                        />
                      </div>
                    )}
                  {cpcContext?.enabled &&
                    cpcContext.settings?.trackCostCentres && (
                      <div className="w-48">
                        <CostCentrePicker
                          costCentres={cpcContext.costCentres}
                          value={defaultCostCentreId}
                          aiSuggested={aiHeaderCc}
                          suggested={headerCcSuggestedProp}
                          onChange={(id) =>
                            applyHeaderDefaultChange("costCentre", id)
                          }
                          postingDate={date}
                          allowClear
                          placeholder="Default cost centre..."
                          onCreated={cpcContext.onCreateCostCentre}
                        />
                      </div>
                    )}
                  {cpcContext?.enabled &&
                    cpcContext.settings?.trackProfitCentres && (
                      <div className="w-48">
                        <ProfitCentrePicker
                          profitCentres={cpcContext.profitCentres}
                          value={defaultProfitCentreId}
                          aiSuggested={aiHeaderPc}
                          suggested={headerPcSuggestedProp}
                          onChange={(id) =>
                            applyHeaderDefaultChange("profitCentre", id)
                          }
                          postingDate={date}
                          allowClear
                          placeholder="Default profit centre..."
                          onCreated={cpcContext.onCreateProfitCentre}
                        />
                      </div>
                    )}
                  {(flow.id === "sale" ||
                    flow.id === "sale-return" ||
                    Boolean(salesperson)) && (
                    <Input
                      size="sm"
                      aria-label="Salesperson"
                      value={salesperson ?? ""}
                      onChange={(e) => {
                        setSalesperson(e.target.value || null);
                        setSaveStatus("dirty");
                      }}
                      placeholder="Salesperson..."
                      className="w-36 text-xs"
                    />
                  )}
                  {cpcContext?.enabled && flow.hasItems && (
                    <label className="flex items-center gap-1.5 ps-2 text-xs text-muted-foreground cursor-pointer">
                      <Switch
                        id="split-by-line-cpc-toggle"
                        aria-label="Split cost and profit centres by line"
                        checked={splitByLine}
                        onCheckedChange={(checked) =>
                          setSplitByLine(Boolean(checked))
                        }
                      />
                      <span className="whitespace-nowrap">Split by line</span>
                    </label>
                  )}
                </div>
              </div>
              {pendingHeaderApplyPrompt && (
                <div
                  data-testid="header-default-apply-strip"
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2"
                >
                  <span className="text-xs text-foreground">
                    Default{" "}
                    {pendingHeaderApplyPrompt.dimension === "costCentre"
                      ? "Cost Centre"
                      : pendingHeaderApplyPrompt.dimension === "profitCentre"
                        ? "Profit Centre"
                        : "Warehouse"}{" "}
                    updated to{" "}
                    <strong>{pendingHeaderApplyPrompt.nextLabel}</strong>.
                    Existing lines have custom values.
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={pendingHeaderApplyPrompt.blankCount === 0}
                      onClick={() => {
                        applyHeaderDefaultToLines(
                          pendingHeaderApplyPrompt.dimension,
                          pendingHeaderApplyPrompt.nextId,
                          "blank",
                        );
                        setPendingHeaderApplyPrompt(null);
                        setSaveStatus("dirty");
                      }}
                    >
                      Apply to blank lines only
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        applyHeaderDefaultToLines(
                          pendingHeaderApplyPrompt.dimension,
                          pendingHeaderApplyPrompt.nextId,
                          "all",
                        );
                        setPendingHeaderApplyPrompt(null);
                        setSaveStatus("dirty");
                      }}
                    >
                      Apply to all lines
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      onClick={() => setPendingHeaderApplyPrompt(null)}
                    >
                      Keep existing
                    </Button>
                  </div>
                </div>
              )}
              {visibleCpcWarnings.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border/60">
                  {visibleCpcWarnings.map((w) => {
                    const warnKey = `${w.dimension}:${w.code}:${w.suggestedId}`;
                    return (
                      <div
                        key={warnKey}
                        data-testid="cpc-mistake-pill"
                        className="inline-flex flex-wrap items-center gap-2 rounded-control bg-muted px-2.5 py-1 text-xs text-foreground"
                      >
                        <span>{w.message} — switch?</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            if (w.dimension === "cost_centre") {
                              applyHeaderDefaultChange(
                                "costCentre",
                                w.suggestedId,
                              );
                            } else {
                              applyHeaderDefaultChange(
                                "profitCentre",
                                w.suggestedId,
                              );
                            }
                          }}
                        >
                          Switch
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="tertiary"
                          onClick={() =>
                            setDismissedCpcWarningKeys((prev) => ({
                              ...prev,
                              [warnKey]: true,
                            }))
                          }
                        >
                          Dismiss
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

        {flow.hasItems ? (
          <div className="flex flex-col pb-12 gap-4">
            {(flow.id === "sale" || flow.id === "purchase") &&
              (isServiceVoucher || reverseCharge) && (
                <div className="voucher-no-print order-last flex flex-wrap items-center justify-between gap-3 rounded-card bg-card px-4 py-2 text-xs shadow-container">
                  <div className="flex items-center gap-2">
                    {isServiceVoucher && (
                      <Badge variant="info-light">Service entry (SAC)</Badge>
                    )}
                    {reverseCharge && (
                      <Badge variant="warning-light">
                        RCM Liability Active
                      </Badge>
                    )}
                  </div>
                  {isServiceVoucher && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Label
                        htmlFor="service-billing-mode"
                        className="text-xs text-muted-foreground"
                      >
                        Billing mode
                      </Label>
                      <Select
                        value={serviceBillingMode}
                        onValueChange={(v) =>
                          v &&
                          setServiceBillingMode(
                            v as "one_time" | "recurring" | "milestone",
                          )
                        }
                      >
                        <SelectTrigger
                          id="service-billing-mode"
                          size="sm"
                          className="w-36 text-xs"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="one_time">One-time</SelectItem>
                          <SelectItem value="recurring">Recurring</SelectItem>
                          <SelectItem value="milestone">Milestone</SelectItem>
                        </SelectContent>
                      </Select>
                      {serviceBillingMode === "milestone" && (
                        <Input
                          aria-label="Milestone label"
                          size="sm"
                          value={serviceMilestoneLabel}
                          onChange={(e) =>
                            setServiceMilestoneLabel(e.target.value)
                          }
                          placeholder="e.g. Phase 1 Sign-off"
                          className="w-44 text-xs"
                        />
                      )}
                    </div>
                  )}
                </div>
              )}
            {paginated.pages.map((pg) => (
              <Paper
                key={pg.pageNumber}
                fullWidth={isStudioWorkspaceEdit}
                templateId={styleConfig.templateId}
                accentColor={styleConfig.accentColor}
                density={styleConfig.density}
                pageNumber={pg.pageNumber}
                totalPages={paginated.pages.length}
                isPosted={isVoucherPosted}
                header={
                  !pg.isFirst ? (
                    <div className="flex items-center justify-between border-b border-paper-border pb-3 text-xs text-paper-muted">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-paper-foreground">
                          {companyProfile.tradeName ||
                            companyProfile.legalName ||
                            "Company"}
                        </span>
                        <span className="text-paper-muted">·</span>
                        <span className="tabular-nums lining-nums">
                          {voucherNumber}
                        </span>
                      </div>
                      <span className="tabular-nums lining-nums text-paper-muted">
                        Page {pg.pageNumber} of {pg.totalPages}
                      </span>
                    </div>
                  ) : (
                    <CanvasSection
                      id="header"
                      label="Header & Logo"
                      inspectMode={inspectMode}
                      selected={selectedSectionId === "header"}
                      onSelect={(secId) => {
                        setSelectedSectionId(secId);
                        setStudioTab("sections");
                      }}
                    >
                      <PageHeader
                        blueprint={blueprint}
                        companyProfile={companyProfile}
                        documentTitle={documentTitle}
                        onDocumentTitleChange={setDocumentTitle}
                        voucherNumber={voucherNumber}
                        onVoucherNumberChange={(v) => {
                          handleVoucherNumberChange(v);
                          setSaveStatus("dirty");
                        }}
                        voucherNumberUnique={voucherNumberUnique}
                        selectedCopyLabel={copyLabel}
                        onCopyLabelChange={setCopyLabel}
                        onEditBusinessProfile={() =>
                          setBusinessProfileOpen(true)
                        }
                        templateId={styleConfig.templateId}
                        accentColor={styleConfig.accentColor}
                        logoPosition={styleConfig.logoPosition}
                        reverseCharge={reverseCharge}
                        voucherStatus={
                          initialVoucher?.voucher.status ?? "draft"
                        }
                        isCancelled={Boolean(
                          initialVoucher?.voucher.isCancelled,
                        )}
                        workspaceMode={isStudioWorkspaceEdit}
                      />
                    </CanvasSection>
                  )
                }
                footer={
                  pg.isLast ? (
                    <div
                      className={cn(
                        isStudioWorkspaceEdit
                          ? "grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
                          : "mt-auto flex flex-col gap-4",
                      )}
                    >
                      <div
                        className={cn(
                          isStudioWorkspaceEdit
                            ? "lg:order-2 lg:col-span-5"
                            : "",
                        )}
                        id="section-tax-totals"
                      >
                        <TotalsStack
                          subtotal={docCalculated.totals.subtotal}
                          computedTotals={docCalculated.totals}
                          preview={preview}
                          discount={overallDiscount}
                          onDiscountChange={(d) => {
                            setOverallDiscount(d);
                            setAiFilledFields((prev) => ({
                              ...prev,
                              discount: false,
                            }));
                            setSaveStatus("dirty");
                          }}
                          discountMode={discountMode}
                          onDiscountModeChange={setDiscountMode}
                          effectiveDiscountAmount={
                            docCalculated.effectiveDiscountAmount
                          }
                          charges={charges}
                          onChargesChange={setCharges}
                          availableCharges={availableCharges}
                          onChargeCreated={handleChargeCreated}
                          chargeLedgerOptions={chargeLedgerOptions}
                          isPurchaseFlow={
                            flow.id === "purchase" ||
                            flow.id === "purchase-return"
                          }
                          tdsRate={tdsRate}
                          onTdsRateChange={setTdsRate}
                          tdsSectionCode={tdsSectionCode}
                          onTdsSectionChange={setTdsSectionCode}
                          tdsEffectiveRate={docCalculated.tdsEffectiveRate}
                          tdsPanMissing={docCalculated.tdsPanMissing}
                          tdsWarning={docCalculated.tdsWarning}
                          tcsRate={tcsRate}
                          onTcsRateChange={setTcsRate}
                          tcsSectionCode={tcsSectionCode}
                          onTcsSectionChange={setTcsSectionCode}
                          tcsEffectiveRate={docCalculated.tcsEffectiveRate}
                          tcsPanMissing={docCalculated.tcsPanMissing}
                          tcsWarning={docCalculated.tcsWarning}
                          landedCostTotal={docCalculated.landedCostTotal}
                          roundOff={docCalculated.totals.roundOff}
                          onRoundOffChange={(val) => {
                            setAutoRoundOff(false);
                            setRoundOff(val);
                            setSaveStatus("dirty");
                          }}
                          autoRoundOff={autoRoundOff}
                          onAutoRoundOffChange={(val) => {
                            setAutoRoundOff(val);
                            setSaveStatus("dirty");
                          }}
                          workspaceMode={isStudioWorkspaceEdit}
                          total={docCalculated.totals.grandTotal}
                          isInterState={docCalculated.isInterState}
                          taxInclusive={taxInclusive}
                          reverseCharge={reverseCharge}
                          amountPaid={amountPaidNow}
                          onAmountPaidChange={handleManualAmountPaidChange}
                          settlementMode={
                            supportsImmediateSettlement
                              ? settlementMode
                              : undefined
                          }
                          onSettlementModeChange={
                            supportsImmediateSettlement
                              ? handleSettlementModeChange
                              : undefined
                          }
                          settlementCashAccountId={cashAccountId}
                          onSettlementCashAccountChange={(accId) => {
                            setCashAccountId(accId);
                            setSaveStatus("dirty");
                          }}
                          cashAccounts={cashAccounts}
                          settlementLabel={settlementLabel}
                          balanceDue={docCalculated.balanceDue}
                          balanceInWords={docCalculated.balanceInWords}
                          templateId={styleConfig.templateId}
                          aiFilledDiscount={Boolean(aiFilledFields.discount)}
                        />
                      </div>

                      <div
                        className={cn(
                          isStudioWorkspaceEdit
                            ? "lg:order-1 lg:col-span-7"
                            : "",
                        )}
                      >
                        <FooterBlocks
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
                          companyProfile={companyProfile}
                          totalAmount={docCalculated.balanceDue}
                          voucherNumber={voucherNumber}
                          preview={preview}
                          hsnSummary={docCalculated.taxSummaryByHsn}
                          hsnCodes={Object.fromEntries(
                            Object.entries(lineMeta).map(([k, v]) => [
                              k,
                              v.hsnSac || "",
                            ]),
                          )}
                          paymentLinkUrl={onlinePayment.paymentLinkUrl}
                          onOpenBusinessProfile={() =>
                            setBusinessProfileOpen(true)
                          }
                          onOpenSignatureModal={() =>
                            setSignatureModalOpen(true)
                          }
                          blueprint={blueprint}
                          voucherType={flow.voucherType}
                          templateId={styleConfig.templateId}
                          showHsnSummary={styleConfig.showHsnSummary}
                          showBankDetails={styleConfig.showBankDetails}
                          showUpiQr={styleConfig.showUpiQr}
                          showSignatureBlock={styleConfig.showSignatureBlock}
                          showNotes={showNotesBlock}
                          showTerms={showTermsBlock}
                          workspaceMode={isStudioWorkspaceEdit}
                          isInterState={docCalculated.isInterState}
                        />
                      </div>
                    </div>
                  ) : null
                }
                meta={
                  pg.isFirst ? (
                    <div
                      id="section-party"
                      className={cn(
                        isStudioWorkspaceEdit
                          ? "grid shrink-0 grid-cols-1 items-start gap-6 lg:grid-cols-12"
                          : "flex shrink-0 flex-col gap-4",
                      )}
                    >
                      <div
                        className={cn(
                          isStudioWorkspaceEdit ? "lg:col-span-5" : "",
                        )}
                      >
                        <PartyBlock
                          blueprint={blueprint}
                          parties={allParties}
                          selectedPartyId={partyAccountId}
                          onSelectPartyId={handleSelectParty}
                          onOpenCreateParty={() => {
                            setNewPartyInitialName("");
                            setNewPartyOpen(true);
                          }}
                          onGstinAutofill={handleGstinAutofill}
                          billingAddress={billingAddress}
                          onBillingAddressChange={setBillingAddress}
                          shippingAddress={shippingAddress}
                          onShippingAddressChange={setShippingAddress}
                          hasShipTo={!sameAsBilling}
                          onToggleShipTo={(open) => setSameAsBilling(!open)}
                          placeOfSupplyStateCode={placeOfSupplyStateCode}
                          onPlaceOfSupplyChange={(c) => {
                            setPlaceOfSupplyStateCode(c);
                            setAiFilledFields((prev) => ({
                              ...prev,
                              pos: false,
                            }));
                            setSaveStatus("dirty");
                          }}
                          companyStateCode={companyProfile.stateCode ?? ""}
                          canRepeatLastSale={Boolean(
                            lastVoucherPrompt?.items.length,
                          )}
                          onRepeatLastSale={handleApplyLastVoucher}
                          error={fieldErrors["partyAccountId"]}
                          isInvalid={Boolean(
                            fieldErrors["partyAccountId"] ||
                            (attemptedSubmit && !hasPartyOrNotRequired),
                          )}
                          templateId={styleConfig.templateId}
                          aiFilledParty={Boolean(aiFilledFields.party)}
                          aiFilledPoS={Boolean(aiFilledFields.pos)}
                          workspaceMode={isStudioWorkspaceEdit}
                        />
                      </div>

                      <div
                        className={cn(
                          isStudioWorkspaceEdit ? "lg:col-span-7" : "",
                        )}
                      >
                        <DetailsGrid
                          issueDate={date}
                          onIssueDateChange={(d) => {
                            setDate(d);
                            setAiFilledFields((prev) => ({
                              ...prev,
                              dates: false,
                            }));
                            setSaveStatus("dirty");
                          }}
                          dueDate={computedDueDate}
                          onDueDateChange={(d) => {
                            setDueDateOverride(d);
                            setAiFilledFields((prev) => ({
                              ...prev,
                              dates: false,
                            }));
                            setSaveStatus("dirty");
                          }}
                          creditDays={paymentTermsDays}
                          onCreditDaysChange={handleCreditDaysChange}
                          amountDue={docCalculated.balanceDue}
                          reference={reference}
                          onReferenceChange={(r) => {
                            setReference(r);
                            setSaveStatus("dirty");
                          }}
                          poNumber={poNumber}
                          onPoNumberChange={setPoNumber}
                          transportDetails={transportDetails}
                          onTransportDetailsChange={setTransportDetails}
                          blueprint={blueprint}
                          voucherType={flow.voucherType}
                          originalInvoiceNumber={originalInvoiceNumber}
                          onOriginalInvoiceNumberChange={
                            setOriginalInvoiceNumber
                          }
                          originalInvoiceDate={originalInvoiceDate}
                          onOriginalInvoiceDateChange={setOriginalInvoiceDate}
                          originalInvoiceValue={originalInvoiceValue}
                          onOriginalInvoiceValueChange={setOriginalInvoiceValue}
                          noteReasonCode={noteReasonCode}
                          onNoteReasonCodeChange={setNoteReasonCode}
                          templateId={styleConfig.templateId}
                          aiFilledDates={Boolean(aiFilledFields.dates)}
                          taxInclusive={taxInclusive}
                          onTaxInclusiveChange={(v) => {
                            setTaxInclusive(v);
                            setSaveStatus("dirty");
                          }}
                          workspaceMode={isStudioWorkspaceEdit}
                        />
                      </div>
                    </div>
                  ) : null
                }
              >
                {!pg.isFirst ? (
                  <div
                    id="section-items"
                    className="flex-1 min-h-36 overflow-visible"
                  >
                    <LineTable
                      lines={pg.items}
                      allLines={items}
                      pageStartIndex={pg.startIndex}
                      onLinesChange={(newSubLines) => {
                        const next = [...items];
                        next.splice(
                          pg.startIndex,
                          pg.items.length,
                          ...newSubLines,
                        );
                        handleSmartItemsChange(next);
                      }}
                      lineMeta={lineMeta}
                      onLineMetaChange={setLineMeta}
                      stockItems={allStockItems}
                      accounts={accounts}
                      flowId={flow.id}
                      postingDate={date}
                      taxRates={taxRates}
                      defaultLedgerId={defaultLedger}
                      defaultTaxRateId={taxRates[0]?.id}
                      defaultProfitCentreId={defaultProfitCentreId}
                      defaultCostCentreId={defaultCostCentreId}
                      onOpenCreateItem={handleOpenCreateItem}
                      fieldErrors={fieldErrors}
                      stockItemsError={stockItemsError}
                      onRetryStockItems={() => router.refresh()}
                      templateId={styleConfig.templateId}
                      cpcContext={cpcContextWithSuggestions}
                      cpcTier={cpcTier}
                      statisticalTrackingEnabled={statisticalTrackingEnabled}
                      splitByLine={splitByLine}
                      godowns={godowns}
                      selectedGodownId={selectedGodownId}
                      multiGodownEnabled={isMultiGodown}
                      onCopyDimensionsToAll={handleCopyDimensionsToAll}
                      smartLineBundlesByKey={smartLineBundlesByKey}
                      dismissedLineSuggestionKeys={dismissedLineSuggestionKeys}
                      onSmartFillUnassigned={handleSmartFillUnassigned}
                      smartFillLoading={smartFillLoading}
                      onAcceptLineSuggestion={handleAcceptLineSuggestion}
                      onAcceptAndRememberLineRule={
                        handleAcceptAndRememberLineRule
                      }
                      onDismissLineSuggestion={handleDismissLineSuggestion}
                    />
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 flex-1 min-h-0">
                    {isStudioWorkspaceEdit && pendingHeaderApplyPrompt && (
                      <div
                        data-testid="header-default-apply-strip"
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-secondary/70 px-3 py-2 text-xs voucher-no-print"
                      >
                        <span className="text-foreground">
                          Default{" "}
                          {pendingHeaderApplyPrompt.dimension === "costCentre"
                            ? "Cost Centre"
                            : pendingHeaderApplyPrompt.dimension ===
                                "profitCentre"
                              ? "Profit Centre"
                              : "Warehouse"}{" "}
                          updated to{" "}
                          <strong>{pendingHeaderApplyPrompt.nextLabel}</strong>.
                          Existing lines have custom values.
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={pendingHeaderApplyPrompt.blankCount === 0}
                            onClick={() => {
                              applyHeaderDefaultToLines(
                                pendingHeaderApplyPrompt.dimension,
                                pendingHeaderApplyPrompt.nextId,
                                "blank",
                              );
                              setPendingHeaderApplyPrompt(null);
                              setSaveStatus("dirty");
                            }}
                          >
                            Apply to blank lines only
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              applyHeaderDefaultToLines(
                                pendingHeaderApplyPrompt.dimension,
                                pendingHeaderApplyPrompt.nextId,
                                "all",
                              );
                              setPendingHeaderApplyPrompt(null);
                              setSaveStatus("dirty");
                            }}
                          >
                            Apply to all lines
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            onClick={() => setPendingHeaderApplyPrompt(null)}
                          >
                            Keep existing
                          </Button>
                        </div>
                      </div>
                    )}

                    {isStudioWorkspaceEdit && visibleCpcWarnings.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 voucher-no-print">
                        {visibleCpcWarnings.map((w) => {
                          const warnKey = `${w.dimension}:${w.code}:${w.suggestedId}`;
                          return (
                            <div
                              key={warnKey}
                              data-testid="cpc-mistake-pill"
                              className="inline-flex flex-wrap items-center gap-2 rounded-control bg-muted px-2.5 py-1 text-xs text-foreground"
                            >
                              <span>{w.message}</span>
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  if (w.dimension === "cost_centre") {
                                    applyHeaderDefaultChange(
                                      "costCentre",
                                      w.suggestedId,
                                    );
                                  } else {
                                    applyHeaderDefaultChange(
                                      "profitCentre",
                                      w.suggestedId,
                                    );
                                  }
                                }}
                              >
                                Switch
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="tertiary"
                                onClick={() =>
                                  setDismissedCpcWarningKeys((prev) => ({
                                    ...prev,
                                    [warnKey]: true,
                                  }))
                                }
                              >
                                Dismiss
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div
                      id="section-items"
                      className="flex-1 min-h-36 overflow-visible"
                    >
                      <LineTable
                        lines={pg.items}
                        allLines={items}
                        pageStartIndex={pg.startIndex}
                        onLinesChange={(newLines) => {
                          if (pg.totalPages === 1) {
                            handleSmartItemsChange(newLines);
                          } else {
                            const next = [...items];
                            next.splice(
                              pg.startIndex,
                              pg.items.length,
                              ...newLines,
                            );
                            handleSmartItemsChange(next);
                          }
                        }}
                        lineMeta={lineMeta}
                        onLineMetaChange={setLineMeta}
                        stockItems={allStockItems}
                        accounts={accounts}
                        flowId={flow.id}
                        postingDate={date}
                        taxRates={taxRates}
                        defaultLedgerId={defaultLedger}
                        defaultTaxRateId={taxRates[0]?.id}
                        defaultProfitCentreId={defaultProfitCentreId}
                        defaultCostCentreId={defaultCostCentreId}
                        onOpenCreateItem={handleOpenCreateItem}
                        fieldErrors={fieldErrors}
                        stockItemsError={stockItemsError}
                        onRetryStockItems={() => router.refresh()}
                        templateId={styleConfig.templateId}
                        cpcContext={cpcContextWithSuggestions}
                        cpcTier={cpcTier}
                        statisticalTrackingEnabled={statisticalTrackingEnabled}
                        splitByLine={splitByLine}
                        godowns={godowns}
                        selectedGodownId={selectedGodownId}
                        multiGodownEnabled={isMultiGodown}
                        onCopyDimensionsToAll={handleCopyDimensionsToAll}
                        smartLineBundlesByKey={smartLineBundlesByKey}
                        dismissedLineSuggestionKeys={
                          dismissedLineSuggestionKeys
                        }
                        onSmartFillUnassigned={handleSmartFillUnassigned}
                        smartFillLoading={smartFillLoading}
                        onAcceptLineSuggestion={handleAcceptLineSuggestion}
                        onAcceptAndRememberLineRule={
                          handleAcceptAndRememberLineRule
                        }
                        onDismissLineSuggestion={handleDismissLineSuggestion}
                        taxInclusive={taxInclusive}
                        headerActions={
                          isStudioWorkspaceEdit &&
                          (cpcContext?.enabled ||
                            (getVoucherSectionVisibility(flow.voucherType)
                              .godown &&
                              godowns.length > 0) ||
                            flow.id === "sale" ||
                            flow.id === "sale-return") ? (
                            <Popover>
                              <PopoverTrigger
                                render={
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    shape="control"
                                    data-testid="line-defaults-popover-trigger"
                                  >
                                    <SlidersIcon
                                      className="size-3.5"
                                      aria-hidden="true"
                                    />
                                    <span>Defaults</span>
                                    {(() => {
                                      const count = [
                                        selectedGodownId,
                                        defaultCostCentreId,
                                        defaultProfitCentreId,
                                        salesperson,
                                      ].filter(Boolean).length;
                                      return count > 0 ? (
                                        <Badge
                                          variant="secondary"
                                          className="tabular-nums"
                                        >
                                          {count}
                                        </Badge>
                                      ) : null;
                                    })()}
                                  </Button>
                                }
                              />
                              <PopoverPopup
                                align="end"
                                className="w-96 max-w-screen-sm p-4 sm:w-lg"
                              >
                                <div className="flex flex-col gap-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-col gap-0.5">
                                      <span className="text-sm font-semibold text-foreground">
                                        Line item defaults
                                      </span>
                                      <span className="text-xs text-muted-foreground">
                                        Applied automatically to new line items
                                      </span>
                                    </div>
                                    {cpcProvenanceLabel && (
                                      <Badge variant="outline">
                                        {cpcProvenanceLabel}
                                      </Badge>
                                    )}
                                  </div>

                                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    {getVoucherSectionVisibility(
                                      flow.voucherType,
                                    ).godown &&
                                      godowns.length > 0 && (
                                        <div className="flex flex-col gap-1">
                                          <Label
                                            htmlFor="header-default-godown"
                                            className="text-xs text-muted-foreground"
                                          >
                                            Default warehouse
                                          </Label>
                                          <GodownPicker
                                            id="header-default-godown"
                                            godowns={godowns}
                                            value={selectedGodownId}
                                            allowClear
                                            onValueChange={(nextWh) =>
                                              applyHeaderDefaultChange(
                                                "godown",
                                                nextWh || null,
                                              )
                                            }
                                            placeholder="Default warehouse..."
                                            size="sm"
                                            className="w-full"
                                          />
                                        </div>
                                      )}

                                    {cpcContext?.enabled &&
                                      cpcContext.settings?.trackCostCentres && (
                                        <div className="flex flex-col gap-1">
                                          <span className="text-xs text-muted-foreground">
                                            Default cost centre
                                          </span>
                                          <CostCentrePicker
                                            costCentres={cpcContext.costCentres}
                                            value={defaultCostCentreId}
                                            aiSuggested={aiHeaderCc}
                                            suggested={headerCcSuggestedProp}
                                            onChange={(id) =>
                                              applyHeaderDefaultChange(
                                                "costCentre",
                                                id,
                                              )
                                            }
                                            postingDate={date}
                                            allowClear
                                            placeholder="Default cost centre..."
                                            onCreated={
                                              cpcContext.onCreateCostCentre
                                            }
                                          />
                                        </div>
                                      )}

                                    {cpcContext?.enabled &&
                                      cpcContext.settings
                                        ?.trackProfitCentres && (
                                        <div className="flex flex-col gap-1">
                                          <span className="text-xs text-muted-foreground">
                                            Default profit centre
                                          </span>
                                          <ProfitCentrePicker
                                            profitCentres={
                                              cpcContext.profitCentres
                                            }
                                            value={defaultProfitCentreId}
                                            aiSuggested={aiHeaderPc}
                                            suggested={headerPcSuggestedProp}
                                            onChange={(id) =>
                                              applyHeaderDefaultChange(
                                                "profitCentre",
                                                id,
                                              )
                                            }
                                            postingDate={date}
                                            allowClear
                                            placeholder="Default profit centre..."
                                            onCreated={
                                              cpcContext.onCreateProfitCentre
                                            }
                                          />
                                        </div>
                                      )}

                                    {(flow.id === "sale" ||
                                      flow.id === "sale-return" ||
                                      Boolean(salesperson)) && (
                                      <div className="flex flex-col gap-1">
                                        <Label
                                          htmlFor="defaults-salesperson-input"
                                          className="text-xs text-muted-foreground"
                                        >
                                          Salesperson
                                        </Label>
                                        <Input
                                          id="defaults-salesperson-input"
                                          size="sm"
                                          aria-label="Salesperson"
                                          value={salesperson ?? ""}
                                          onChange={(e) => {
                                            setSalesperson(
                                              e.target.value || null,
                                            );
                                            setSaveStatus("dirty");
                                          }}
                                          placeholder="Salesperson name..."
                                          className="w-full text-xs"
                                        />
                                      </div>
                                    )}
                                  </div>

                                  {cpcContext?.enabled && (
                                    <div className="flex items-start justify-between gap-3 border-t border-border pt-3">
                                      <div className="flex flex-col gap-0.5">
                                        <Label
                                          htmlFor="split-by-line-cpc-toggle"
                                          className="text-xs font-medium text-foreground"
                                        >
                                          Split by line
                                        </Label>
                                        <span className="text-xs text-muted-foreground">
                                          Allow different cost/profit centres
                                          per line item
                                        </span>
                                      </div>
                                      <Switch
                                        id="split-by-line-cpc-toggle"
                                        aria-label="Split cost and profit centres by line"
                                        checked={splitByLine}
                                        onCheckedChange={(checked) =>
                                          setSplitByLine(Boolean(checked))
                                        }
                                      />
                                    </div>
                                  )}

                                  {cpcConflictPrompt && (
                                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-2 text-xs text-foreground">
                                      <span>
                                        {cpcConflictPrompt.sourceLabel}{" "}
                                        specifies{" "}
                                        {[
                                          cpcConflictPrompt.costCentreName,
                                          cpcConflictPrompt.profitCentreName,
                                        ]
                                          .filter(Boolean)
                                          .join(" / ") || "different analysis"}
                                      </span>
                                      <div className="flex items-center gap-1.5">
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="secondary"
                                          onClick={() => {
                                            if (
                                              cpcConflictPrompt.costCentreId
                                            ) {
                                              applyHeaderDefaultChange(
                                                "costCentre",
                                                cpcConflictPrompt.costCentreId,
                                              );
                                            }
                                            if (
                                              cpcConflictPrompt.profitCentreId
                                            ) {
                                              applyHeaderDefaultChange(
                                                "profitCentre",
                                                cpcConflictPrompt.profitCentreId,
                                              );
                                            }
                                            setCpcProvenanceLabel(
                                              `Applied from ${cpcConflictPrompt.sourceLabel}`,
                                            );
                                            setCpcConflictPrompt(null);
                                            setSaveStatus("dirty");
                                          }}
                                        >
                                          Apply
                                        </Button>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="tertiary"
                                          onClick={() =>
                                            setCpcConflictPrompt(null)
                                          }
                                        >
                                          Keep manual
                                        </Button>
                                      </div>
                                    </div>
                                  )}

                                  {cpcContext?.enabled &&
                                    (aiIntelSuggestion.canSaveAsRule ||
                                      aiHeaderCc ||
                                      aiHeaderPc) &&
                                    (defaultCostCentreId ||
                                      defaultProfitCentreId) &&
                                    savedLearnedRuleKey !==
                                      `${flow.id}:${partyAccountId ?? ""}:${firstLineAccountId ?? ""}:${defaultCostCentreId ?? ""}:${defaultProfitCentreId ?? ""}` && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="secondary"
                                        disabled={savingLearnedRule}
                                        loading={savingLearnedRule}
                                        onClick={async () => {
                                          setSavingLearnedRule(true);
                                          const ruleKey = `${flow.id}:${partyAccountId ?? ""}:${firstLineAccountId ?? ""}:${defaultCostCentreId ?? ""}:${defaultProfitCentreId ?? ""}`;
                                          const res =
                                            await saveLearnedCpcRuleAction({
                                              ruleName: `${flow.label} rule${party?.name ? ` · ${party.name}` : ""}`,
                                              voucherType: flow.id,
                                              accountId:
                                                firstLineAccountId || null,
                                              partyAccountId:
                                                partyAccountId || null,
                                              stockItemId: firstStockItemId,
                                              costCentreId: defaultCostCentreId,
                                              profitCentreId:
                                                defaultProfitCentreId,
                                            });
                                          setSavingLearnedRule(false);
                                          if (res.ok) {
                                            setSavedLearnedRuleKey(ruleKey);
                                            toastManager.add({
                                              title:
                                                "Saved rule for future vouchers (Tier 0)",
                                              type: "success",
                                            });
                                          } else {
                                            toastManager.add({
                                              title: res.error,
                                              type: "error",
                                            });
                                          }
                                        }}
                                      >
                                        <SparklesIcon
                                          className="size-3"
                                          aria-hidden="true"
                                        />
                                        Remember for future
                                      </Button>
                                    )}
                                </div>
                              </PopoverPopup>
                            </Popover>
                          ) : undefined
                        }
                      />
                    </div>
                  </div>
                )}
              </Paper>
            ))}
            <LineDimensionFooter
              lines={items}
              flowId={flow.id}
              cpcContext={cpcContextWithSuggestions}
              godowns={godowns}
              accounts={accounts}
              stockItems={allStockItems}
              defaultProfitCentreId={defaultProfitCentreId}
              defaultCostCentreId={defaultCostCentreId}
              selectedGodownId={selectedGodownId}
              className="voucher-no-print print:hidden"
            />
          </div>
        ) : flow.id === "money-in" || flow.id === "money-out" ? (
          <Paper
            templateId={styleConfig.templateId}
            accentColor={styleConfig.accentColor}
            density={styleConfig.density}
            isPosted={isVoucherPosted}
          >
            <ReceiptPaper
              blueprint={blueprint}
              companyProfile={companyProfile}
              voucherNumber={voucherNumber}
              onVoucherNumberChange={(v) => {
                handleVoucherNumberChange(v);
                setSaveStatus("dirty");
              }}
              date={date}
              onDateChange={(d) => {
                setDate(d);
                setSaveStatus("dirty");
              }}
              parties={allParties}
              selectedPartyId={partyAccountId}
              onSelectPartyId={(id) => {
                setPartyAccountId(id);
                setSaveStatus("dirty");
              }}
              cashAccounts={cashAccounts}
              selectedCashAccountId={cashAccountId}
              onSelectCashAccountId={(id) => {
                setCashAccountId(id);
                setSaveStatus("dirty");
              }}
              amount={amount}
              onAmountChange={(amt) => {
                setAmount(amt);
                setSaveStatus("dirty");
              }}
              reference={reference}
              onReferenceChange={(r) => {
                setReference(r);
                setSaveStatus("dirty");
              }}
              openBills={openBills}
              allocated={allocated}
              onAllocatedChange={(alloc) => {
                setAllocated(alloc);
                setSaveStatus("dirty");
              }}
              narration={narration}
              onNarrationChange={(n) => {
                setNarration(n);
                setSaveStatus("dirty");
              }}
              selectedCopyLabel={copyLabel}
              onCopyLabelChange={setCopyLabel}
              cpcEnabled={Boolean(cpcContext?.enabled)}
              settlementRatios={settlementRatios}
              billRatiosByVoucherId={billRatiosByVoucherId}
            />
          </Paper>
        ) : flow.id === "transfer" ? (
          <Paper
            templateId={styleConfig.templateId}
            accentColor={styleConfig.accentColor}
            density={styleConfig.density}
            isPosted={isVoucherPosted}
          >
            <ContraPaper
              blueprint={blueprint}
              companyProfile={companyProfile}
              voucherNumber={voucherNumber}
              onVoucherNumberChange={(v) => {
                handleVoucherNumberChange(v);
                setSaveStatus("dirty");
              }}
              date={date}
              onDateChange={(d) => {
                setDate(d);
                setSaveStatus("dirty");
              }}
              cashAccounts={cashAccounts}
              fromAccountId={cashAccountId}
              onFromAccountIdChange={(id) => {
                setCashAccountId(id);
                setSaveStatus("dirty");
              }}
              toAccountId={toAccountId}
              onToAccountIdChange={(id) => {
                setToAccountId(id);
                setSaveStatus("dirty");
              }}
              amount={amount}
              onAmountChange={(amt) => {
                setAmount(amt);
                setSaveStatus("dirty");
              }}
              reference={reference}
              onReferenceChange={(r) => {
                setReference(r);
                setSaveStatus("dirty");
              }}
              narration={narration}
              onNarrationChange={(n) => {
                setNarration(n);
                setSaveStatus("dirty");
              }}
              selectedCopyLabel={copyLabel}
              onCopyLabelChange={setCopyLabel}
            />
          </Paper>
        ) : (
          <Paper
            templateId={styleConfig.templateId}
            accentColor={styleConfig.accentColor}
            density={styleConfig.density}
            isPosted={isVoucherPosted}
          >
            <JournalPaper
              blueprint={blueprint}
              companyProfile={companyProfile}
              voucherNumber={voucherNumber}
              onVoucherNumberChange={(v) => {
                handleVoucherNumberChange(v);
                setSaveStatus("dirty");
              }}
              date={date}
              onDateChange={(d) => {
                setDate(d);
                setSaveStatus("dirty");
              }}
              accounts={accounts}
              journal={journal}
              onJournalChange={handleSmartJournalChange}
              narration={narration}
              onNarrationChange={(n) => {
                setNarration(n);
                setSaveStatus("dirty");
              }}
              selectedCopyLabel={copyLabel}
              onCopyLabelChange={setCopyLabel}
              cpcContext={cpcContextWithSuggestions}
              godowns={godowns}
              smartLineBundlesByKey={smartLineBundlesByKey}
              dismissedLineSuggestionKeys={dismissedLineSuggestionKeys}
              onSmartFillUnassigned={handleSmartFillUnassigned}
              smartFillLoading={smartFillLoading}
              onAcceptLineSuggestion={handleAcceptLineSuggestion}
              onAcceptAndRememberLineRule={handleAcceptAndRememberLineRule}
              onDismissLineSuggestion={handleDismissLineSuggestion}
            />
          </Paper>
        )}
      </EntryStudio>

      <PostSuccessModal
        open={postSuccessData.open}
        onOpenChange={(open) => {
          setPostSuccessData((prev) => ({ ...prev, open }));
          if (!open && mode === "amend" && postSuccessData.voucherId) {
            router.push(`/vouchers/${postSuccessData.voucherId}`);
          } else if (
            !open &&
            mode === "edit-draft" &&
            postSuccessData.voucherId
          ) {
            if (onCancelMode) onCancelMode();
            router.refresh();
          }
        }}
        voucherId={postSuccessData.voucherId}
        voucherNumber={postSuccessData.voucherNumber}
        voucherType={flow.voucherType}
        totalAmount={postSuccessData.totalAmount}
        partyName={party?.name}
        partyPhone={
          party && "phone" in party
            ? String((party as { phone?: unknown }).phone ?? "")
            : null
        }
        partyAccountId={partyAccountId}
        paymentUrl={onlinePayment.paymentLinkUrl}
        companyName={companyProfile.tradeName || companyProfile.legalName}
        onSendEmail={() => setSendDialogOpen(true)}
        onRecordPayment={() => {
          setPostSuccessData((prev) => ({ ...prev, open: false }));
          router.push(
            `/vouchers/new?type=money-in&partyId=${partyAccountId}&amount=${postSuccessData.totalAmount}`,
          );
        }}
        onCreateAnother={() => {
          setPostSuccessData((prev) => ({ ...prev, open: false }));
          if (mode === "edit-draft" || mode === "amend") {
            router.push(`/vouchers/new?type=${flow.id}`);
            return;
          }
          setSavedVoucherId(undefined);
          setPartyAccountId("");
          setItems([emptyLine(defaultLedger, "line-1")]);
          setNarration("");
          setReference("");
          setSaveStatus("clean");
        }}
        onViewLedger={() => {
          if (partyAccountId) {
            router.push(`/parties/${partyAccountId}`);
          }
        }}
      />

      <StudioTour open={isTourOpen} onOpenChange={setIsTourOpen} />

      <BusinessProfileDialog
        open={businessProfileOpen}
        onOpenChange={setBusinessProfileOpen}
        profile={companyProfile}
        onProfileUpdated={(updated) => {
          setCompanyProfile(updated);
          setSaveStatus("dirty");
        }}
      />

      <DigitalSignatureDialog
        open={signatureModalOpen}
        onOpenChange={setSignatureModalOpen}
        profile={companyProfile}
        onProfileUpdated={(updated) => {
          setCompanyProfile(updated);
          setSaveStatus("dirty");
        }}
      />

      <QuickCreateItemDialog
        open={quickItemOpen}
        onOpenChange={setQuickItemOpen}
        initialName={quickItemInitialName}
        godowns={godowns}
        units={units}
        groups={stockGroups}
        categories={stockCategories}
        incomeLedgers={incomeLedgers}
        expenseLedgers={expenseLedgers}
        multiGodownEnabled={isMultiGodown}
        onItemCreated={handleItemCreated}
      />

      <QuickCreateItemSheet
        open={captureQuickOpen}
        onOpenChange={setCaptureQuickOpen}
        prefill={captureQuickPrefill}
        onCreated={(newItem) => {
          setCreatedStockItems((prev) => [...prev, newItem]);
          appendOrIncrementScannedItem({
            stockItemId: newItem.id,
            name: newItem.name,
            unitName: newItem.baseUnit,
            hsnSac: newItem.hsnSac,
            gstRate: newItem.gstRate,
            standardCost: newItem.standardCost,
            standardSellingPrice: newItem.standardSellingPrice,
            incomeAccountId: newItem.incomeAccountId,
            expenseAccountId: newItem.expenseAccountId,
            incrementBy: "1",
          });
        }}
      />

      <Dialog
        open={captureMultiMatches.length > 0}
        onOpenChange={(open) => {
          if (!open) setCaptureMultiMatches([]);
        }}
      >
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>Choose matching item</DialogTitle>
            <DialogDescription>
              Multiple catalog items share this scanned code. Select the exact
              pack to add.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 p-4">
            {captureMultiMatches.map((m, idx) => (
              <Button
                key={`${m.stockItemId}-${idx}`}
                type="button"
                variant="secondary"
                className="justify-between"
                onClick={() => {
                  appendOrIncrementScannedItem({
                    ...m,
                    incrementBy:
                      m.conversionFactor && Number(m.conversionFactor) > 0
                        ? m.conversionFactor
                        : "1",
                  });
                  setCaptureMultiMatches([]);
                }}
              >
                <span className="truncate font-medium">{m.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {m.unitName ?? "Unit"} × {m.conversionFactor}
                </span>
              </Button>
            ))}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCaptureMultiMatches([])}
            >
              Cancel
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {captureNotice && (
        <div
          aria-live="polite"
          className="sr-only"
          data-testid="capture-barcode-notice"
        >
          {captureNotice}
        </div>
      )}

      <TemplateGalleryDialog
        open={templateGalleryOpen}
        onOpenChange={setTemplateGalleryOpen}
        selectedTemplateId={styleConfig.templateId}
        onSelectTemplate={(tplId) => {
          setStyleConfig((prev) => ({
            ...prev,
            templateId: tplId as InvoiceStyleConfig["templateId"],
          }));
          setSaveStatus("dirty");
        }}
      />

      <AccountingImpactSheet
        open={accountingSheetOpen}
        onOpenChange={setAccountingSheetOpen}
        flow={flow}
        preview={preview}
        accounts={accounts}
        selectedPartyName={party?.name}
        voucherNumber={voucherNumber || "DRAFT"}
        date={date}
        narration={narration}
        cpcContext={cpcContext}
      />

      {/* Mobile Sticky Bottom Action Bar (<= 768px) */}
      <aside
        aria-label="Mobile quick actions"
        className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-between gap-3 border-t border-border/80 bg-background/95 p-3 backdrop-blur-md md:hidden voucher-no-print"
      >
        <div className="flex flex-col min-w-0">
          <span className="text-badge text-muted-foreground">Amount Due</span>
          <span className="tabular-nums lining-nums text-body font-bold text-foreground">
            {formatInr(docCalculated.balanceDue)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleSaveDraft}
            disabled={isSavingDraft}
          >
            Save Draft
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => handlePost("default")}
            disabled={Boolean(postBlockReason) || isPosting}
          >
            {isPosting ? "Posting…" : "Post Entry"}
          </Button>
        </div>
      </aside>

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
            const mappedLines: FlowLine[] = payload.lines.map((l) => {
              const key = `preset-line-${crypto.randomUUID()}`;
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
          const newLines: FlowLine[] = parsed.map((p) => {
            const key = `ai-line-${crypto.randomUUID()}`;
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

      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />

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

      <Dialog open={fixDialogOpen} onOpenChange={setFixDialogOpen}>
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Fix with Indi — Draft Review</DialogTitle>
            <DialogDescription>
              Review Indi&apos;s proposed fixes before applying them to your
              draft. Nothing is posted automatically.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 p-6 pt-2">
            {fixLoading ? (
              <p className="text-xs text-muted-foreground">
                Inspecting validation issues...
              </p>
            ) : !fixPlan || fixPlan.fixes.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No automatic draft fixes are available. Review highlighted
                fields directly.
              </p>
            ) : (
              <>
                <p className="text-xs font-medium text-foreground">
                  {fixPlan.summaryText}
                </p>
                <div className="flex flex-col gap-2">
                  {fixPlan.fixes.map((fix) => (
                    <div
                      key={fix.issueId}
                      className="rounded-md border border-border bg-muted/30 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">
                          {fix.title}
                        </span>
                        <Badge variant="info-light">{fix.label}</Badge>
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        Draft patch:{" "}
                        {Object.entries(fix.patch)
                          .map(([k, v]) => `${k} -> ${String(v)}`)
                          .join(", ")}
                      </p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setFixDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!fixPlan || fixPlan.fixes.length === 0 || fixLoading}
              onClick={() => {
                if (fixPlan) {
                  for (const fix of fixPlan.fixes) {
                    applyValidationPatch(fix.patch);
                  }
                }
                setFixDialogOpen(false);
              }}
            >
              Apply fixes to draft
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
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
                placeholder="22AAAAA0000A1Z5"
                className="tabular-nums lining-nums uppercase text-xs"
              />
              {gstin.trim() && !gstCheck.valid && (
                <span className="text-xs text-destructive">
                  {gstCheck.error}
                </span>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-party-state">State (Place of Supply)</Label>
              <IndianStateCombobox
                id="new-party-state"
                value={stateCode}
                onValueChange={(val) => {
                  if (val) setStateCode(val);
                }}
                placeholder="Select state"
              />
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
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={save}
            disabled={isPending || name.trim().length === 0}
            loading={isPending}
          >
            Create
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
