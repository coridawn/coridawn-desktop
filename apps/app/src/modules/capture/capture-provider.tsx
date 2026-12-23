"use client";

import * as React from "react";
import QRCode from "qrcode";
import {
  captureEventSchema,
  type CaptureEvent,
  type CaptureEventType,
} from "@coridawn/contracts";
import { selectCaptureConsumer } from "./burst-detector";
import {
  DEFAULT_SCANNER_SETTINGS,
  loadScannerSettings,
  playCaptureTone,
  saveScannerSettings,
  useHardwareScanner,
  type ScannerSettings,
} from "./use-hardware-scanner";
import { isCoridawnPairingUrl } from "@/lib/capture/scan-classifier";
import type { SmartScanResolutionResponse } from "@/lib/capture/resolve-scan-service";
import { CompanionModal } from "./companion-modal";
import { SmartScanActionCard } from "./smart-scan-card";

export { selectCaptureConsumer };

export type CaptureConsumerHandler = (
  event: CaptureEvent,
) => void | Promise<void>;

export type CompanionTargetContext =
  "inbox" | "voucher" | "item" | "stock_count";

export type CompanionStatus =
  "idle" | "connecting" | "waiting" | "claimed" | "disconnected" | "expired";

export interface CompanionSessionInfo {
  sessionId: string;
  pairUrl: string;
  pin: string;
  maskedCompanyLabel: string;
  expiresAt: string;
}

export interface CompanionReceivedItem {
  id: string;
  seq: number;
  type: "barcode" | "tax_qr" | "document" | "label_image";
  payloadText: string | null;
  blobId: string | null;
  receivedAt: string;
  count: number;
  resolution: SmartScanResolutionResponse | null;
  resolving: boolean;
}

export interface SmartScanState {
  open: boolean;
  loading: boolean;
  rawValue: string;
  kind: "barcode" | "qr";
  repeatCount: number;
  resolution: SmartScanResolutionResponse | null;
  error: string | null;
}

interface ConsumerEntry {
  id: number;
  types: ReadonlySet<CaptureEventType>;
  priority: number;
  order: number;
  handlerRef: React.MutableRefObject<CaptureConsumerHandler>;
}

interface CaptureContextValue {
  settings: ScannerSettings;
  updateSettings: (patch: Partial<ScannerSettings>) => void;
  lastCapturedAt: number | null;
  activeConsumerCount: number;
  registerConsumer: (entry: ConsumerEntry) => () => void;
  emitCaptureEvent: (event: CaptureEvent) => Promise<boolean>;

  // Persistent phone companion state
  companionOpen: boolean;
  setCompanionOpen: (open: boolean) => void;
  companionTargetContext: CompanionTargetContext;
  openCompanion: (targetContext?: CompanionTargetContext) => void;
  companionSession: CompanionSessionInfo | null;
  companionQrDataUrl: string | null;
  companionStatus: CompanionStatus;
  companionDeviceLabel: string | null;
  companionLastSeen: string | null;
  companionTransportMode: "sse" | "polling";
  companionError: string | null;
  companionReceived: CompanionReceivedItem[];
  startCompanionSession: (options?: {
    forceNew?: boolean;
    targetContext?: CompanionTargetContext;
  }) => Promise<void>;
  disconnectCompanionSession: () => Promise<void>;

  // Smart Scan Action Card
  smartScan: SmartScanState;
  openSmartScanCard: (
    rawValue: string,
    kind: "barcode" | "qr",
    repeatCount?: number,
    preResolved?: SmartScanResolutionResponse | null,
  ) => void;
  closeSmartScan: () => void;
}

const CaptureContext = React.createContext<CaptureContextValue | null>(null);

const INITIAL_SMART_SCAN: SmartScanState = {
  open: false,
  loading: false,
  rawValue: "",
  kind: "barcode",
  repeatCount: 1,
  resolution: null,
  error: null,
};

let nextConsumerId = 1;

