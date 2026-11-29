"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  captureEventSchema,
  type CaptureEvent,
  type CaptureEventType,
} from "@indisoftpro/contracts";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import { useCompanyHref } from "@/lib/company-urls";
import {
  DEFAULT_SCANNER_SETTINGS,
  loadScannerSettings,
  playCaptureTone,
  saveScannerSettings,
  useHardwareScanner,
  type ScannerSettings,
} from "./use-hardware-scanner";
import { selectCaptureConsumer } from "./burst-detector";

export { selectCaptureConsumer };

export type CaptureConsumerHandler = (
  event: CaptureEvent,
) => void | Promise<void>;

interface ConsumerEntry {
  id: number;
  types: ReadonlySet<CaptureEventType>;
  priority: number;
  order: number;
  handlerRef: React.MutableRefObject<CaptureConsumerHandler>;
}

interface CaptureContextValue {
  emitCaptureEvent: (event: CaptureEvent) => Promise<boolean>;
  registerConsumer: (entry: ConsumerEntry) => () => void;
  settings: ScannerSettings;
  updateSettings: (patch: Partial<ScannerSettings>) => void;
  lastCapturedAt: number | null;
  activeConsumerCount: number;
}

const CaptureContext = React.createContext<CaptureContextValue | null>(null);

export function CaptureProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const [settings, setSettings] = React.useState<ScannerSettings>(
    DEFAULT_SCANNER_SETTINGS,
  );
  const [activeConsumerCount, setActiveConsumerCount] = React.useState(0);
  const consumersRef = React.useRef<Map<number, ConsumerEntry>>(new Map());

  React.useEffect(() => {
    setSettings(loadScannerSettings());
  }, []);

  const updateSettings = React.useCallback((patch: Partial<ScannerSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveScannerSettings(next);
      return next;
    });
  }, []);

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

      const consumer = selectCaptureConsumer(
        consumersRef.current.values(),
        event.type,
      );
      if (!consumer) {
        playCaptureTone("unknown", settings.muted);
        toastManager.add({
          title: "Nothing to scan into here",
          description:
            "Open a purchase bill, item editor, or stock count to use this scan.",
          type: "info",
          actionProps: {
            children: "Open Capture Inbox",
            onClick: () => router.push(hrefFor("/capture/inbox")),
          },
        });
        return false;
      }

      playCaptureTone("ok", settings.muted);
      await consumer.handlerRef.current(event);
      return true;
    },
    [hrefFor, router, settings.muted],
  );

  const { lastCapturedAt } = useHardwareScanner(settings, (ev) => {
    void emitCaptureEvent(ev);
  });

  const value = React.useMemo<CaptureContextValue>(
    () => ({
      emitCaptureEvent,
      registerConsumer,
      settings,
      updateSettings,
      lastCapturedAt,
      activeConsumerCount,
    }),
    [
      activeConsumerCount,
      emitCaptureEvent,
      lastCapturedAt,
      registerConsumer,
      settings,
      updateSettings,
    ],
  );

  return (
    <CaptureContext.Provider value={value}>{children}</CaptureContext.Provider>
  );
}

let nextConsumerId = 1;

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
