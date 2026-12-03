"use client";

import * as React from "react";
import type {
  BridgeStatusSnapshot,
  BridgeBatchView,
  BridgeBatchItemView,
} from "@indisoftpro/services/bridge";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  Accordion,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@indisoftpro/ui/components/ui/accordion";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@indisoftpro/ui/components/ui/alert-dialog";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@indisoftpro/ui/components/ui/empty";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@indisoftpro/ui/components/ui/frame";
import {
  CheckCircleIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  HelpCircleIcon,
  LinkIcon,
  RefreshCwIcon,
  UndoIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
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
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@indisoftpro/ui/components/ui/tabs";
import { DetailSheet } from "@indisoftpro/ui/components/patterns/detail-sheet";
import { PageHeader } from "@indisoftpro/ui/components/patterns/page-header";
import { StatStrip } from "@indisoftpro/ui/components/patterns/stat-strip";

type BridgeClientSnapshot = BridgeStatusSnapshot & {
  downloadAvailable?: boolean;
};

interface BridgeSettingsClientProps {
  initial: BridgeClientSnapshot;
  canManage: boolean;
  canPost: boolean;
  canReverse: boolean;
  entitlementsEnabled?: boolean;
  downloadAvailable?: boolean;
}

const APPROVAL_MODE_LABELS: Record<string, string> = {
  manual: "Manual review for every sync",
  auto_valid: "Auto-post valid batches up to limit",
  auto_per_entity: "Auto-post by record rule",
};

const INLINE_FIX_PROMPTS: Record<string, string> = {
  MISSING_PARENT_GROUP: "Enter active account group (e.g. Sundry Debtors)",
  PARTY_GROUP_MISMATCH: "Enter Sundry Debtors or Sundry Creditors",
  INVALID_GSTIN: "Enter 15-character GSTIN",
  GSTIN_STATE_MISMATCH: "Enter 15-character GSTIN",
  INVALID_HSN_SAC: "Enter 4, 6, or 8-digit HSN/SAC",
  NEGATIVE_OPENING_STOCK: "Enter non-negative opening quantity",
  UNIT_CONCAT_SUSPECT: "Enter corrected primary opening quantity",
  MISSING_PLACE_OF_SUPPLY: "Enter 2-digit state code or state name",
};

function inlineFixHint(reasonCode: string | null): string {
  switch (reasonCode) {
    case "UNBALANCED_VOUCHER":
    case "EMPTY_VOUCHER_LINES":
      return "Structural voucher issue — check debit and credit entries in TallyPrime, then discard this batch and re-sync.";
    case "MISSING_VOUCHER_LEDGER":
    case "MISSING_VOUCHER_STOCK_ITEM":
      return "Referenced master is missing from this batch — discard this batch and run Sync now to pull all groups, ledgers, and stock items.";
    case "DATE_OUTSIDE_BOOKS_OR_FY":
      return "Voucher date falls outside Books Beginning or Fiscal Year dates — update books/FY dates in Settings, then discard and re-sync.";
    case "ALT_UNIT_RATIO_MISMATCH":
      return "Alternate unit conversion factor does not match the dual-unit quantities — check Additional Units / Conversion in TallyPrime, then re-sync.";
    case "VALUATION_MISMATCH":
      return "Opening stock value does not reconcile with Quantity × Rate — verify Opening Balance, Rate, and Value in TallyPrime.";
    case "ITEM_TYPE_CONFLICT":
      return "Stock item Goods/Service type conflicts with its unit or SAC code — verify GST Type of Supply in TallyPrime.";
    case "MISSING_REQUIRED_TAX_META":
      return "Taxable item is missing GST rate or HSN/SAC code — configure HSN/GST details in TallyPrime or edit after posting.";
    case "SIGN_CONVERSION_ANOMALY":
      return "Debit/Credit or stock movement sign conflicts with voucher direction — review the voucher in TallyPrime.";
    case "VOUCHER_INVENTORY_LEDGER_MISMATCH":
      return "Inventory line subtotal diverges from inventory/sales ledger entries — inspect allocations in TallyPrime.";
    default:
      return "Fix this entry in TallyPrime, then discard this staged batch and re-sync.";
  }
}

function deviceStatusBadge(status: string) {
  switch (status) {
    case "online":
      return <Badge variant="success-light">Connected</Badge>;
    case "wrong_company":
      return <Badge variant="warning-light">Wrong company open</Badge>;
    case "tally_offline":
      return <Badge variant="warning-light">Desktop app offline</Badge>;
    case "revoked":
      return <Badge variant="destructive-light">Revoked</Badge>;
    default:
      return <Badge variant="secondary">Paired</Badge>;
  }
}

function batchStatusBadge(status: string) {
  switch (status) {
    case "committed":
      return <Badge variant="success-light">Posted</Badge>;
    case "ready_for_approval":
      return <Badge variant="info-light">Ready to approve</Badge>;
    case "needs_fixes":
      return <Badge variant="warning-light">Needs fixes</Badge>;
    case "undone":
      return <Badge variant="secondary">Reversed</Badge>;
    case "failed":
      return <Badge variant="destructive-light">Failed</Badge>;
    default:
      return <Badge variant="secondary">{status}</Badge>;
  }
}

export function BridgeSettingsClient({
  initial,
  canManage,
  canPost,
  canReverse,
  entitlementsEnabled = false,
  downloadAvailable: initialDownloadAvailable = false,
}: BridgeSettingsClientProps) {
  const [snapshot, setSnapshot] = React.useState<BridgeClientSnapshot>(initial);
  const downloadAvailable =
    snapshot.downloadAvailable ?? initialDownloadAvailable;
  const [streamConnected, setStreamConnected] = React.useState(false);
  const [loadingRefresh, setLoadingRefresh] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = React.useState<string | null>(null);

  // Pair code modal
  const [pairDialogOpen, setPairDialogOpen] = React.useState(false);
  const [pairCodeData, setPairCodeData] = React.useState<{
    formattedCode: string;
    expiresAt: string;
  } | null>(null);
  const [pairingBusy, setPairingBusy] = React.useState(false);
  const [showConnectorHelp, setShowConnectorHelp] = React.useState(false);

  // Revoke confirm dialog
  const [revokeTargetId, setRevokeTargetId] = React.useState<string | null>(
    null,
  );
  const [revoking, setRevoking] = React.useState(false);

  // Batch inspection & inline fix state
  const [inspectBatchId, setInspectBatchId] = React.useState<string | null>(
    null,
  );
  const [drawerFilter, setDrawerFilter] = React.useState<
    "invalid" | "valid" | "all"
  >("all");
  const [pagedItems, setPagedItems] = React.useState<
    BridgeBatchItemView[] | null
  >(null);
  const [pagedHasMore, setPagedHasMore] = React.useState(false);
  const [pagedNextOffset, setPagedNextOffset] = React.useState(0);
  const [loadingDrawerPage, setLoadingDrawerPage] = React.useState(false);
  const [fixDrafts, setFixDrafts] = React.useState<Record<string, string>>({});
  const [busyBatchAction, setBusyBatchAction] = React.useState<string | null>(
    null,
  );
  const [undoTargetBatchId, setUndoTargetBatchId] = React.useState<
    string | null
  >(null);
  const [rejectTargetBatchId, setRejectTargetBatchId] = React.useState<
    string | null
  >(null);

  const loadDrawerPage = React.useCallback(
    async (
      batchId: string,
      statusFilter: "invalid" | "valid" | "all",
      offset = 0,
      append = false,
    ) => {
      setLoadingDrawerPage(true);
      try {
        const res = await fetch(
          `/api/bridge/v2/batches/${encodeURIComponent(batchId)}?status=${statusFilter}&limit=100&offset=${offset}`,
          { cache: "no-store" },
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          items?: BridgeBatchItemView[];
          hasMore?: boolean;
          nextOffset?: number;
        };
        if (Array.isArray(data.items)) {
          setPagedItems((prev) =>
            append && prev ? [...prev, ...data.items!] : data.items!,
          );
          setPagedHasMore(Boolean(data.hasMore));
          setPagedNextOffset(
            typeof data.nextOffset === "number"
              ? data.nextOffset
              : offset + data.items.length,
          );
        }
      } catch {
        // Fallback smoothly to initial inspectedBatch.items slice
      } finally {
        setLoadingDrawerPage(false);
      }
    },
    [],
  );

  React.useEffect(() => {
    if (!inspectBatchId) {
      setPagedItems(null);
      setPagedHasMore(false);
      setPagedNextOffset(0);
      return;
    }
    setPagedItems(null);
    void loadDrawerPage(inspectBatchId, drawerFilter, 0, false);
  }, [inspectBatchId, drawerFilter, loadDrawerPage]);

  // Settings form state
  const [approvalMode, setApprovalMode] = React.useState<
    "manual" | "auto_valid" | "auto_per_entity"
  >(initial.settings.approvalMode);
  const [autoCap, setAutoCap] = React.useState(
    initial.settings.autoApproveValueCap,
  );
  const [pollInterval, setPollInterval] = React.useState(
    String(initial.settings.pollIntervalSeconds),
  );
  const [maxImportMb, setMaxImportMb] = React.useState(
    String(initial.settings.initialImportMaxMb),
  );
  const [writebackEnabled, setWritebackEnabled] = React.useState(
    initial.settings.writebackEnabled,
  );
  const [writebackDialogOpen, setWritebackDialogOpen] = React.useState(false);
  const [savingWriteback, setSavingWriteback] = React.useState(false);
  const [savingSettings, setSavingSettings] = React.useState(false);

  const [copyingDiag, setCopyingDiag] = React.useState(false);

  const inspectedBatch: BridgeBatchView | null = React.useMemo(
    () => snapshot.batches.find((b) => b.id === inspectBatchId) ?? null,
    [snapshot.batches, inspectBatchId],
  );

  const fetchSnapshot = React.useCallback(async () => {
    setLoadingRefresh(true);
    try {
      const res = await fetch("/api/bridge/v2/status", { cache: "no-store" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(
          typeof err?.error === "string"
            ? err.error
            : "Could not refresh bridge status.",
        );
        return;
      }
      const next = (await res.json()) as BridgeClientSnapshot;
      setSnapshot(next);
      setErrorMsg(null);
    } catch {
      setErrorMsg("Network error while checking bridge status.");
    } finally {
      setLoadingRefresh(false);
    }
  }, []);

  // Bounded 45s SSE stream with automatic reconnect + 3s poll fallback
  React.useEffect(() => {
    if (typeof EventSource === "undefined") {
      const id = setInterval(() => {
        void fetchSnapshot();
      }, 3000);
      return () => clearInterval(id);
    }

    let es: EventSource | null = null;
    let fallbackTimer: ReturnType<typeof setInterval> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let unmounted = false;

    const startPollingFallback = () => {
      if (fallbackTimer) return;
      fallbackTimer = setInterval(() => {
        void fetchSnapshot();
      }, 3000);
    };

    const stopPollingFallback = () => {
      if (fallbackTimer) {
        clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
    };

    const connect = () => {
      if (unmounted) return;
      es = new EventSource("/api/bridge/v2/stream");
      es.addEventListener("status", (ev) => {
        try {
          const parsed = JSON.parse(
            (ev as MessageEvent<string>).data,
          ) as BridgeStatusSnapshot;
          setSnapshot(parsed);
          setStreamConnected(true);
          stopPollingFallback();
        } catch {
          // ignore malformed event frame
        }
      });
      es.addEventListener("open", () => {
        setStreamConnected(true);
        stopPollingFallback();
      });
      es.onerror = () => {
        setStreamConnected(false);
        es?.close();
        es = null;
        startPollingFallback();
        if (!unmounted && !reconnectTimer) {
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            connect();
          }, 3000);
        }
      };
    };

    connect();
    return () => {
      unmounted = true;
      es?.close();
      stopPollingFallback();
      if (reconnectTimer) clearTimeout(reconnectTimer);
    };
  }, [fetchSnapshot]);

  const handleGeneratePairCode = async () => {
    setPairingBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/bridge/v2/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ttlMinutes: 10 }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err?.error ?? "Unable to generate pairing code.");
        return;
      }
      const data = (await res.json()) as {
        formattedCode: string;
        expiresAt: string;
      };
      setPairCodeData(data);
      setPairDialogOpen(true);
    } finally {
      setPairingBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setBusyBatchAction("sync-now");
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/bridge/v2/sync-now", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "incremental" }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err?.error ?? "Unable to queue sync request.");
        return;
      }
      setNoticeMsg(
        "Sync request queued. Your paired desktop agent will pick it up on its next check.",
      );
      await fetchSnapshot();
    } finally {
      setBusyBatchAction(null);
    }
  };

  const handleRevokeDevice = async () => {
    if (!revokeTargetId) return;
    setRevoking(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/bridge/v2/devices/${revokeTargetId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err?.error ?? "Unable to revoke device.");
        return;
      }
      setRevokeTargetId(null);
      setNoticeMsg("Device access revoked and local key invalidated.");
      await fetchSnapshot();
    } finally {
      setRevoking(false);
    }
  };

  const handleFixItem = async (
    item: BridgeBatchItemView,
    overrideVal?: string,
  ) => {
    const val = (overrideVal ?? fixDrafts[item.id] ?? "").trim();
    if (!val) return;
    setBusyBatchAction(`fix:${item.id}`);
    setErrorMsg(null);

    const patch: Record<string, string> = {};
    if (item.reasonCode === "MISSING_PARENT_GROUP") patch.parent = val;
    else if (
      item.reasonCode === "INVALID_GSTIN" ||
      item.reasonCode === "GSTIN_STATE_MISMATCH"
    )
      patch.gstin = val;
    else if (item.reasonCode === "INVALID_HSN_SAC") patch.hsnCode = val;
    else if (
      item.reasonCode === "NEGATIVE_OPENING_STOCK" ||
      item.reasonCode === "UNIT_CONCAT_SUSPECT"
    )
      patch.openingQty = val;
    else if (item.reasonCode === "MISSING_PLACE_OF_SUPPLY")
      patch.placeOfSupplyCode = val;
    else patch.parent = val;

    try {
      const res = await fetch(`/api/bridge/v2/items/${item.id}/fix`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err?.error ?? "Unable to apply fix.");
        return;
      }
      setNoticeMsg("Item fix applied and re-validated.");
      await fetchSnapshot();
      if (inspectBatchId) {
        void loadDrawerPage(inspectBatchId, drawerFilter, 0, false);
      }
    } finally {
      setBusyBatchAction(null);
    }
  };

  const handleBulkZeroNegativeStock = async (items: BridgeBatchItemView[]) => {
    if (items.length === 0) return;
    setBusyBatchAction("fix:bulk-neg-stock");
    setErrorMsg(null);
    try {
      for (const item of items) {
        const res = await fetch(`/api/bridge/v2/items/${item.id}/fix`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ openingQty: "0" }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          setErrorMsg(
            err?.error ?? "Unable to zero all negative opening stock.",
          );
          return;
        }
      }
      setNoticeMsg(
        `Zeroed opening stock on ${items.length} item(s) and re-validated batch.`,
      );
      await fetchSnapshot();
      if (inspectBatchId) {
        void loadDrawerPage(inspectBatchId, drawerFilter, 0, false);
      }
    } finally {
      setBusyBatchAction(null);
    }
  };

  const handleApproveBatch = async (batchId: string) => {
    setBusyBatchAction(`approve:${batchId}`);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch(`/api/bridge/v2/batches/${batchId}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err?.error ?? "Unable to approve sync batch.");
        return;
      }
      setInspectBatchId(null);
      setNoticeMsg("Sync batch posted cleanly and raw XML artifacts purged.");
      await fetchSnapshot();
    } finally {
      setBusyBatchAction(null);
    }
  };

  const handleUndoBatch = async () => {
    if (!undoTargetBatchId) return;
    setBusyBatchAction(`undo:${undoTargetBatchId}`);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/bridge/v2/batches/${undoTargetBatchId}/undo`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: "Reversed from Bridge Settings" }),
        },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err?.error ?? "Unable to reverse sync batch.");
        return;
      }
      setUndoTargetBatchId(null);
      setNoticeMsg("Batch reversed and account balances restored.");
      await fetchSnapshot();
    } finally {
      setBusyBatchAction(null);
    }
  };

  const handleRejectBatch = async () => {
    if (!rejectTargetBatchId) return;
    const targetId = rejectTargetBatchId;
    setBusyBatchAction(`reject:${targetId}`);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch(`/api/bridge/v2/batches/${targetId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Discarded from Approval Inbox" }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err?.error ?? "Unable to discard staged sync batch.");
        return;
      }
      setRejectTargetBatchId(null);
      if (inspectBatchId === targetId) {
        setInspectBatchId(null);
      }
      setSnapshot((prev) => {
        const remaining = prev.batches.filter((b) => b.id !== targetId);
        const pending = remaining.filter(
          (b) =>
            b.status === "ready_for_approval" || b.status === "needs_fixes",
        );
        return {
          ...prev,
          batches: remaining,
          counts: {
            ...prev.counts,
            pendingBatches: pending.length,
            quarantinedItems: pending.reduce(
              (sum, b) => sum + b.quarantinedItems + b.conflictItems,
              0,
            ),
          },
        };
      });
      setNoticeMsg(
        "Staged sync batch discarded and temporary sync data removed.",
      );
      await fetchSnapshot();
    } finally {
      setBusyBatchAction(null);
    }
  };

  const handleParkSuspense = async (batchId: string) => {
    setBusyBatchAction(`suspense:${batchId}`);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/bridge/v2/batches/${batchId}/park-suspense`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err?.error ?? "Unable to park opening difference.");
        return;
      }
      setNoticeMsg("Opening balance difference parked explicitly in Suspense.");
      await fetchSnapshot();
    } finally {
      setBusyBatchAction(null);
    }
  };

  const applyWritebackSetting = async (
    nextEnabled: boolean,
    riskAcknowledged: boolean,
  ) => {
    setSavingWriteback(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/bridge/v2/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          writebackEnabled: nextEnabled,
          writebackRiskAcknowledged: riskAcknowledged,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err?.error ?? "Unable to update two-way sync mode.");
        return;
      }
      setWritebackEnabled(nextEnabled);
      setWritebackDialogOpen(false);
      setNoticeMsg(
        nextEnabled
          ? "Two-way desktop write-back enabled."
          : "Two-way desktop write-back disabled (read-only mode).",
      );
      await fetchSnapshot();
    } finally {
      setSavingWriteback(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/bridge/v2/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approvalMode,
          autoApproveValueCap: autoCap,
          pollIntervalSeconds: Math.max(60, Number(pollInterval) || 60),
          initialImportMaxMb: Math.max(
            1,
            Math.min(500, Number(maxImportMb) || 50),
          ),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err?.error ?? "Unable to save settings.");
        return;
      }
      setNoticeMsg("Bridge preferences saved.");
      await fetchSnapshot();
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCopyDiagnostics = async () => {
    setCopyingDiag(true);
    try {
      const res = await fetch("/api/bridge/v2/diagnostics", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const text = JSON.stringify(await res.json(), null, 2);
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
      }
      setNoticeMsg("Redacted diagnostics copied to clipboard.");
    } finally {
      setCopyingDiag(false);
    }
  };

  const activeDevices = snapshot.devices.filter((d) => d.status !== "revoked");
  const hasWrongCompany = snapshot.counts.wrongCompanyDevices > 0;
  const hasOfflineDevice =
    activeDevices.length > 0 && snapshot.counts.onlineDevices === 0;

  const pairProtocolHref = React.useMemo(() => {
    if (!pairCodeData) return "#";
    const params = new URLSearchParams({ code: pairCodeData.formattedCode });
    if (typeof window !== "undefined") {
      if (
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1"
      ) {
        params.set("server", window.location.origin);
      }
      const pathMatch = /^(\/c\/[a-zA-Z0-9_-]+\/settings\/bridge)$/.exec(
        window.location.pathname,
      );
      if (pathMatch?.[1]) {
        params.set("path", pathMatch[1]);
      }
    }
    return `coridawn-bridge://pair?${params.toString()}`;
  }, [pairCodeData]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        variant="detail"
        parentHref="/settings"
        parentLabel="Settings"
        title="Desktop Bridge"
        description="Connect local desktop accounting data with staged validation and reversible posting."
        badge={
          <Badge variant={streamConnected ? "success-light" : "secondary"}>
            {streamConnected ? "Live updates active" : "Polling every 3s"}
          </Badge>
        }
        primaryAction={
          canManage ? (
            <Button
              size="sm"
              onClick={handleGeneratePairCode}
              disabled={pairingBusy}
            >
              <LinkIcon aria-hidden="true" />
              {pairingBusy ? "Generating..." : "Pair device"}
            </Button>
          ) : undefined
        }
        secondaryActions={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={handleSyncNow}
              disabled={
                busyBatchAction === "sync-now" || activeDevices.length === 0
              }
            >
              <RefreshCwIcon aria-hidden="true" />
              Sync now
            </Button>
          </div>
        }
      />

      {errorMsg && (
        <Alert variant="error">
          <AlertTitle>Bridge error</AlertTitle>
          <AlertDescription>{errorMsg}</AlertDescription>
          <AlertAction>
            <Button size="sm" variant="secondary" onClick={fetchSnapshot}>
              Retry
            </Button>
          </AlertAction>
        </Alert>
      )}

      {noticeMsg && (
        <Alert variant="success">
          <AlertDescription>{noticeMsg}</AlertDescription>
        </Alert>
      )}

      {hasWrongCompany && (
        <Alert variant="warning">
          <AlertTitle>Wrong company open on desktop</AlertTitle>
          <AlertDescription>
            Your desktop agent detected a different active company. Switch to
            the linked company and click retry.
          </AlertDescription>
          <AlertAction>
            <Button size="sm" variant="secondary" onClick={fetchSnapshot}>
              Retry
            </Button>
          </AlertAction>
        </Alert>
      )}

      {!hasWrongCompany && hasOfflineDevice && (
        <Alert variant="warning">
          <AlertTitle>Desktop application unreachable</AlertTitle>
          <AlertDescription>
            <span>
              Open your local desktop accounting app on port 9000 to allow sync
              checks to continue.
            </span>
          </AlertDescription>

          <AlertAction>
            <Button size="sm" variant="secondary" onClick={fetchSnapshot}>
              Retry
            </Button>
          </AlertAction>
        </Alert>
      )}

      <StatStrip
        items={[
          {
            id: "online-devices",
            label: "Connected devices",
            value: (
              <span className="tabular-nums">
                {snapshot.counts.onlineDevices} / {activeDevices.length}
              </span>
            ),
            sub: `${snapshot.counts.offlineDevices} offline`,
          },
          {
            id: "pending-batches",
            label: "Waiting approval",
            value: (
              <span className="tabular-nums">
                {snapshot.counts.pendingBatches}
              </span>
            ),
            sub: `${snapshot.counts.quarantinedItems} need fixes`,
          },
          {
            id: "approval-policy",
            label: "Approval policy",
            value:
              snapshot.settings.approvalMode === "manual"
                ? "Manual"
                : "Rule-based",
            sub: APPROVAL_MODE_LABELS[snapshot.settings.approvalMode],
          },
          {
            id: "last-sync",
            label: "Last posted sync",
            value: snapshot.lastSyncedAt ? (
              <DateText value={snapshot.lastSyncedAt} showTime />
            ) : (
              "Never"
            ),
            sub: snapshot.lastSeenAt ? "Agent seen recently" : "Awaiting agent",
          },
        ]}
      />

      <Tabs defaultValue="inbox" className="flex flex-col gap-4">
        <TabsList>
          <TabsTab value="inbox">
            Approval Inbox ({snapshot.counts.pendingBatches})
          </TabsTab>
          <TabsTab value="devices">
            Connected Devices ({activeDevices.length})
          </TabsTab>
          <TabsTab value="settings">Sync Rules &amp; Limits</TabsTab>
          <TabsTab value="diagnostics">Technical Details</TabsTab>
        </TabsList>

        <TabsPanel value="inbox" className="flex flex-col gap-4">
          <Frame>
            <FrameHeader className="flex flex-row items-center justify-between gap-4">
              <div className="flex flex-col gap-0.5">
                <FrameTitle>Staged Sync Batches</FrameTitle>
                <FrameDescription>
                  Nothing enters your books until every validation rule passes
                  and an approver posts the batch.
                </FrameDescription>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={fetchSnapshot}
                disabled={loadingRefresh}
              >
                <RefreshCwIcon aria-hidden="true" />
                Refresh
              </Button>
            </FrameHeader>
            <FramePanel>
              {loadingRefresh && snapshot.batches.length === 0 ? (
                <div className="flex flex-col gap-3">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : snapshot.batches.length === 0 ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <CheckCircleIcon aria-hidden="true" />
                    </EmptyMedia>
                    <EmptyTitle>No staged sync batches yet</EmptyTitle>
                    <EmptyDescription>
                      Pair a desktop agent or trigger a manual sync to inspect
                      incoming records safely before posting.
                    </EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    {canManage && (
                      <Button size="sm" onClick={handleGeneratePairCode}>
                        Pair desktop device
                      </Button>
                    )}
                  </EmptyContent>
                </Empty>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Created</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Items</TableHead>
                      <TableHead>Needs fixes</TableHead>
                      <TableHead className="text-right">Total value</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {snapshot.batches.map((b) => (
                      <TableRow key={b.id} className="transition-colors">
                        <TableCell>
                          <DateText value={b.createdAt} showTime />
                        </TableCell>
                        <TableCell>{batchStatusBadge(b.status)}</TableCell>
                        <TableCell className="tabular-nums text-sm">
                          {b.validItems} valid / {b.totalItems} total
                        </TableCell>
                        <TableCell className="tabular-nums text-sm">
                          {b.quarantinedItems + b.conflictItems}
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={b.totalVoucherValue} />
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setDrawerFilter(
                                  b.quarantinedItems + b.conflictItems > 0
                                    ? "invalid"
                                    : "all",
                                );
                                setInspectBatchId(b.id);
                              }}
                            >
                              Inspect changes
                            </Button>
                            {canPost &&
                              (b.status === "ready_for_approval" ||
                                b.status === "needs_fixes" ||
                                b.status === "validating" ||
                                b.status === "failed") && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  tone="critical"
                                  type="button"
                                  loading={busyBatchAction === `reject:${b.id}`}
                                  onClick={() => setRejectTargetBatchId(b.id)}
                                >
                                  Discard
                                </Button>
                              )}
                            {canPost && b.status === "ready_for_approval" && (
                              <Button
                                size="sm"
                                variant="primary"
                                type="button"
                                loading={busyBatchAction === `approve:${b.id}`}
                                onClick={() => handleApproveBatch(b.id)}
                              >
                                Approve &amp; post
                              </Button>
                            )}
                            {canReverse && b.status === "committed" && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setUndoTargetBatchId(b.id)}
                              >
                                <UndoIcon aria-hidden="true" />
                                Undo
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </FramePanel>
          </Frame>
        </TabsPanel>

        <TabsPanel value="devices" className="flex flex-col gap-4">
          <Frame>
            <FrameHeader className="flex flex-row items-center justify-between gap-4">
              <div className="flex flex-col gap-0.5">
                <FrameTitle>Paired Windows Agents</FrameTitle>
                <FrameDescription>
                  Each device authenticates outbound requests with an encrypted
                  hardware-bound signing key.
                </FrameDescription>
              </div>
              {canManage && (
                <Button size="sm" onClick={handleGeneratePairCode}>
                  <LinkIcon aria-hidden="true" />
                  New pairing code
                </Button>
              )}
            </FrameHeader>
            <FramePanel>
              {snapshot.devices.length === 0 ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <LinkIcon aria-hidden="true" />
                    </EmptyMedia>
                    <EmptyTitle>No desktop devices paired</EmptyTitle>
                    <EmptyDescription>
                      Generate an 8-character pairing code and paste it into the
                      desktop connector setup prompt.
                    </EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    {canManage && (
                      <Button size="sm" onClick={handleGeneratePairCode}>
                        Generate pairing code
                      </Button>
                    )}
                  </EmptyContent>
                </Empty>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Device</TableHead>
                      <TableHead>Platform</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Last seen</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {snapshot.devices.map((d) => (
                      <TableRow key={d.id} className="transition-colors">
                        <TableCell className="text-sm font-medium text-foreground">
                          <div className="flex flex-col gap-0.5">
                            <span>{d.deviceName}</span>
                            <span className="text-xs text-muted-foreground tabular-nums">
                              Key {d.keyFingerprint.slice(0, 12)}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {d.os} ({d.arch}) · v{d.agentVersion}
                        </TableCell>
                        <TableCell>{deviceStatusBadge(d.status)}</TableCell>
                        <TableCell>
                          <DateText value={d.lastSeenAt} showTime />
                        </TableCell>
                        <TableCell className="text-right">
                          {canManage && d.status !== "revoked" && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setRevokeTargetId(d.id)}
                            >
                              Revoke
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </FramePanel>
          </Frame>
        </TabsPanel>

        <TabsPanel value="settings" className="flex flex-col gap-4">
          <Frame>
            <FrameHeader>
              <FrameTitle>Validation &amp; Auto-Post Controls</FrameTitle>
              <FrameDescription>
                Default policy requires manual review for every batch. Keep idle
                polling at 60 seconds or higher.
              </FrameDescription>
            </FrameHeader>
            <FramePanel>
              <form
                onSubmit={handleSaveSettings}
                className="flex flex-col gap-4 max-w-xl"
              >
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="approval-mode">Approval mode</Label>
                  <Select
                    value={approvalMode}
                    onValueChange={(v) => {
                      if (
                        v === "manual" ||
                        v === "auto_valid" ||
                        v === "auto_per_entity"
                      ) {
                        setApprovalMode(v);
                      }
                    }}
                  >
                    <SelectTrigger id="approval-mode" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectPopup>
                      <SelectItem value="manual">
                        Manual approval (Recommended)
                      </SelectItem>
                      <SelectItem value="auto_valid">
                        Auto-post 100% valid batches below cap
                      </SelectItem>
                      <SelectItem value="auto_per_entity">
                        Auto-post selected record types
                      </SelectItem>
                    </SelectPopup>
                  </Select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="auto-cap">Auto-post value cap (INR)</Label>
                    <Input
                      id="auto-cap"
                      size="sm"
                      value={autoCap}
                      onChange={(e) => setAutoCap(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="poll-interval">
                      Idle poll interval (seconds, min 60)
                    </Label>
                    <Input
                      id="poll-interval"
                      size="sm"
                      type="number"
                      min={60}
                      max={3600}
                      value={pollInterval}
                      onChange={(e) => setPollInterval(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 max-w-xs">
                  <Label htmlFor="max-import-mb">
                    Initial import size cap (MB)
                  </Label>
                  <Input
                    id="max-import-mb"
                    size="sm"
                    type="number"
                    min={1}
                    max={500}
                    value={maxImportMb}
                    onChange={(e) => setMaxImportMb(e.target.value)}
                    className="tabular-nums"
                  />
                </div>

                {!entitlementsEnabled && (
                  <Alert variant="info">
                    <AlertDescription>
                      Plan-tier limits are currently open for all workspaces
                      while billing gates remain off.
                    </AlertDescription>
                  </Alert>
                )}

                <div>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!canManage || savingSettings}
                  >
                    {savingSettings ? "Saving..." : "Save bridge preferences"}
                  </Button>
                </div>
              </form>
            </FramePanel>
          </Frame>

          <Frame>
            <FrameHeader className="flex flex-row items-center justify-between gap-4">
              <div className="flex flex-col gap-0.5">
                <FrameTitle>Two-Way Sync (Outbound Write-Back)</FrameTitle>
                <FrameDescription>
                  Push approved invoices and master records from Coridawn to
                  your paired desktop company using loop-safe reference tags.
                </FrameDescription>
              </div>
              <Badge
                variant={
                  !snapshot.writebackFeatureEnabled
                    ? "secondary"
                    : writebackEnabled
                      ? "success-light"
                      : "outline"
                }
              >
                {!snapshot.writebackFeatureEnabled
                  ? "Disabled by flag"
                  : writebackEnabled
                    ? "Two-way active"
                    : "One-way read-only"}
              </Badge>
            </FrameHeader>
            <FramePanel className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <span className="text-sm font-medium text-foreground">
                    Allow outbound write-back from workspace
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {snapshot.writebackFeatureEnabled
                      ? "Requires explicit risk acknowledgment before dispatching Create, Alter, or Cancel updates."
                      : "Turned off by default (`BRIDGE_WRITEBACK_ENABLED=false`) until two-way rollout is enabled for your workspace."}
                  </span>
                </div>
                <Switch
                  aria-label="Toggle two-way desktop write-back"
                  checked={writebackEnabled}
                  disabled={
                    !canManage ||
                    savingWriteback ||
                    !snapshot.writebackFeatureEnabled
                  }
                  onCheckedChange={(checked) => {
                    if (checked) {
                      setWritebackDialogOpen(true);
                    } else {
                      void applyWritebackSetting(false, false);
                    }
                  }}
                />
              </div>

              {snapshot.writebackItems.length > 0 && (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Record Type</TableHead>
                      <TableHead>Action</TableHead>
                      <TableHead>Target Company</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Created</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {snapshot.writebackItems.slice(0, 10).map((wb) => (
                      <TableRow key={wb.id}>
                        <TableCell className="text-sm">
                          {wb.entityType}
                        </TableCell>
                        <TableCell className="text-sm">{wb.action}</TableCell>
                        <TableCell className="text-sm">
                          {wb.targetCompanyName}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              wb.status === "succeeded"
                                ? "success-light"
                                : wb.status === "failed"
                                  ? "destructive-light"
                                  : "info-light"
                            }
                          >
                            {wb.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <DateText value={wb.createdAt} showTime />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </FramePanel>
          </Frame>
        </TabsPanel>

        <TabsPanel value="diagnostics" className="flex flex-col gap-4">
          <Frame>
            <FrameHeader className="flex flex-row items-center justify-between gap-4">
              <div className="flex flex-col gap-0.5">
                <FrameTitle>Technical Details &amp; Diagnostics</FrameTitle>
                <FrameDescription>
                  Copy redacted transport status and SmartScreen installation
                  notes without exposing business records.
                </FrameDescription>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={handleCopyDiagnostics}
                disabled={copyingDiag}
              >
                <CopyIcon aria-hidden="true" />
                {copyingDiag ? "Copying..." : "Copy diagnostics"}
              </Button>
            </FrameHeader>
            <FramePanel>
              <Accordion className="w-full">
                <AccordionItem value="smartscreen">
                  <AccordionTrigger>
                    Windows SmartScreen unsigned beta instructions
                  </AccordionTrigger>
                  <AccordionPanel>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      During private beta, Windows may display &ldquo;Windows
                      protected your PC&rdquo; when launching the unsigned
                      desktop connector. Click <strong>More info</strong> and
                      choose <strong>Run anyway</strong> to start pairing.
                    </p>
                  </AccordionPanel>
                </AccordionItem>
                <AccordionItem value="storage">
                  <AccordionTrigger>
                    Payload retention &amp; purge policy
                  </AccordionTrigger>
                  <AccordionPanel>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      Raw XML sync payloads are purged immediately after
                      approval completes. Only structured mappings and audit
                      metadata are retained.
                    </p>
                  </AccordionPanel>
                </AccordionItem>
              </Accordion>
            </FramePanel>
          </Frame>
        </TabsPanel>
      </Tabs>

      {/* Pair device code Dialog */}
      <Dialog open={pairDialogOpen} onOpenChange={setPairDialogOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Pair Desktop Device</DialogTitle>
            <DialogDescription>
              Connect your TallyPrime PC in one click, or enter this single-use
              8-character code inside the Windows Desktop Connector within 10
              minutes.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel className="flex flex-col gap-3">
            <Button
              size="sm"
              variant="primary"
              render={<a href={pairProtocolHref} />}
            >
              <ExternalLinkIcon aria-hidden="true" />
              Open Desktop Connector (1-click connect)
            </Button>

            <Frame>
              <FramePanel className="flex items-center justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">
                    Or enter code manually
                  </span>
                  <span className="text-lg font-semibold tracking-wider tabular-nums text-foreground">
                    {pairCodeData?.formattedCode ?? "—"}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  type="button"
                  onClick={() => {
                    if (pairCodeData && typeof navigator !== "undefined") {
                      void navigator.clipboard?.writeText(
                        pairCodeData.formattedCode,
                      );
                      setNoticeMsg("Pairing code copied to clipboard.");
                    }
                  }}
                >
                  <CopyIcon aria-hidden="true" />
                  Copy
                </Button>
              </FramePanel>
            </Frame>

            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {downloadAvailable ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    render={
                      <a
                        href="/api/bridge/v2/download"
                        download="Coridawn-Bridge.exe"
                      />
                    }
                  >
                    <DownloadIcon aria-hidden="true" />
                    Download for Windows (.exe)
                  </Button>
                ) : (
                  <Tooltip>
                    <TooltipTrigger
                      render={<span className="inline-flex" tabIndex={0} />}
                    >
                      <Button
                        size="sm"
                        variant="secondary"
                        type="button"
                        disabled
                      >
                        <DownloadIcon aria-hidden="true" />
                        Download for Windows (.exe)
                      </Button>
                    </TooltipTrigger>
                    <TooltipPopup>
                      Windows installer download is rolling out in private beta.
                    </TooltipPopup>
                  </Tooltip>
                )}

                <Button
                  size="sm"
                  variant="tertiary"
                  type="button"
                  onClick={() => setShowConnectorHelp((v) => !v)}
                >
                  <HelpCircleIcon aria-hidden="true" />
                  Setup help
                </Button>
              </div>
              {!downloadAvailable && (
                <span className="text-xs text-muted-foreground">
                  Windows installer download is rolling out in private beta.
                </span>
              )}
            </div>

            {showConnectorHelp && (
              <Alert variant="info">
                <AlertDescription className="text-xs leading-relaxed">
                  <span className="block">
                    1. Run <strong>Coridawn Desktop Connector</strong> (
                    <code>Coridawn-Bridge.exe</code>) on the PC where TallyPrime
                    is open. Running it once registers 1-click links
                    automatically.
                  </span>
                  <span className="block">
                    2. Private beta notice: if Windows SmartScreen appears,
                    click <strong>More info</strong> then{" "}
                    <strong>Run anyway</strong>.
                  </span>
                </AlertDescription>
              </Alert>
            )}
          </DialogPanel>
          <DialogFooter>
            <DialogClose render={<Button size="sm">Done</Button>} />
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Revoke confirmation AlertDialog */}
      <AlertDialog
        open={revokeTargetId !== null}
        onOpenChange={(open) => {
          if (!open) setRevokeTargetId(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke desktop device?</AlertDialogTitle>
            <AlertDialogDescription>
              This immediately blocks further sync requests and instructs the
              desktop agent to wipe its signing key.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose
              render={
                <Button variant="secondary" size="sm">
                  Cancel
                </Button>
              }
            />
            <Button
              variant="primary"
              tone="critical"
              size="sm"
              onClick={handleRevokeDevice}
              disabled={revoking}
            >
              {revoking ? "Revoking..." : "Revoke access"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>

      {/* Undo confirmation AlertDialog */}
      <AlertDialog
        open={undoTargetBatchId !== null}
        onOpenChange={(open) => {
          if (!open) setUndoTargetBatchId(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Reverse posted sync batch?</AlertDialogTitle>
            <AlertDialogDescription>
              This creates audited reversal entries for posted transactions and
              archives unused new accounts created by this batch.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose
              render={
                <Button variant="secondary" size="sm">
                  Cancel
                </Button>
              }
            />
            <Button
              variant="primary"
              tone="critical"
              size="sm"
              onClick={handleUndoBatch}
              disabled={busyBatchAction?.startsWith("undo:")}
            >
              Reverse batch
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>

      {/* Reject / Discard confirmation AlertDialog */}
      <AlertDialog
        open={rejectTargetBatchId !== null}
        onOpenChange={(open) => {
          if (!open && !busyBatchAction?.startsWith("reject:")) {
            setRejectTargetBatchId(null);
          }
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard this staged batch?</AlertDialogTitle>
            <AlertDialogDescription>
              Nothing will be posted to your books and temporary sync data will
              be removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose
              render={
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busyBatchAction?.startsWith("reject:")}
                >
                  Cancel
                </Button>
              }
            />
            <Button
              variant="primary"
              tone="critical"
              size="sm"
              type="button"
              onClick={handleRejectBatch}
              loading={busyBatchAction?.startsWith("reject:")}
            >
              Discard batch
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>

      {/* Staged Diff & Quick-Fix DetailSheet */}
      <DetailSheet
        open={inspectedBatch !== null}
        onOpenChange={(open) => {
          if (!open) setInspectBatchId(null);
        }}
        title="Inspect Staged Changes"
        description={
          inspectedBatch
            ? `${inspectedBatch.validItems} valid · ${inspectedBatch.quarantinedItems} need fixes`
            : undefined
        }
        footer={
          inspectedBatch && (
            <div className="flex w-full items-center justify-between gap-2">
              {canPost && inspectedBatch.openingDifference !== "0.00" ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => handleParkSuspense(inspectedBatch.id)}
                  disabled={busyBatchAction === `suspense:${inspectedBatch.id}`}
                >
                  Park opening diff in Suspense
                </Button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                {canPost &&
                  (inspectedBatch.status === "ready_for_approval" ||
                    inspectedBatch.status === "needs_fixes" ||
                    inspectedBatch.status === "validating" ||
                    inspectedBatch.status === "failed") && (
                    <Button
                      size="sm"
                      variant="secondary"
                      tone="critical"
                      type="button"
                      loading={
                        busyBatchAction === `reject:${inspectedBatch.id}`
                      }
                      onClick={() => setRejectTargetBatchId(inspectedBatch.id)}
                    >
                      Discard
                    </Button>
                  )}
                {canPost && inspectedBatch.status === "ready_for_approval" && (
                  <Button
                    size="sm"
                    variant="primary"
                    type="button"
                    loading={busyBatchAction === `approve:${inspectedBatch.id}`}
                    disabled={
                      (inspectedBatch.integrityReport?.criticalFailures ?? 0) >
                        0 ||
                      inspectedBatch.aiAudit?.status === "critical_anomalies"
                    }
                    onClick={() => handleApproveBatch(inspectedBatch.id)}
                  >
                    Approve &amp; post
                  </Button>
                )}
              </div>
            </div>
          )
        }
      >
        {inspectedBatch &&
          (() => {
            const invalidItems = inspectedBatch.items.filter(
              (i) =>
                i.validationStatus === "invalid" ||
                i.validationStatus === "conflict",
            );
            const validItemsList = inspectedBatch.items.filter(
              (i) => i.validationStatus === "valid",
            );
            const fallbackVisibleItems =
              drawerFilter === "invalid"
                ? invalidItems
                : drawerFilter === "valid"
                  ? validItemsList
                  : inspectedBatch.items;
            const visibleItems = pagedItems ?? fallbackVisibleItems;
            const negStockItems = visibleItems.filter(
              (i) =>
                (i.validationStatus === "invalid" ||
                  i.validationStatus === "conflict") &&
                i.reasonCode === "NEGATIVE_OPENING_STOCK",
            );
            const needsFixTotal =
              inspectedBatch.quarantinedItems + inspectedBatch.conflictItems;
            const report = inspectedBatch.integrityReport;
            const aiAudit = inspectedBatch.aiAudit;
            return (
              <div className="flex flex-col gap-3">
                {report && (
                  <Frame>
                    <FrameHeader>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <FrameTitle>Sync Integrity Check</FrameTitle>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={
                              report.guardrailStatus === "blocked"
                                ? "destructive-light"
                                : report.guardrailStatus === "warnings_only"
                                  ? "warning-light"
                                  : "success-light"
                            }
                          >
                            {report.guardrailStatus === "blocked"
                              ? `Blocked (${report.criticalFailures} critical)`
                              : report.guardrailStatus === "warnings_only"
                                ? `${report.warningCount} warning(s)`
                                : "Deterministic checks passed"}
                          </Badge>
                          {aiAudit && (
                            <Badge
                              variant={
                                aiAudit.status === "solid"
                                  ? "success-light"
                                  : aiAudit.status === "warnings"
                                    ? "warning-light"
                                    : aiAudit.status === "critical_anomalies"
                                      ? "destructive-light"
                                      : "secondary"
                              }
                            >
                              {aiAudit.status === "solid"
                                ? "AI audit: Solid"
                                : aiAudit.status === "warnings"
                                  ? "AI audit: Warnings"
                                  : aiAudit.status === "critical_anomalies"
                                    ? "AI audit: Critical"
                                    : "AI audit: Skipped"}
                            </Badge>
                          )}
                        </div>
                      </div>
                      <FrameDescription>
                        Pre-post reconciliation across stock units, HSN/GST
                        coverage, and ledger parity.
                      </FrameDescription>
                    </FrameHeader>
                    <FramePanel className="flex flex-col gap-3">
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-xs text-muted-foreground">
                            Opening stock
                          </span>
                          <span className="text-sm font-medium tabular-nums text-foreground">
                            <Money
                              value={report.stockSummary.totalOpeningValue}
                            />
                          </span>
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {report.stockSummary.goodsCount} goods ·{" "}
                            {report.stockSummary.serviceCount} svc
                          </span>
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <span className="text-xs text-muted-foreground">
                            Units &amp; HSN
                          </span>
                          <span className="text-sm font-medium tabular-nums text-foreground">
                            {report.stockSummary.unitCoveragePct}% ·{" "}
                            {report.stockSummary.hsnCoveragePct}%
                          </span>
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {report.stockSummary.itemsWithAltUnits} dual-unit
                            items
                          </span>
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <span className="text-xs text-muted-foreground">
                            Ledgers
                          </span>
                          <span className="text-sm font-medium tabular-nums text-foreground">
                            {report.ledgerSummary.totalLedgers}
                          </span>
                          <span className="text-xs tabular-nums text-muted-foreground">
                            Diff{" "}
                            <Money
                              value={report.ledgerSummary.openingDifference}
                            />
                          </span>
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <span className="text-xs text-muted-foreground">
                            Vouchers
                          </span>
                          <span className="text-sm font-medium tabular-nums text-foreground">
                            {report.voucherSummary.balancedVouchers}/
                            {report.voucherSummary.totalVouchers}
                          </span>
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {report.voucherSummary.totalInventoryLines} stock
                            lines
                          </span>
                        </div>
                      </div>
                      {aiAudit && (
                        <div className="flex flex-col gap-1.5 border-t pt-2">
                          <p className="text-xs text-muted-foreground">
                            {aiAudit.summary}
                            {aiAudit.status !== "skipped_unconfigured" && (
                              <span className="tabular-nums">
                                {" "}
                                ({Math.round(aiAudit.confidence * 100)}%
                                confidence)
                              </span>
                            )}
                          </p>
                          {aiAudit.findings.length > 0 && (
                            <ul className="flex flex-col gap-1">
                              {aiAudit.findings.slice(0, 5).map((f, idx) => (
                                <li
                                  key={`${f.code}-${idx}`}
                                  className="text-xs text-foreground"
                                >
                                  <span className="font-medium">
                                    [{f.severity}] {f.code}:
                                  </span>{" "}
                                  {f.message}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </FramePanel>
                  </Frame>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      type="button"
                      variant={
                        drawerFilter === "invalid" ? "primary" : "secondary"
                      }
                      onClick={() => setDrawerFilter("invalid")}
                    >
                      Needs fix ({needsFixTotal})
                    </Button>
                    <Button
                      size="sm"
                      type="button"
                      variant={
                        drawerFilter === "valid" ? "primary" : "secondary"
                      }
                      onClick={() => setDrawerFilter("valid")}
                    >
                      Valid ({inspectedBatch.validItems})
                    </Button>
                    <Button
                      size="sm"
                      type="button"
                      variant={drawerFilter === "all" ? "primary" : "secondary"}
                      onClick={() => setDrawerFilter("all")}
                    >
                      All ({inspectedBatch.totalItems})
                    </Button>
                  </div>
                  {canPost && negStockItems.length > 1 && (
                    <Button
                      size="sm"
                      type="button"
                      variant="secondary"
                      loading={busyBatchAction === "fix:bulk-neg-stock"}
                      onClick={() =>
                        void handleBulkZeroNegativeStock(negStockItems)
                      }
                    >
                      Zero out all negative opening stock (
                      {negStockItems.length})
                    </Button>
                  )}
                </div>
                {inspectedBatch.openingDifference !== "0.00" && (
                  <Alert variant="warning">
                    <AlertDescription>
                      Opening balances difference detected:{" "}
                      <Money value={inspectedBatch.openingDifference} />.
                      Resolve entries or explicitly park the remainder in
                      Suspense.
                    </AlertDescription>
                  </Alert>
                )}
                {visibleItems.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No items match the current filter.
                  </p>
                ) : (
                  visibleItems.map((item) => (
                    <Frame key={item.id}>
                      <FramePanel className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-foreground">
                            {item.sourceName}
                          </span>
                          <div className="flex items-center gap-2">
                            <Money value={item.amount} />
                            <Badge
                              variant={
                                item.validationStatus === "valid"
                                  ? "success-light"
                                  : item.validationStatus === "noop"
                                    ? "secondary"
                                    : "warning-light"
                              }
                            >
                              {item.validationStatus === "valid"
                                ? "Valid"
                                : item.validationStatus === "noop"
                                  ? "Unchanged"
                                  : "Needs fix"}
                            </Badge>
                          </div>
                        </div>
                        {item.reasonDetail && (
                          <p className="text-xs text-muted-foreground">
                            {item.reasonDetail}
                          </p>
                        )}
                        {item.validationStatus === "invalid" &&
                          canPost &&
                          (() => {
                            const prompt = item.reasonCode
                              ? INLINE_FIX_PROMPTS[item.reasonCode]
                              : undefined;
                            if (!prompt) {
                              return (
                                <p className="text-xs text-muted-foreground">
                                  {inlineFixHint(item.reasonCode)}
                                </p>
                              );
                            }
                            return (
                              <div className="flex items-center gap-2">
                                <Input
                                  size="sm"
                                  placeholder={prompt}
                                  value={fixDrafts[item.id] ?? ""}
                                  onChange={(e) =>
                                    setFixDrafts((prev) => ({
                                      ...prev,
                                      [item.id]: e.target.value,
                                    }))
                                  }
                                />
                                {item.reasonCode ===
                                  "NEGATIVE_OPENING_STOCK" && (
                                  <Button
                                    size="sm"
                                    type="button"
                                    variant="secondary"
                                    onClick={() =>
                                      void handleFixItem(item, "0")
                                    }
                                    disabled={
                                      busyBatchAction === `fix:${item.id}`
                                    }
                                  >
                                    Set to 0
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => void handleFixItem(item)}
                                  disabled={
                                    busyBatchAction === `fix:${item.id}`
                                  }
                                >
                                  Apply fix
                                </Button>
                              </div>
                            );
                          })()}
                      </FramePanel>
                    </Frame>
                  ))
                )}
                {pagedHasMore && (
                  <div className="flex justify-center pt-1">
                    <Button
                      size="sm"
                      type="button"
                      variant="secondary"
                      loading={loadingDrawerPage}
                      onClick={() =>
                        void loadDrawerPage(
                          inspectedBatch.id,
                          drawerFilter,
                          pagedNextOffset,
                          true,
                        )
                      }
                    >
                      Load more items ({visibleItems.length} loaded)
                    </Button>
                  </div>
                )}
              </div>
            );
          })()}
      </DetailSheet>

      {/* Two-way write-back risk acknowledgment AlertDialog */}
      <AlertDialog
        open={writebackDialogOpen}
        onOpenChange={setWritebackDialogOpen}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Enable Two-Way Desktop Write-Back?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Turning on outbound write-back lets approved entries and accounts
              be pushed directly to your paired desktop company. Test on a
              sandbox company first and keep regular backups before enabling in
              daily operations.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="secondary" />}>
              Cancel
            </AlertDialogClose>
            <Button
              variant="primary"
              tone="critical"
              disabled={savingWriteback}
              onClick={() => void applyWritebackSetting(true, true)}
            >
              {savingWriteback
                ? "Enabling..."
                : "I understand — enable write-back"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </div>
  );
}