export function CaptureProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = React.useState<ScannerSettings>(
    DEFAULT_SCANNER_SETTINGS,
  );
  const [activeConsumerCount, setActiveConsumerCount] = React.useState(0);

  // Persistent Phone Companion state
  const [companionOpen, setCompanionOpen] = React.useState(false);
  const [companionTargetContext, setCompanionTargetContext] =
    React.useState<CompanionTargetContext>("inbox");
  const [companionSession, setCompanionSession] =
    React.useState<CompanionSessionInfo | null>(null);
  const [companionQrDataUrl, setCompanionQrDataUrl] = React.useState<
    string | null
  >(null);
  const [companionStatus, setCompanionStatus] =
    React.useState<CompanionStatus>("idle");
  const [companionDeviceLabel, setCompanionDeviceLabel] = React.useState<
    string | null
  >(null);
  const [companionLastSeen, setCompanionLastSeen] = React.useState<
    string | null
  >(null);
  const [companionTransportMode, setCompanionTransportMode] = React.useState<
    "sse" | "polling"
  >("sse");
  const [companionError, setCompanionError] = React.useState<string | null>(
    null,
  );
  const [companionReceived, setCompanionReceived] = React.useState<
    CompanionReceivedItem[]
  >([]);

  // Smart Scan floating card
  const [smartScan, setSmartScan] =
    React.useState<SmartScanState>(INITIAL_SMART_SCAN);

  const consumersRef = React.useRef<Map<number, ConsumerEntry>>(new Map());
  const cursorRef = React.useRef(0);
  const seenEventIdsRef = React.useRef<Set<string>>(new Set());
  const resolvedCacheRef = React.useRef<
    Map<string, SmartScanResolutionResponse>
  >(new Map());
  const companionOpenRef = React.useRef(companionOpen);
  React.useEffect(() => {
    companionOpenRef.current = companionOpen;
  }, [companionOpen]);

  React.useEffect(() => {
    setSettings(loadScannerSettings());
  }, []);

  const updateSettings = React.useCallback(
    (patch: Partial<ScannerSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        saveScannerSettings(next);
        return next;
      });
    },
    [],
  );

  const fetchResolution = React.useCallback(
    async (
      rawValue: string,
      kind: "barcode" | "qr",
    ): Promise<SmartScanResolutionResponse> => {
      const cacheKey = `${kind}:${rawValue}`;
      const cached = resolvedCacheRef.current.get(cacheKey);
      if (cached) return cached;

      const res = await fetch("/api/capture/resolve-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawValue, kind, allowAiEnrichment: true }),
      });
      const json = (await res.json()) as SmartScanResolutionResponse & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error ?? "Failed to classify scanned code.");
      }

      // Layer 3/4 enrichment: if unmatched by company DB / local resolver, enrich via public barcode catalog
      if (
        !json.matched &&
        json.kind !== "ignored_pairing_qr" &&
        kind === "barcode"
      ) {
        try {
          const lookupRes = await fetch("/api/capture/barcode-lookup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code: rawValue }),
          });
          if (lookupRes.ok) {
            const lookupJson = (await lookupRes.json()) as {
              ok?: boolean;
              data?: {
                title?: string | null;
                brand?: string | null;
                format?: string;
                gs1Country?: string | null;
                barcode?: string | null;
                suggestedHsn?: string | null;
                suggestedGstRate?: string | null;
                suggestedUom?: string | null;
                suggestedCategory?: string | null;
                imageUrl?: string | null;
                source?: string;
                matchedInCompany?: boolean;
                existingItem?: { id: string; name: string } | null;
              };
            };
            if (lookupJson.ok && lookupJson.data) {
              const info = lookupJson.data;
              const sp = new URLSearchParams();
              sp.set("barcode", info.barcode ?? rawValue);
              if (info.title) sp.set("name", info.title);
              if (info.suggestedHsn) sp.set("suggestedHsn", info.suggestedHsn);
              if (info.suggestedGstRate) {
                sp.set("suggestedGst", info.suggestedGstRate);
              }
              if (info.suggestedUom) sp.set("suggestedUnit", info.suggestedUom);
              if (info.suggestedCategory) {
                sp.set("suggestedCategory", info.suggestedCategory);
              }

              const metaSummary = [
                info.brand,
                info.suggestedUom ? `Unit: ${info.suggestedUom}` : null,
                info.suggestedHsn ? `HSN ${info.suggestedHsn}` : null,
                info.suggestedGstRate ? `${info.suggestedGstRate}% GST` : null,
              ]
                .filter(Boolean)
                .join(" · ");

              const enrichedTitle =
                info.title ??
                (info.gs1Country
                  ? `${info.gs1Country} ${info.format ?? "Code"} · Not in public catalog — create item`
                  : json.title);

              const enrichedActions = info.title
                ? [
                    {
                      id: "create-item-prefilled",
                      label: "Create New Stock Item (Prefilled)",
                      intent: "navigate" as const,
                      href: `/items/new?${sp.toString()}`,
                      variant: "primary" as const,
                    },
                    ...(json.actions ?? []).filter(
                      (a) => !a.href?.startsWith("/items/new"),
                    ),
                  ]
                : (json.actions ?? []).map((a) =>
                    a.href?.startsWith("/items/new")
                      ? { ...a, href: `/items/new?${sp.toString()}` }
                      : a,
                  );

              const enriched: SmartScanResolutionResponse = {
                ...json,
                title: enrichedTitle,
                subtitle: metaSummary || json.subtitle,
                formatLabel: info.format || json.formatLabel,
                isAiSuggestion: Boolean(info.title),
                actions: enrichedActions,
              };
              resolvedCacheRef.current.set(cacheKey, enriched);
              return enriched;
            }
          }
        } catch {
          // Graceful fallback to original resolution
        }
      }

      if (json.kind !== "ignored_pairing_qr") {
        resolvedCacheRef.current.set(cacheKey, json);
      }
      return json;
    },
    [],
  );

  const openSmartScanCard = React.useCallback(
    (
      rawValue: string,
      kind: "barcode" | "qr",
      repeatCount = 1,
      preResolved?: SmartScanResolutionResponse | null,
    ) => {
      if (isCoridawnPairingUrl(rawValue)) return;
      const cacheKey = `${kind}:${rawValue}`;
      const resolved =
        preResolved ?? resolvedCacheRef.current.get(cacheKey) ?? null;

      if (resolved?.kind === "ignored_pairing_qr") return;

      setSmartScan({
        open: true,
        loading: !resolved,
        rawValue,
        kind,
        repeatCount,
        resolution: resolved,
        error: null,
      });

      if (!resolved) {
        void fetchResolution(rawValue, kind)
          .then((result) => {
            if (result.kind === "ignored_pairing_qr") {
              setSmartScan(INITIAL_SMART_SCAN);
              return;
            }
            setSmartScan((prev) =>
              prev.rawValue === rawValue
                ? { ...prev, loading: false, resolution: result, error: null }
                : prev,
            );
          })
          .catch((err) => {
            setSmartScan((prev) =>
              prev.rawValue === rawValue
                ? {
                    ...prev,
                    loading: false,
                    error:
                      err instanceof Error
                        ? err.message
                        : "Could not resolve scan.",
                  }
                : prev,
            );
          });
      }
    },
    [fetchResolution],
  );

  const closeSmartScan = React.useCallback(() => {
    setSmartScan((prev) => ({ ...prev, open: false }));
  }, []);

  const retrySmartScan = React.useCallback(() => {
    const { rawValue, kind, repeatCount } = smartScan;
    if (!rawValue) return;
    resolvedCacheRef.current.delete(`${kind}:${rawValue}`);
    openSmartScanCard(rawValue, kind, repeatCount, null);
  }, [openSmartScanCard, smartScan]);

  const refreshAfterBarcodeLink = React.useCallback(() => {
    const { rawValue, kind, repeatCount } = smartScan;
    if (!rawValue) return;
    resolvedCacheRef.current.delete(`${kind}:${rawValue}`);
    openSmartScanCard(rawValue, kind, repeatCount, null);
  }, [openSmartScanCard, smartScan]);

  const registerConsumer = React.useCallback((entry: ConsumerEntry) => {
    consumersRef.current.set(entry.id, entry);
    setActiveConsumerCount(consumersRef.current.size);
    return () => {
      consumersRef.current.delete(entry.id);
      setActiveConsumerCount(consumersRef.current.size);
    };
  }, []);

  const emitCaptureEvent = React.useCallback(
    async (rawEvent: CaptureEvent): Promise<boolean> => {
      const parsed = captureEventSchema.safeParse(rawEvent);
      if (!parsed.success) return false;
      const event = parsed.data;

      if (event.rawValue && isCoridawnPairingUrl(event.rawValue)) {
        return true;
      }

      const consumer = selectCaptureConsumer(
        consumersRef.current.values(),
        event.type,
      );
      if (!consumer) {
        if (event.rawValue) {
          playCaptureTone("ok", settings.muted);
          const kind = event.type === "tax_qr" ? "qr" : "barcode";
          openSmartScanCard(event.rawValue, kind, 1, null);
          return true;
        }
        playCaptureTone("unknown", settings.muted);
        return false;
      }

      playCaptureTone("ok", settings.muted);
      await consumer.handlerRef.current(event);
      return true;
    },
    [openSmartScanCard, settings.muted],
  );

  const { lastCapturedAt } = useHardwareScanner(settings, (ev) => {
    void emitCaptureEvent(ev);
  });

  const startCompanionSession = React.useCallback(
    async (options?: {
      forceNew?: boolean;
      targetContext?: CompanionTargetContext;
    }) => {
      const nextTarget = options?.targetContext ?? companionTargetContext;
      if (options?.targetContext) {
        setCompanionTargetContext(options.targetContext);
      }

      const isAlreadyAlive =
        !options?.forceNew &&
        companionSession &&
        (companionStatus === "waiting" || companionStatus === "claimed");

      if (isAlreadyAlive) {
        return;
      }

      if (options?.forceNew && companionSession?.sessionId) {
        void fetch(
          `/api/capture/sessions/${encodeURIComponent(companionSession.sessionId)}`,
          { method: "DELETE" },
        ).catch(() => {});
      }

      setCompanionError(null);
      setCompanionStatus("connecting");
      cursorRef.current = 0;
      seenEventIdsRef.current.clear();
      setCompanionReceived([]);

      try {
        const res = await fetch("/api/capture/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetContext: nextTarget }),
        });
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(j.error ?? "Unable to start companion session.");
        }
        const data = (await res.json()) as CompanionSessionInfo;
        setCompanionSession(data);
        setCompanionStatus("waiting");
        setCompanionDeviceLabel(null);
        setCompanionLastSeen(null);
        setCompanionTransportMode("sse");

        const qrUrl = await QRCode.toDataURL(data.pairUrl, {
          width: 220,
          margin: 1,
          errorCorrectionLevel: "M",
        });
        setCompanionQrDataUrl(qrUrl);
      } catch (err) {
        setCompanionError(
          err instanceof Error
            ? err.message
            : "Failed to start pairing session.",
        );
        setCompanionStatus("idle");
      }
    },
    [companionSession, companionStatus, companionTargetContext],
  );

  const disconnectCompanionSession = React.useCallback(async () => {
    const sessionId = companionSession?.sessionId;
    if (sessionId) {
      await fetch(`/api/capture/sessions/${encodeURIComponent(sessionId)}`, {
        method: "DELETE",
      }).catch(() => {});
    }
    setCompanionSession(null);
    setCompanionQrDataUrl(null);
    setCompanionStatus("disconnected");
    setCompanionDeviceLabel(null);
    setCompanionLastSeen(null);
    setCompanionTransportMode("sse");
    setCompanionReceived([]);
    seenEventIdsRef.current.clear();
    cursorRef.current = 0;
  }, [companionSession?.sessionId]);

  const openCompanion = React.useCallback(
    (targetContext?: CompanionTargetContext) => {
      if (targetContext) {
        setCompanionTargetContext(targetContext);
      }
      setCompanionOpen(true);
      void startCompanionSession({ targetContext });
    },
    [startCompanionSession],
  );

  const handleIncomingCompanionEvent = React.useCallback(
    (ev: {
      id: string;
      seq: number;
      type: "barcode" | "tax_qr" | "document" | "label_image";
      payloadText: string | null;
      blobId: string | null;
      createdAt: string;
    }) => {
      if (seenEventIdsRef.current.has(ev.id)) return;
      seenEventIdsRef.current.add(ev.id);
      cursorRef.current = Math.max(cursorRef.current, ev.seq);

      const rawText = ev.payloadText?.trim() ?? "";
      if (rawText && isCoridawnPairingUrl(rawText)) {
        return;
      }

      const dedupKey = rawText ? `${ev.type}:${rawText}` : ev.id;
      const scanKind: "barcode" | "qr" =
        ev.type === "tax_qr" ? "qr" : "barcode";

      let nextRepeatCount = 1;
      setCompanionReceived((prev) => {
        const existingIdx = prev.findIndex(
          (row) =>
            (row.payloadText ? `${row.type}:${row.payloadText}` : row.id) ===
            dedupKey,
        );
        if (existingIdx >= 0) {
          const existing = prev[existingIdx]!;
          nextRepeatCount = existing.count + 1;
          const updated: CompanionReceivedItem = {
            ...existing,
            seq: ev.seq,
            receivedAt: ev.createdAt,
            count: nextRepeatCount,
          };
          const without = prev.filter((_, i) => i !== existingIdx);
          return [updated, ...without].slice(0, 20);
        }
        const created: CompanionReceivedItem = {
          id: ev.id,
          seq: ev.seq,
          type: ev.type,
          payloadText: ev.payloadText,
          blobId: ev.blobId,
          receivedAt: ev.createdAt,
          count: 1,
          resolution: rawText
            ? (resolvedCacheRef.current.get(`${scanKind}:${rawText}`) ?? null)
            : null,
          resolving: Boolean(
            rawText && (ev.type === "barcode" || ev.type === "tax_qr"),
          ),
        };
        return [created, ...prev].slice(0, 20);
      });

      if (rawText && (ev.type === "barcode" || ev.type === "tax_qr")) {
        const consumer = selectCaptureConsumer(
          consumersRef.current.values(),
          ev.type,
        );
        if (consumer) {
          void emitCaptureEvent({
            id: ev.id,
            type: ev.type,
            source: ev.type === "tax_qr" ? "gst_qr" : "companion_scan",
            rawValue: rawText,
            capturedAt: ev.createdAt,
          });
        } else {
          playCaptureTone("ok", settings.muted);
        }

        void fetchResolution(rawText, scanKind)
          .then((resolved) => {
            setCompanionReceived((prev) =>
              prev.map((row) =>
                (row.payloadText
                  ? `${row.type}:${row.payloadText}`
                  : row.id) === dedupKey
                  ? { ...row, resolving: false, resolution: resolved }
                  : row,
              ),
            );
            if (!consumer && !companionOpenRef.current) {
              openSmartScanCard(rawText, scanKind, nextRepeatCount, resolved);
            }
          })
          .catch(() => {
            setCompanionReceived((prev) =>
              prev.map((row) =>
                (row.payloadText
                  ? `${row.type}:${row.payloadText}`
                  : row.id) === dedupKey
                  ? { ...row, resolving: false }
                  : row,
              ),
            );
            if (!consumer && !companionOpenRef.current) {
              openSmartScanCard(rawText, scanKind, nextRepeatCount, null);
            }
          });
      }
    },
    [emitCaptureEvent, fetchResolution, openSmartScanCard, settings.muted],
  );

  // Persistent SSE / polling loop lives in CaptureProvider (never tied to modal open state)
  React.useEffect(() => {
    const sessionId = companionSession?.sessionId;
    if (!sessionId) return;

    let cancelled = false;

    if (
      companionTransportMode === "sse" &&
      typeof EventSource !== "undefined"
    ) {
      let sseFailures = 0;
      const es = new EventSource(
        `/api/capture/sessions/${encodeURIComponent(sessionId)}/stream?after=${cursorRef.current}`,
      );

      es.addEventListener("status", (evt) => {
        if (cancelled) return;
        sseFailures = 0;
        try {
          const s = JSON.parse((evt as MessageEvent<string>).data) as {
            status: CompanionStatus;
            claimedDeviceLabel: string | null;
            lastSeenAt: string | null;
          };
          setCompanionStatus(s.status);
          setCompanionDeviceLabel(s.claimedDeviceLabel);
          setCompanionLastSeen(s.lastSeenAt);
        } catch {
          // Ignore malformed status frame
        }
      });

      es.addEventListener("capture", (evt) => {
        if (cancelled) return;
        sseFailures = 0;
        try {
          const ev = JSON.parse((evt as MessageEvent<string>).data) as {
            id: string;
            seq: number;
            type: "barcode" | "tax_qr" | "document" | "label_image";
            payloadText: string | null;
            blobId: string | null;
            createdAt: string;
          };
          handleIncomingCompanionEvent(ev);
        } catch {
          // Ignore malformed capture frame
        }
      });

      es.onerror = () => {
        sseFailures += 1;
        if (sseFailures >= 3) {
          es.close();
          if (!cancelled) setCompanionTransportMode("polling");
        }
      };

      return () => {
        cancelled = true;
        es.close();
      };
    }

    const poll = async () => {
      if (cancelled) return;
      try {
        const res = await fetch(
          `/api/capture/sessions/${encodeURIComponent(sessionId)}/events?after=${cursorRef.current}`,
          { cache: "no-store" },
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          session: {
            status: CompanionStatus;
            claimedDeviceLabel: string | null;
            lastSeenAt: string | null;
          };
          events: Array<{
            id: string;
            seq: number;
            type: "barcode" | "tax_qr" | "document" | "label_image";
            payloadText: string | null;
            blobId: string | null;
            createdAt: string;
          }>;
        };
        setCompanionStatus(data.session.status);
        setCompanionDeviceLabel(data.session.claimedDeviceLabel);
        setCompanionLastSeen(data.session.lastSeenAt);
        for (const ev of data.events) {
          handleIncomingCompanionEvent(ev);
        }
      } catch {
        // Keep polling while session is live
      }
    };

    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    companionSession?.sessionId,
    companionTransportMode,
    handleIncomingCompanionEvent,
  ]);

  const value = React.useMemo<CaptureContextValue>(
    () => ({
      settings,
      updateSettings,
      lastCapturedAt,
      activeConsumerCount,
      registerConsumer,
      emitCaptureEvent,
      companionOpen,
      setCompanionOpen,
      companionTargetContext,
      openCompanion,
      companionSession,
      companionQrDataUrl,
      companionStatus,
      companionDeviceLabel,
      companionLastSeen,
      companionTransportMode,
      companionError,
      companionReceived,
      startCompanionSession,
      disconnectCompanionSession,
      smartScan,
      openSmartScanCard,
      closeSmartScan,
    }),
    [
      settings,
      updateSettings,
      lastCapturedAt,
      activeConsumerCount,
      registerConsumer,
      emitCaptureEvent,
      companionOpen,
      companionTargetContext,
      openCompanion,
      companionSession,
      companionQrDataUrl,
      companionStatus,
      companionDeviceLabel,
      companionLastSeen,
      companionTransportMode,
      companionError,
      companionReceived,
      startCompanionSession,
      disconnectCompanionSession,
      smartScan,
      openSmartScanCard,
      closeSmartScan,
    ],
  );

  return (
    <CaptureContext.Provider value={value}>
      {children}
      <CompanionModal
        open={companionOpen}
        onOpenChange={setCompanionOpen}
        targetContext={companionTargetContext}
      />
      <SmartScanActionCard
        error={smartScan.error}
        loading={smartScan.loading}
        onClose={closeSmartScan}
        onLinkedSuccess={refreshAfterBarcodeLink}
        onRetry={retrySmartScan}
        open={smartScan.open}
        rawValue={smartScan.rawValue}
        repeatCount={smartScan.repeatCount}
        resolution={smartScan.resolution}
      />
    </CaptureContext.Provider>
  );
}

export function useCaptureConsumer(
  types: readonly CaptureEventType[],
  handler: CaptureConsumerHandler,
  options?: { priority?: number; enabled?: boolean },
): void {
  const ctx = React.useContext(CaptureContext);
  const handlerRef = React.useRef(handler);
  handlerRef.current = handler;

  const priority = options?.priority ?? 0;
  const enabled = options?.enabled ?? true;
  const typesKey = types.join(",");

  React.useEffect(() => {
    if (!ctx || !enabled) return;
    const id = nextConsumerId++;
    const entry: ConsumerEntry = {
      id,
      types: new Set(typesKey.split(",").filter(Boolean) as CaptureEventType[]),
      priority,
      order: id,
      handlerRef,
    };
    return ctx.registerConsumer(entry);
  }, [ctx, enabled, priority, typesKey]);
}

export function useCaptureContext(): CaptureContextValue {
  const ctx = React.useContext(CaptureContext);
  if (!ctx) {
    throw new Error("useCaptureContext must be used inside CaptureProvider");
  }
  return ctx;
}

export function useOptionalCaptureContext(): CaptureContextValue | null {
  return React.useContext(CaptureContext);
}
