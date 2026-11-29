"use client";

import * as React from "react";
import QRCode from "qrcode";
import {
  captureEventSchema,
  generateUuidV7,
  type CaptureEvent,
} from "@indisoftpro/contracts";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  CheckCircleIcon,
  PhoneIcon,
  RefreshCwIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useOptionalCaptureContext } from "./capture-provider";

interface CreatedSessionPayload {
  sessionId: string;
  pairUrl: string;
  pin: string;
  maskedCompanyLabel: string;
  targetContext: string;
  expiresAt: string;
}

interface ReceivedStripItem {
  id: string;
  type: string;
  summary: string;
  receivedAt: string;
}

function formatSpacedPin(pin: string): string {
  return pin.length === 8 ? `${pin.slice(0, 4)} ${pin.slice(4)}` : pin;
}

export function CompanionModal({
  open,
  onOpenChange,
  targetContext = "inbox",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetContext?: "inbox" | "voucher" | "item" | "stock_count";
}) {
  const capture = useOptionalCaptureContext();
  const [session, setSession] = React.useState<CreatedSessionPayload | null>(null);
  const [qrDataUrl, setQrDataUrl] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<
    "idle" | "creating" | "pending" | "paired" | "revoked" | "expired" | "error"
  >("idle");
  const [deviceLabel, setDeviceLabel] = React.useState<string | null>(null);
  const [lastSeen, setLastSeen] = React.useState<string | null>(null);
  const [transportMode, setTransportMode] = React.useState<"sse" | "poll">("sse");
  const [received, setReceived] = React.useState<ReceivedStripItem[]>([]);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const cursorRef = React.useRef(0);
  const seenEventIdsRef = React.useRef<Set<string>>(new Set());

  const handleIncomingEvent = React.useCallback(
    (raw: {
      id: string;
      seq: number;
      type: CaptureEvent["type"];
      source: CaptureEvent["source"];
      payloadText: string | null;
      blobId: string | null;
      blobMime: string | null;
      blobBytes: number | null;
      receivedAt: string;
    }) => {
      cursorRef.current = Math.max(cursorRef.current, raw.seq);
      if (seenEventIdsRef.current.has(raw.id)) return;
      seenEventIdsRef.current.add(raw.id);

      setReceived((prev) => [
        {
          id: raw.id,
          type: raw.type,
          summary: raw.payloadText
            ? raw.payloadText.slice(0, 40)
            : `Media (${raw.blobMime ?? "file"})`,
          receivedAt: raw.receivedAt,
        },
        ...prev.slice(0, 9),
      ]);

      const parsed = captureEventSchema.safeParse({
        id: generateUuidV7(),
        type: raw.type,
        source: raw.source,
        ...(raw.payloadText ? { rawValue: raw.payloadText } : {}),
        ...(raw.blobId && raw.blobMime && raw.blobBytes
          ? {
              blobRef: {
                blobId: raw.blobId,
                mime: raw.blobMime,
                bytes: raw.blobBytes,
              },
            }
          : {}),
        capturedAt: new Date().toISOString(),
        deviceLabel: deviceLabel ?? "Phone Companion",
      });
      if (parsed.success && capture) {
        void capture.emitCaptureEvent(parsed.data);
      }
    },
    [capture, deviceLabel],
  );

  const startSession = React.useCallback(async () => {
    setStatus("creating");
    setErrorMsg(null);
    cursorRef.current = 0;
    seenEventIdsRef.current.clear();
    setReceived([]);
    try {
      const res = await fetch("/api/capture/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetContext }),
      });
      if (!res.ok) {
        setStatus("error");
        setErrorMsg("Could not create pairing session. Please try again.");
        return;
      }
      const data = (await res.json()) as CreatedSessionPayload;
      setSession(data);
      setStatus("pending");
      const url = await QRCode.toDataURL(data.pairUrl, {
        width: 192,
        margin: 1,
      });
      setQrDataUrl(url);
    } catch {
      setStatus("error");
      setErrorMsg("Failed to initialize phone pairing.");
    }
  }, [targetContext]);

  const disconnectSession = React.useCallback(async (id: string) => {
    await fetch(`/api/capture/sessions/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }).catch(() => {});
  }, []);

  // Create session on open, revoke on close
  React.useEffect(() => {
    if (open) {
      void startSession();
    } else if (session?.sessionId) {
      void disconnectSession(session.sessionId);
      setSession(null);
      setQrDataUrl(null);
      setStatus("idle");
      setTransportMode("sse");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Transport: bounded SSE with automatic fallback to 1.5s cursor polling after 2 SSE errors
  React.useEffect(() => {
    if (!open || !session?.sessionId) return;
    const sessionId = session.sessionId;
    let cancelled = false;

    if (transportMode === "sse" && typeof EventSource !== "undefined") {
      let sseFailures = 0;
      const es = new EventSource(
        `/api/capture/sessions/${encodeURIComponent(sessionId)}/stream?after=${cursorRef.current}`,
      );

      es.addEventListener("status", (ev) => {
        if (cancelled) return;
        const info = JSON.parse((ev as MessageEvent).data) as {
          status: typeof status;
          pairedDeviceLabel: string | null;
          lastActivityAt: string;
        };
        setStatus(info.status);
        setDeviceLabel(info.pairedDeviceLabel);
        setLastSeen(info.lastActivityAt);
      });

      es.addEventListener("capture", (ev) => {
        if (cancelled) return;
        const row = JSON.parse((ev as MessageEvent).data);
        handleIncomingEvent(row);
      });

      es.onerror = () => {
        sseFailures += 1;
        if (sseFailures >= 2 && !cancelled) {
          es.close();
          setTransportMode("poll");
        }
      };

      return () => {
        cancelled = true;
        es.close();
      };
    }

    const timer = window.setInterval(async () => {
      if (cancelled) return;
      try {
        const res = await fetch(
          `/api/capture/sessions/${encodeURIComponent(sessionId)}/events?after=${cursorRef.current}`,
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          session: {
            status: typeof status;
            pairedDeviceLabel: string | null;
            lastActivityAt: string;
          } | null;
          events: Array<Parameters<typeof handleIncomingEvent>[0]>;
        };
        if (data.session) {
          setStatus(data.session.status);
          setDeviceLabel(data.session.pairedDeviceLabel);
          setLastSeen(data.session.lastActivityAt);
        }
        for (const ev of data.events) {
          handleIncomingEvent(ev);
        }
      } catch {
        // Retry next tick
      }
    }, 1500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [handleIncomingEvent, open, session?.sessionId, transportMode]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PhoneIcon aria-hidden="true" className="size-4 text-primary" />
            <span>Pair phone companion</span>
          </DialogTitle>
          <DialogDescription>
            Scan the QR code with your phone camera or enter the 8-digit PIN at{" "}
            <span className="font-medium">/s</span>. Your phone only sends scans
            and photos — it cannot view company data.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-2">
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs"
          >
            <div className="flex items-center gap-2">
              <Badge
                variant={
                  status === "paired"
                    ? "success-light"
                    : status === "error" || status === "revoked" || status === "expired"
                      ? "destructive-light"
                      : "info-light"
                }
              >
                {status === "paired"
                  ? `Connected${deviceLabel ? ` · ${deviceLabel}` : ""}`
                  : status === "creating"
                    ? "Starting…"
                    : status === "pending"
                      ? "Waiting for phone"
                      : status}
              </Badge>
              {lastSeen && status === "paired" ? (
                <span className="text-muted-foreground tabular-nums">
                  Active
                </span>
              ) : null}
            </div>
            <span className="text-muted-foreground">
              {transportMode === "sse" ? "Live stream" : "Polling"}
            </span>
          </div>

          {errorMsg ? (
            <p className="text-sm text-destructive">{errorMsg}</p>
          ) : null}

          {session && qrDataUrl ? (
            <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt="QR code to pair phone companion"
                width={160}
                height={160}
                className="rounded-lg border border-border bg-card p-1"
              />
              <div className="flex flex-1 flex-col gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  8-digit fallback PIN (5 min)
                </span>
                <p
                  data-testid="companion-pin-display"
                  className="text-xl font-semibold tracking-widest tabular-nums"
                >
                  {formatSpacedPin(session.pin)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Single-device lock. Closing this dialog disconnects the phone.
                </p>
              </div>
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Received items ({received.length})
            </span>
            {received.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">
                No scans or photos received yet.
              </p>
            ) : (
              <ul className="flex max-h-36 flex-col gap-1 overflow-y-auto">
                {received.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <CheckCircleIcon
                        aria-hidden="true"
                        className="size-3.5 shrink-0 text-primary"
                      />
                      <span className="truncate tabular-nums">
                        {item.summary}
                      </span>
                    </span>
                    <Badge variant="neutral">{item.type}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void startSession()}
          >
            <RefreshCwIcon aria-hidden="true" className="size-3.5" />
            <span>New code</span>
          </Button>
          {session ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await disconnectSession(session.sessionId);
                setStatus("revoked");
                onOpenChange(false);
              }}
            >
              Disconnect
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
