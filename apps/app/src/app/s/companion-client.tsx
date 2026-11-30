"use client";

import * as React from "react";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  CheckCircleIcon,
  QrCodeIcon,
  RefreshCwIcon,
  UploadIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  enqueueOfflineItem,
  listOfflineItems,
  nextBackoffMs,
  removeOfflineItem,
  type QueuedCaptureItem,
} from "./offline-queue";

interface CompanionSessionInfo {
  bearerToken: string;
  sessionId: string;
  maskedCompanyLabel: string;
  targetContext: string;
  expiresAt: string;
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `cap-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function downscaleImageForUpload(file: File): Promise<{ blob: Blob; name: string }> {
  if (file.type === "application/pdf") {
    return { blob: file, name: file.name || "bill.pdf" };
  }
  try {
    const bitmap = await createImageBitmap(file);
    const maxEdge = 1600;
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return { blob: file, name: file.name || "capture.jpg" };
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const out = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.86),
    );
    if (out && out.size > 0) {
      return { blob: out, name: file.name.replace(/\.\w+$/, ".jpg") || "capture.jpg" };
    }
  } catch {
    // Fallback to original file if canvas/bitmap unavailable
  }
  return { blob: file, name: file.name || "capture.jpg" };
}

export function CompanionClient({ initialToken }: { initialToken?: string }) {
  const [pinInput, setPinInput] = React.useState("");
  const [pairing, setPairing] = React.useState(Boolean(initialToken));
  const [pairError, setPairError] = React.useState<string | null>(null);
  const [session, setSession] = React.useState<CompanionSessionInfo | null>(null);
  const [sessionExpired, setSessionExpired] = React.useState(false);

  const [activeTab, setActiveTab] = React.useState<"scan" | "snap">("scan");
  const [cameraState, setCameraState] = React.useState<
    "idle" | "active" | "denied" | "unsupported"
  >("idle");
  const [liveScannerNotice, setLiveScannerNotice] = React.useState<string | null>(null);
  const [torchOn, setTorchOn] = React.useState(false);
  const [torchSupported, setTorchSupported] = React.useState(false);
  const [manualValue, setManualValue] = React.useState("");
  const [statusNotice, setStatusNotice] = React.useState<string | null>(null);
  const [queuedCount, setQueuedCount] = React.useState(0);
  const [sentCount, setSentCount] = React.useState(0);

  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const fileFallbackRef = React.useRef<HTMLInputElement | null>(null);
  const snapFileRef = React.useRef<HTMLInputElement | null>(null);
  const lastScanRef = React.useRef<{ value: string; at: number }>({
    value: "",
    at: 0,
  });

  // Strip raw pairing token from URL bar immediately so it never lingers in history/Referer
  React.useEffect(() => {
    if (initialToken && typeof window !== "undefined") {
      window.history.replaceState(null, "", "/s/paired");
    }
  }, [initialToken]);

  const claimSession = React.useCallback(
    async (payload: { token?: string; pin?: string }) => {
      setPairing(true);
      setPairError(null);
      setSessionExpired(false);
      try {
        const res = await fetch("/api/capture/pair", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as CompanionSessionInfo & {
          error?: string;
        };
        if (!res.ok) {
          setPairError(
            data.error ?? "Pairing code is invalid, expired, or already used.",
          );
          return;
        }
        setSession(data);
      } catch {
        setPairError("Network error while pairing. Check connection and retry.");
      } finally {
        setPairing(false);
      }
    },
    [],
  );

  React.useEffect(() => {
    if (initialToken) {
      void claimSession({ token: initialToken });
    }
  }, [claimSession, initialToken]);

  const sendQueueItem = React.useCallback(
    async (
      item: QueuedCaptureItem,
      bearerToken: string,
    ): Promise<"ok" | "expired" | "retry"> => {
      try {
        let res: Response;
        if (item.kind === "file" && item.fileBlob) {
          const fd = new FormData();
          fd.set("idempotencyKey", item.idempotencyKey);
          fd.set("type", item.type);
          fd.set("file", item.fileBlob, item.fileName ?? "capture.jpg");
          res = await fetch("/api/capture/ingest", {
            method: "POST",
            headers: { Authorization: `Bearer ${bearerToken}` },
            body: fd,
          });
        } else {
          res = await fetch("/api/capture/ingest", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${bearerToken}`,
            },
            body: JSON.stringify({
              idempotencyKey: item.idempotencyKey,
              type: item.type === "tax_qr" ? "tax_qr" : "barcode",
              source: item.source === "gst_qr" ? "gst_qr" : "companion_scan",
              payloadText: item.payloadText ?? "",
            }),
          });
        }
        if (res.status === 401) return "expired";
        if (!res.ok) return res.status >= 500 ? "retry" : "ok";
        return "ok";
      } catch {
        return "retry";
      }
    },
    [],
  );

  const flushQueue = React.useCallback(async () => {
    const items = await listOfflineItems();
    setQueuedCount(items.length);
    if (!session || items.length === 0) return;

    for (const item of items) {
      const outcome = await sendQueueItem(item, session.bearerToken);
      if (outcome === "expired") {
        setSessionExpired(true);
        return;
      }
      if (outcome === "ok") {
        await removeOfflineItem(item.idempotencyKey);
        setSentCount((c) => c + 1);
      } else {
        const delay = nextBackoffMs(item.attempts + 1);
        window.setTimeout(() => {
          void flushQueue();
        }, delay);
        break;
      }
    }
    const remaining = await listOfflineItems();
    setQueuedCount(remaining.length);
  }, [sendQueueItem, session]);

  React.useEffect(() => {
    const onOnline = () => void flushQueue();
    window.addEventListener("online", onOnline);
    void flushQueue();
    return () => window.removeEventListener("online", onOnline);
  }, [flushQueue]);

  const dispatchScanText = React.useCallback(
    async (raw: string) => {
      const value = raw.trim();
      if (!value || !session) return;
      const now = Date.now();
      if (
        lastScanRef.current.value === value &&
        now - lastScanRef.current.at < 1500
      ) {
        return;
      }
      lastScanRef.current = { value, at: now };
      if (typeof navigator !== "undefined" && navigator.vibrate) {
        navigator.vibrate(60);
      }

      const isQr = value.startsWith("eyJ") && value.split(".").length === 3;
      const item: QueuedCaptureItem = {
        idempotencyKey: makeUuid(),
        kind: "json",
        type: isQr ? "tax_qr" : "barcode",
        source: isQr ? "gst_qr" : "companion_scan",
        payloadText: value,
        attempts: 0,
        createdAt: now,
      };

      const outcome = navigator.onLine
        ? await sendQueueItem(item, session.bearerToken)
        : "retry";

      if (outcome === "expired") {
        await enqueueOfflineItem(item);
        setQueuedCount((await listOfflineItems()).length);
        setSessionExpired(true);
        return;
      }
      if (outcome === "retry") {
        await enqueueOfflineItem(item);
        const rows = await listOfflineItems();
        setQueuedCount(rows.length);
        setStatusNotice(`Queued offline (${rows.length} waiting to sync)`);
        return;
      }

      setSentCount((c) => c + 1);
      setStatusNotice(`Sent ${isQr ? "GST QR" : "barcode"} to desktop`);
    },
    [sendQueueItem, session],
  );

  const handleFileUpload = React.useCallback(
    async (files: FileList | null, targetType: "document" | "label_image") => {
      if (!files || files.length === 0 || !session) return;
      const list = Array.from(files).slice(0, 12);
      for (const f of list) {
        const prepared = await downscaleImageForUpload(f);
        const item: QueuedCaptureItem = {
          idempotencyKey: makeUuid(),
          kind: "file",
          type: targetType,
          source: "companion_photo",
          fileBlob: prepared.blob,
          fileName: prepared.name,
          attempts: 0,
          createdAt: Date.now(),
        };
        const outcome = navigator.onLine
          ? await sendQueueItem(item, session.bearerToken)
          : "retry";

        if (outcome === "expired") {
          await enqueueOfflineItem(item);
          setQueuedCount((await listOfflineItems()).length);
          setSessionExpired(true);
          return;
        }
        if (outcome === "retry") {
          await enqueueOfflineItem(item);
          const rows = await listOfflineItems();
          setQueuedCount(rows.length);
          setStatusNotice(`Queued offline (${rows.length} waiting to sync)`);
        } else {
          setSentCount((c) => c + 1);
          setStatusNotice(`Uploaded ${prepared.name}`);
        }
      }
    },
    [sendQueueItem, session],
  );

  // Camera live scanner lifecycle
  React.useEffect(() => {
    if (!session || activeTab !== "scan") {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      return;
    }

    let cancelled = false;
    let rafId = 0;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraState("unsupported");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities?.() as { torch?: boolean } | undefined;
        setTorchSupported(Boolean(caps?.torch));
        setCameraState("active");

        const {
          REQUIRED_COMPANION_FORMATS,
          UNSUPPORTED_SCANNER_MESSAGE,
          decodeFrameWithZxingFallback,
          hasNativeFullBarcodeDetector,
          initZxingFallback,
        } = await import("./barcode-fallback");

        const hasFullNative = await hasNativeFullBarcodeDetector();
        const DetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts?: { formats?: string[] }) => {
              detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
            };
          }
        ).BarcodeDetector;

        const detector =
          hasFullNative && DetectorCtor
            ? new DetectorCtor({ formats: [...REQUIRED_COMPANION_FORMATS] })
            : null;

        let useWasmFallback = false;
        let jsQrFn:
          | ((data: Uint8ClampedArray, w: number, h: number) => { data: string } | null)
          | null = null;
        if (!detector) {
          useWasmFallback = await initZxingFallback();
          if (!useWasmFallback) {
            const mod = await import("jsqr").catch(() => null);
            jsQrFn = mod?.default ?? null;
            setLiveScannerNotice(UNSUPPORTED_SCANNER_MESSAGE);
          } else {
            setLiveScannerNotice(null);
          }
        }

        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");

        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          const v = videoRef.current;
          if (v.readyState >= 2) {
            if (detector) {
              const hits = await detector.detect(v).catch(() => []);
              if (hits[0]?.rawValue) {
                void dispatchScanText(hits[0].rawValue);
              }
            } else if (ctx && v.videoWidth > 0) {
              canvas.width = Math.min(640, v.videoWidth);
              canvas.height = Math.round(
                (canvas.width / v.videoWidth) * v.videoHeight,
              );
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              if (useWasmFallback) {
                const decoded = await decodeFrameWithZxingFallback(imgData);
                if (decoded) {
                  void dispatchScanText(decoded);
                }
              } else if (jsQrFn) {
                const hit = jsQrFn(imgData.data, canvas.width, canvas.height);
                if (hit?.data) {
                  void dispatchScanText(hit.data);
                }
              }
            }
          }
          rafId = window.setTimeout(() => void tick(), 250);
        };
        void tick();
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof Error ? err.name : "";
        setCameraState(
          name === "NotAllowedError" || name === "PermissionDeniedError"
            ? "denied"
            : "unsupported",
        );
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      window.clearTimeout(rafId);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [activeTab, dispatchScanText, session]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  if (!session) {
    return (
      <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <QrCodeIcon aria-hidden="true" className="size-5 text-primary" />
          <h1 className="text-base font-semibold">Pair phone companion</h1>
        </div>

        <p className="text-sm text-muted-foreground">
          Enter the 8-digit PIN shown on your desktop screen, or scan the QR
          code on desktop.
        </p>

        {pairError ? (
          <Alert variant="error">
            <AlertDescription>{pairError}</AlertDescription>
          </Alert>
        ) : null}

        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void claimSession({ pin: pinInput });
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="companion-pin-input">8-digit pairing PIN</Label>
            <Input
              id="companion-pin-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="1234 5678"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              className="tabular-nums"
            />
          </div>
          <Button type="submit" disabled={pairing || pinInput.replace(/\s+/g, "").length !== 8}>
            {pairing ? "Pairing…" : "Connect to desktop"}
          </Button>
        </form>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4">
      <header className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2.5">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">Pairing with</span>
          <span className="text-sm font-semibold">{session.maskedCompanyLabel}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {queuedCount > 0 ? (
            <Badge variant="warning-light">{queuedCount} queued — syncing</Badge>
          ) : (
            <Badge variant="success-light">Connected ({sentCount} sent)</Badge>
          )}
          <Button
            size="sm"
            variant="secondary"
            aria-label="Disconnect phone"
            onClick={() => {
              setSession(null);
              setStatusNotice(null);
            }}
          >
            <XIcon aria-hidden="true" className="size-3.5" />
          </Button>
        </div>
      </header>

      {sessionExpired ? (
        <Alert variant="error">
          <AlertDescription>
            This capture session expired or was disconnected on desktop.{" "}
            {queuedCount > 0
              ? `${queuedCount} queued item(s) remain saved locally — pair again to finish syncing.`
              : "Scan the new QR code on desktop to reconnect."}
          </AlertDescription>
        </Alert>
      ) : null}

      {statusNotice ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium"
        >
          <CheckCircleIcon aria-hidden="true" className="size-4 text-primary" />
          <span>{statusNotice}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Capture mode">
        <Button
          role="tab"
          aria-selected={activeTab === "scan"}
          variant={activeTab === "scan" ? "primary" : "secondary"}
          onClick={() => setActiveTab("scan")}
        >
          Scan barcode / QR
        </Button>
        <Button
          role="tab"
          aria-selected={activeTab === "snap"}
          variant={activeTab === "snap" ? "primary" : "secondary"}
          onClick={() => setActiveTab("snap")}
        >
          Snap bill / PDF
        </Button>
      </div>

      {activeTab === "scan" ? (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3">
          {cameraState === "denied" || cameraState === "unsupported" ? (
            <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3 text-sm">
              <p className="font-medium">
                {cameraState === "denied"
                  ? "Camera permission is blocked"
                  : "Live camera scanner unavailable in this browser"}
              </p>
              <ol className="list-decimal pl-5 text-xs text-muted-foreground">
                <li>Tap the lock/camera icon in your browser address bar.</li>
                <li>Allow camera access for this site and reload, or choose a photo below.</li>
              </ol>
              <Input
                ref={fileFallbackRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                aria-label="Choose photo instead"
                onChange={(e) => void handleFileUpload(e.target.files, "label_image")}
              />
              <Button
                variant="secondary"
                onClick={() => fileFallbackRef.current?.click()}
              >
                <UploadIcon aria-hidden="true" className="size-4" />
                <span>Choose photo instead</span>
              </Button>
            </div>
          ) : (
            <div className="relative overflow-hidden rounded-lg border border-border bg-surface">
              <video
                ref={videoRef}
                playsInline
                muted
                className="aspect-video w-full object-cover"
              />
              <div className="flex items-center justify-between gap-2 border-t border-border px-2.5 py-2">
                <span className="text-xs text-muted-foreground">
                  {liveScannerNotice ?? "Point at barcode or GST QR"}
                </span>
                {torchSupported ? (
                  <Button size="sm" variant="secondary" onClick={() => void toggleTorch()}>
                    {torchOn ? "Torch off" : "Torch on"}
                  </Button>
                ) : null}
              </div>
            </div>
          )}

          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void dispatchScanText(manualValue);
              setManualValue("");
            }}
          >
            <div className="flex flex-1 flex-col gap-1">
              <Label htmlFor="manual-scan-input">Manual barcode / QR text</Label>
              <Input
                id="manual-scan-input"
                placeholder="8901058000115"
                value={manualValue}
                onChange={(e) => setManualValue(e.target.value)}
                className="tabular-nums"
              />
            </div>
            <Button type="submit" disabled={!manualValue.trim()}>
              Send
            </Button>
          </form>
        </div>
      ) : (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">
            Snap a bill photo or pick a PDF (max 5 MB, up to 12 pages). Photos
            are resized on your phone before upload.
          </p>
          <Input
            ref={snapFileRef}
            type="file"
            accept="image/*,application/pdf"
            multiple
            capture="environment"
            className="sr-only"
            aria-label="Take photo or pick bill file"
            onChange={(e) => void handleFileUpload(e.target.files, "document")}
          />
          <Button onClick={() => snapFileRef.current?.click()}>
            <UploadIcon aria-hidden="true" className="size-4" />
            <span>Snap bill photo or choose PDF</span>
          </Button>
          {queuedCount > 0 ? (
            <Button variant="secondary" onClick={() => void flushQueue()}>
              <RefreshCwIcon aria-hidden="true" className="size-4" />
              <span>Retry queued uploads ({queuedCount})</span>
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}
