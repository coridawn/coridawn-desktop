"use client";

import * as React from "react";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/ui/card";
import {
  ActivityIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  EyeIcon,
  ImageAdd02Icon,
  PhoneIcon,
  PlusIcon,
  QrCodeIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
  UploadIcon,
  ZapIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import {
  decodeFrameWithZxingFallback,
  hasNativeFullBarcodeDetector,
  initZxingFallback,
} from "./barcode-fallback";
import {
  enqueueOfflineItem,
  listOfflineItems,
  removeOfflineItem,
  type QueuedCaptureItem,
} from "./offline-queue";
import {
  evaluateScanAttempt,
  type LastAcceptedScanState,
} from "@/lib/capture/companion-scan-guard";
import { classifyScanPayload } from "@/lib/capture/scan-classifier";

interface ClaimedSession {
  bearerToken: string;
  sessionId: string;
  maskedCompanyLabel: string;
  expiresAt: string;
  targetContext: "inbox" | "voucher" | "item" | "stock_count";
}

interface ExtendedTrackCapabilities {
  torch?: boolean;
  zoom?: { min: number; max: number; step?: number };
  focusMode?: string[];
}

interface RecentSendItem {
  idempotencyKey: string;
  payloadLabel: string;
  formatLabel: string;
  kind: "json" | "file";
  type: "barcode" | "tax_qr" | "document" | "label_image";
  source: "companion_scan" | "companion_photo" | "gst_qr";
  status: "sending" | "delivered" | "queued" | "failed";
  errorMessage?: string | null;
  repeatCount: number;
  previewUrl?: string | null;
  fileBlob?: Blob;
  fileName?: string;
}

const TOKEN_STORAGE_KEY = "coridawn.companion.session.v1";

function newIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `scan-${Math.round(performance.timeOrigin + performance.now())}`;
}

export function CompanionClient({ initialToken }: { initialToken?: string }) {
  const [pinInput, setPinInput] = React.useState("");
  const [claiming, setClaiming] = React.useState(false);
  const [claimError, setClaimError] = React.useState<string | null>(null);
  const [session, setSession] = React.useState<ClaimedSession | null>(null);

  const [manualText, setManualText] = React.useState("");
  const [manualExpanded, setManualExpanded] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [queueCount, setQueueCount] = React.useState(0);
  const [isOnline, setIsOnline] = React.useState(true);

  const [cameraState, setCameraState] = React.useState<
    "starting" | "active" | "denied" | "unsupported"
  >("starting");
  const [fullscreenCamera, setFullscreenCamera] = React.useState(false);
  const [facingMode, setFacingMode] = React.useState<"environment" | "user">(
    "environment",
  );
  const [hasMultipleCameras, setHasMultipleCameras] = React.useState(false);

  const [torchSupported, setTorchSupported] = React.useState(false);
  const [torchOn, setTorchOn] = React.useState(false);
  const [zoomRange, setZoomRange] = React.useState<{
    min: number;
    max: number;
    step: number;
  } | null>(null);
  const [zoomLevel, setZoomLevel] = React.useState(1);

  const [tapFocusPoint, setTapFocusPoint] = React.useState<{
    x: number;
    y: number;
  } | null>(null);
  const [reticleFlash, setReticleFlash] = React.useState(false);
  const [ignoredQrHint, setIgnoredQrHint] = React.useState<string | null>(null);
  const [cooldownCandidate, setCooldownCandidate] = React.useState<{
    value: string;
    formatLabel: string;
  } | null>(null);

  const [recentSends, setRecentSends] = React.useState<RecentSendItem[]>([]);
  const [photoUploading, setPhotoUploading] = React.useState(false);
  const [lastPhotoPreview, setLastPhotoPreview] = React.useState<string | null>(
    null,
  );

  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const videoTrackRef = React.useRef<MediaStreamTrack | null>(null);
  const lastAcceptedScanRef = React.useRef<LastAcceptedScanState | null>(null);
  const cameraFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const galleryFileInputRef = React.useRef<HTMLInputElement | null>(null);

  const refreshQueueCount = React.useCallback(async () => {
    const items = await listOfflineItems();
    setQueueCount(items.length);
  }, []);

  const claimSession = React.useCallback(
    async (payload: { pin?: string; token?: string }) => {
      setClaiming(true);
      setClaimError(null);
      try {
        const res = await fetch("/api/capture/pair", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            deviceLabel:
              typeof navigator !== "undefined" &&
              /Android/i.test(navigator.userAgent)
                ? "Android Phone"
                : typeof navigator !== "undefined" &&
                    /iPhone|iPad/i.test(navigator.userAgent)
                  ? "iPhone / iPad"
                  : "Phone Browser",
          }),
        });
        const data = (await res.json()) as Partial<ClaimedSession> & {
          error?: string;
        };
        if (!res.ok || !data.bearerToken) {
          setClaimError(
            data.error ?? "Pairing code invalid, expired, or already used.",
          );
          return;
        }
        const claimed: ClaimedSession = {
          bearerToken: data.bearerToken,
          sessionId: data.sessionId ?? "",
          maskedCompanyLabel: data.maskedCompanyLabel ?? "Workspace",
          expiresAt: data.expiresAt ?? "",
          targetContext: data.targetContext ?? "inbox",
        };
        setSession(claimed);
        try {
          window.sessionStorage.setItem(
            TOKEN_STORAGE_KEY,
            JSON.stringify(claimed),
          );
        } catch {
          // Ignore storage quota errors
        }
      } catch {
        setClaimError("Network error while pairing phone.");
      } finally {
        setClaiming(false);
      }
    },
    [],
  );

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(navigator.onLine);
    try {
      const saved = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as ClaimedSession;
        if (parsed.bearerToken) {
          setSession(parsed);
          return;
        }
      }
    } catch {
      // Ignore storage read errors
    }
    if (initialToken) {
      void claimSession({ token: initialToken });
    }
  }, [initialToken, claimSession]);

  const sendQueueItem = React.useCallback(
    async (
      item: QueuedCaptureItem,
      bearerToken: string,
    ): Promise<{ ok: boolean; status: number; error?: string }> => {
      try {
        if (item.kind === "json") {
          const res = await fetch("/api/capture/ingest", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${bearerToken}`,
            },
            body: JSON.stringify({
              idempotencyKey: item.idempotencyKey,
              type: item.type,
              source: item.source,
              payloadText: item.payloadText,
            }),
          });
          if (!res.ok) {
            const errJson = (await res.json().catch(() => ({}))) as {
              error?: string;
            };
            return { ok: false, status: res.status, error: errJson.error };
          }
          return { ok: true, status: res.status };
        }

        const form = new FormData();
        form.append("idempotencyKey", item.idempotencyKey);
        form.append("type", item.type);
        form.append("source", item.source);
        if (item.fileBlob) {
          form.append("file", item.fileBlob, item.fileName ?? "capture.jpg");
        }
        const res = await fetch("/api/capture/ingest", {
          method: "POST",
          headers: { Authorization: `Bearer ${bearerToken}` },
          body: form,
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          return { ok: false, status: res.status, error: errJson.error };
        }
        return { ok: true, status: res.status };
      } catch {
        return { ok: false, status: 0, error: "Network unreachable" };
      }
    },
    [],
  );

  const flushQueue = React.useCallback(async () => {
    if (!session || typeof navigator === "undefined" || !navigator.onLine) {
      return;
    }
    const items = await listOfflineItems();
    for (const item of items) {
      const result = await sendQueueItem(item, session.bearerToken);
      if (result.ok) {
        await removeOfflineItem(item.idempotencyKey);
        setRecentSends((prev) =>
          prev.map((row) =>
            row.idempotencyKey === item.idempotencyKey
              ? { ...row, status: "delivered", errorMessage: null }
              : row,
          ),
        );
      } else if (result.status === 401) {
        setSession(null);
        setClaimError(
          "Desktop closed this capture session. Scan QR to pair again.",
        );
        break;
      } else {
        break;
      }
    }
    await refreshQueueCount();
  }, [session, sendQueueItem, refreshQueueCount]);

  React.useEffect(() => {
    void refreshQueueCount();
    const onOnline = () => {
      setIsOnline(true);
      void flushQueue();
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [flushQueue, refreshQueueCount]);

  const upsertRecentSend = React.useCallback((entry: RecentSendItem) => {
    setRecentSends((prev) => {
      const idx = prev.findIndex(
        (r) => r.idempotencyKey === entry.idempotencyKey,
      );
      if (idx >= 0) {
        return prev.map((r, i) => (i === idx ? entry : r));
      }
      return [entry, ...prev].slice(0, 12);
    });
  }, []);

  const transmitQueuedItem = React.useCallback(
    async (
      item: QueuedCaptureItem,
      meta: {
        payloadLabel: string;
        formatLabel: string;
        repeatCount: number;
        previewUrl?: string | null;
      },
    ) => {
      if (!session) return;
      upsertRecentSend({
        idempotencyKey: item.idempotencyKey,
        payloadLabel: meta.payloadLabel,
        formatLabel: meta.formatLabel,
        kind: item.kind,
        type: item.type,
        source: item.source,
        status: "sending",
        repeatCount: meta.repeatCount,
        previewUrl: meta.previewUrl ?? null,
        fileBlob: item.fileBlob,
        fileName: item.fileName,
      });

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await enqueueOfflineItem(item);
        await refreshQueueCount();
        setStatusMessage("Queued offline — will deliver when back online");
        upsertRecentSend({
          idempotencyKey: item.idempotencyKey,
          payloadLabel: meta.payloadLabel,
          formatLabel: meta.formatLabel,
          kind: item.kind,
          type: item.type,
          source: item.source,
          status: "queued",
          repeatCount: meta.repeatCount,
          previewUrl: meta.previewUrl ?? null,
          fileBlob: item.fileBlob,
          fileName: item.fileName,
        });
        return;
      }

      const res = await sendQueueItem(item, session.bearerToken);
      if (res.ok) {
        setStatusMessage(`Delivered ${meta.formatLabel} to desktop`);
        upsertRecentSend({
          idempotencyKey: item.idempotencyKey,
          payloadLabel: meta.payloadLabel,
          formatLabel: meta.formatLabel,
          kind: item.kind,
          type: item.type,
          source: item.source,
          status: "delivered",
          repeatCount: meta.repeatCount,
          previewUrl: meta.previewUrl ?? null,
        });
      } else if (res.status === 401) {
        setSession(null);
        setClaimError("Capture session ended by desktop.");
      } else if (res.status === 0) {
        await enqueueOfflineItem(item);
        await refreshQueueCount();
        setStatusMessage("Queued offline — will sync automatically");
        upsertRecentSend({
          idempotencyKey: item.idempotencyKey,
          payloadLabel: meta.payloadLabel,
          formatLabel: meta.formatLabel,
          kind: item.kind,
          type: item.type,
          source: item.source,
          status: "queued",
          repeatCount: meta.repeatCount,
          previewUrl: meta.previewUrl ?? null,
          fileBlob: item.fileBlob,
          fileName: item.fileName,
        });
      } else {
        setStatusMessage(res.error ?? "Delivery failed");
        upsertRecentSend({
          idempotencyKey: item.idempotencyKey,
          payloadLabel: meta.payloadLabel,
          formatLabel: meta.formatLabel,
          kind: item.kind,
          type: item.type,
          source: item.source,
          status: "failed",
          errorMessage: res.error ?? "Delivery rejected by desktop.",
          repeatCount: meta.repeatCount,
          previewUrl: meta.previewUrl ?? null,
          fileBlob: item.fileBlob,
          fileName: item.fileName,
        });
      }
    },
    [refreshQueueCount, sendQueueItem, session, upsertRecentSend],
  );

  const dispatchScanText = React.useCallback(
    async (raw: string, forceRepeat = false) => {
      if (!session) return;
      const nowMs = performance.now();
      const decision = evaluateScanAttempt({
        rawValue: raw,
        nowMs,
        lastAccepted: lastAcceptedScanRef.current,
        forceRepeat,
      });

      if (!decision.allow) {
        if (decision.reason === "pairing_qr") {
          setIgnoredQrHint(
            "Coridawn pairing QR ignored — point at a product, GSTIN, or invoice QR.",
          );
          window.setTimeout(() => setIgnoredQrHint(null), 2600);
        } else if (decision.reason === "cooldown") {
          setCooldownCandidate({
            value: decision.normalizedValue,
            formatLabel: decision.formatLabel,
          });
        }
        return;
      }

      lastAcceptedScanRef.current = decision.nextState;
      setCooldownCandidate(null);
      setIgnoredQrHint(null);

      // Visual green reticle flash + haptic pulse
      setReticleFlash(true);
      window.setTimeout(() => setReticleFlash(false), 320);
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.vibrate === "function"
      ) {
        try {
          navigator.vibrate(40);
        } catch {
          // Ignore vibrate restrictions
        }
      }

      const classified = classifyScanPayload(decision.normalizedValue);
      const isQr =
        classified.scanClass === "einvoice_qr" ||
        classified.scanClass === "upi_qr" ||
        classified.scanClass === "url" ||
        decision.normalizedValue.length > 64;

      const item: QueuedCaptureItem = {
        idempotencyKey: newIdempotencyKey(),
        kind: "json",
        type: isQr ? "tax_qr" : "barcode",
        source:
          classified.scanClass === "einvoice_qr" ? "gst_qr" : "companion_scan",
        payloadText: decision.normalizedValue,
        attempts: 0,
        createdAt: Math.round(performance.timeOrigin + performance.now()),
      };

      await transmitQueuedItem(item, {
        payloadLabel: decision.normalizedValue,
        formatLabel: decision.formatLabel,
        repeatCount: decision.nextState.repeatCount,
      });
    },
    [session, transmitQueuedItem],
  );

  const retryRecentSend = React.useCallback(
    async (row: RecentSendItem) => {
      if (!session) return;
      const item: QueuedCaptureItem = {
        idempotencyKey: row.idempotencyKey,
        kind: row.kind,
        type: row.type,
        source: row.source,
        payloadText: row.kind === "json" ? row.payloadLabel : undefined,
        fileBlob: row.fileBlob,
        fileName: row.fileName,
        attempts: 1,
        createdAt: Math.round(performance.timeOrigin + performance.now()),
      };
      await transmitQueuedItem(item, {
        payloadLabel: row.payloadLabel,
        formatLabel: row.formatLabel,
        repeatCount: row.repeatCount,
        previewUrl: row.previewUrl,
      });
    },
    [session, transmitQueuedItem],
  );

  // Camera lifecycle + capabilities detection
  React.useEffect(() => {
    if (!session) return;
    let active = true;
    let rafId = 0;

    async function startCamera() {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        setCameraState("unsupported");
        return;
      }

      if (navigator.mediaDevices.enumerateDevices) {
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const videoInputs = devices.filter((d) => d.kind === "videoinput");
          if (active) setHasMultipleCameras(videoInputs.length > 1);
        } catch {
          // Ignore enumeration failure
        }
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0] ?? null;
        videoTrackRef.current = track;

        if (track && typeof track.getCapabilities === "function") {
          const caps =
            track.getCapabilities() as unknown as ExtendedTrackCapabilities;
          setTorchSupported(Boolean(caps.torch));
          if (
            caps.zoom &&
            typeof caps.zoom.max === "number" &&
            caps.zoom.max > caps.zoom.min
          ) {
            setZoomRange({
              min: caps.zoom.min,
              max: caps.zoom.max,
              step: caps.zoom.step ?? 0.5,
            });
            setZoomLevel(Math.max(caps.zoom.min, 1));
          } else {
            setZoomRange(null);
          }
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraState("active");
        setTorchOn(false);

        const hasNative = await hasNativeFullBarcodeDetector();
        let detector: {
          detect: (
            src: CanvasImageSource,
          ) => Promise<Array<{ rawValue?: string }>>;
        } | null = null;
        if (hasNative) {
          const Ctor = (
            window as unknown as {
              BarcodeDetector: new (opts: {
                formats: string[];
              }) => typeof detector;
            }
          ).BarcodeDetector;
          detector = new Ctor({
            formats: ["ean_13", "ean_8", "upc_a", "code_128", "qr_code"],
          });
        } else {
          await initZxingFallback();
        }

        let lastScanTick = 0;
        const scanLoop = async (ts: number) => {
          if (!active) return;
          if (
            ts - lastScanTick >= 180 &&
            videoRef.current &&
            videoRef.current.readyState >= 2
          ) {
            lastScanTick = ts;
            try {
              if (detector) {
                const found = await detector.detect(videoRef.current);
                const firstValue = found[0]?.rawValue?.trim();
                if (firstValue) {
                  await dispatchScanText(firstValue);
                }
              } else if (canvasRef.current) {
                const video = videoRef.current;
                const canvas = canvasRef.current;
                const w = video.videoWidth || 640;
                const h = video.videoHeight || 480;
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext("2d", {
                  willReadFrequently: true,
                });
                if (ctx) {
                  ctx.drawImage(video, 0, 0, w, h);
                  const imageData = ctx.getImageData(0, 0, w, h);
                  const decoded = await decodeFrameWithZxingFallback(imageData);
                  if (decoded) {
                    await dispatchScanText(decoded);
                  }
                }
              }
            } catch {
              // Ignore transient frame read error
            }
          }
          rafId = window.requestAnimationFrame((t) => {
            void scanLoop(t);
          });
        };

        rafId = window.requestAnimationFrame((t) => {
          void scanLoop(t);
        });
      } catch {
        if (active) setCameraState("denied");
      }
    }

    void startCamera();

    return () => {
      active = false;
      if (rafId) window.cancelAnimationFrame(rafId);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      videoTrackRef.current = null;
    };
  }, [dispatchScanText, facingMode, session]);

  async function toggleTorch() {
    const track = videoTrackRef.current;
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as unknown as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // Torch constraint rejected on this hardware
    }
  }

  async function applyZoom(nextZoom: number) {
    const track = videoTrackRef.current;
    if (!track || !zoomRange) return;
    const clamped = Math.min(zoomRange.max, Math.max(zoomRange.min, nextZoom));
    try {
      await track.applyConstraints({
        advanced: [{ zoom: clamped } as unknown as MediaTrackConstraintSet],
      });
      setZoomLevel(clamped);
    } catch {
      // Zoom constraint rejected on this hardware
    }
  }

  async function handleTapToFocus(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const xPct = Math.min(
      95,
      Math.max(5, ((e.clientX - rect.left) / rect.width) * 100),
    );
    const yPct = Math.min(
      95,
      Math.max(5, ((e.clientY - rect.top) / rect.height) * 100),
    );
    setTapFocusPoint({ x: xPct, y: yPct });
    window.setTimeout(() => setTapFocusPoint(null), 900);

    const track = videoTrackRef.current;
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [
          {
            focusMode: "single-shot",
            pointsOfInterest: [{ x: xPct / 100, y: yPct / 100 }],
          } as unknown as MediaTrackConstraintSet,
        ],
      });
    } catch {
      // Most desktop/iOS browsers ignore pointsOfInterest; visual ring still reassures user
    }
  }

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    const val = manualText.trim();
    if (!val) return;
    setManualText("");
    await dispatchScanText(val, false);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !session) return;

    setPhotoUploading(true);
    let previewUrl: string | null = null;
    if (file.type.startsWith("image/") && typeof URL !== "undefined") {
      previewUrl = URL.createObjectURL(file);
      setLastPhotoPreview(previewUrl);
    } else {
      setLastPhotoPreview(null);
    }

    const item: QueuedCaptureItem = {
      idempotencyKey: newIdempotencyKey(),
      kind: "file",
      type: "document",
      source: "companion_photo",
      fileBlob: file,
      fileName: file.name,
      attempts: 0,
      createdAt: Math.round(performance.timeOrigin + performance.now()),
    };

    try {
      await transmitQueuedItem(item, {
        payloadLabel: file.name,
        formatLabel:
          file.type === "application/pdf" ? "Invoice PDF" : "Bill Photo",
        repeatCount: 1,
        previewUrl,
      });
    } finally {
      setPhotoUploading(false);
    }
  }

  // Unpaired state: PIN entry
  if (!session) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 py-6">
        <div className="flex items-center gap-2.5">
          <QrCodeIcon aria-hidden="true" className="size-6 text-primary" />
          <div className="flex flex-col gap-0.5">
            <h1 className="text-base font-semibold tracking-tight">
              Coridawn Phone Capture
            </h1>
            <p className="text-xs text-muted-foreground">
              Scan bills, product barcodes, GSTINs, or UPI QRs right to your
              desktop.
            </p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">
              Pair with desktop
            </CardTitle>
            <CardDescription className="text-xs">
              Enter the 6-digit PIN from Coridawn&apos;s Pair Phone Camera
              dialog.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!pinInput.trim()) return;
                void claimSession({ pin: pinInput.trim() });
              }}
            >
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="companion-pin-input">6-digit pairing PIN</Label>
                <Input
                  id="companion-pin-input"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Enter 6-digit PIN"
                  value={pinInput}
                />
              </div>

              {claimError ? (
                <Alert variant="error">
                  <AlertDescription>{claimError}</AlertDescription>
                </Alert>
              ) : null}

              <Button disabled={claiming} type="submit" variant="primary">
                {claiming ? <Spinner className="size-4" /> : null}
                <span>{claiming ? "Connecting…" : "Connect phone"}</span>
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  const showManualInput = manualExpanded || cameraState !== "active";

  return (
    <div
      className={
        fullscreenCamera
          ? "flex min-h-dvh w-full flex-col gap-3"
          : "flex w-full flex-col gap-4"
      }
    >
      {/* Top connection header */}
      {!fullscreenCamera ? (
        <header className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <PhoneIcon
              aria-hidden="true"
              className="size-4 shrink-0 text-primary"
            />
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-semibold">
                {session.maskedCompanyLabel}
              </span>
              <span className="text-xs text-muted-foreground">
                Live companion camera
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <Badge
              size="sm"
              variant={isOnline ? "success-light" : "warning-light"}
            >
              <ActivityIcon aria-hidden="true" className="size-3" />
              <span>{isOnline ? "Live" : "Offline"}</span>
            </Badge>
            {queueCount > 0 ? (
              <Badge size="sm" variant="info-light">
                Queued ({queueCount})
              </Badge>
            ) : null}
          </div>
        </header>
      ) : null}

      {/* Edge-to-edge Viewfinder */}
      <Card className="overflow-hidden border-border bg-foreground/95 p-0 text-background">
        <div
          className={
            fullscreenCamera
              ? "relative h-[88dvh] w-full overflow-hidden"
              : "relative min-h-[56dvh] w-full overflow-hidden"
          }
          onClick={(e) => {
            if (cameraState === "active") {
              void handleTapToFocus(e);
            }
          }}
        >
          <video
            ref={videoRef}
            className="h-full w-full object-cover"
            muted
            playsInline
          />
          <canvas ref={canvasRef} className="hidden" />

          {/* Crisp corner-bracket scanning reticle */}
          {cameraState === "active" ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div
                className={
                  reticleFlash
                    ? "relative h-44 w-64 rounded-control border-2 border-primary bg-primary/10 transition-colors duration-150"
                    : "relative h-44 w-64 transition-colors duration-150"
                }
              >
                <span className="absolute top-0 left-0 size-5 border-t-2 border-l-2 border-background/90" />
                <span className="absolute top-0 right-0 size-5 border-t-2 border-r-2 border-background/90" />
                <span className="absolute bottom-0 left-0 size-5 border-b-2 border-l-2 border-background/90" />
                <span className="absolute right-0 bottom-0 size-5 border-r-2 border-b-2 border-background/90" />
              </div>
            </div>
          ) : null}

          {/* Tap-to-focus ring */}
          {tapFocusPoint ? (
            <div
              className="pointer-events-none absolute size-12 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary/90 bg-primary/10 transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              style={{
                left: `${tapFocusPoint.x}%`,
                top: `${tapFocusPoint.y}%`,
              }}
            />
          ) : null}

          {/* Self-scan / Pairing QR transient hint */}
          {ignoredQrHint ? (
            <div className="pointer-events-none absolute top-14 right-3 left-3 flex justify-center">
              <Badge size="sm" variant="warning-light">
                <TriangleAlertIcon aria-hidden="true" className="size-3.5" />
                <span>{ignoredQrHint}</span>
              </Badge>
            </div>
          ) : null}

          {/* Top overlay controls */}
          <div
            className="absolute top-3 right-3 left-3 flex items-center justify-between gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-1.5">
              {torchSupported ? (
                <Button
                  aria-label={torchOn ? "Turn torch off" : "Turn torch on"}
                  className="bg-background/85 text-foreground backdrop-blur-sm"
                  onClick={() => void toggleTorch()}
                  size="sm"
                  type="button"
                  variant={torchOn ? "primary" : "secondary"}
                >
                  <ZapIcon aria-hidden="true" className="size-3.5" />
                  <span>{torchOn ? "Flash On" : "Flash"}</span>
                </Button>
              ) : null}

              {hasMultipleCameras ? (
                <Button
                  aria-label="Switch camera"
                  className="bg-background/85 text-foreground backdrop-blur-sm"
                  onClick={() =>
                    setFacingMode((prev) =>
                      prev === "environment" ? "user" : "environment",
                    )
                  }
                  size="sm"
                  type="button"
                  variant="secondary"
                >
                  <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                  <span>Flip</span>
                </Button>
              ) : null}
            </div>

            <Button
              aria-label={
                fullscreenCamera
                  ? "Exit fullscreen camera"
                  : "Fullscreen camera"
              }
              className="bg-background/85 text-foreground backdrop-blur-sm"
              onClick={() => setFullscreenCamera((prev) => !prev)}
              size="sm"
              type="button"
              variant="secondary"
            >
              <EyeIcon aria-hidden="true" className="size-3.5" />
              <span>{fullscreenCamera ? "Exit Fullscreen" : "Fullscreen"}</span>
            </Button>
          </div>

          {/* Bottom zoom pills */}
          {cameraState === "active" && zoomRange ? (
            <div
              className="absolute right-3 bottom-3 left-3 flex items-center justify-center gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-1 rounded-full bg-background/85 px-2 py-1 text-foreground backdrop-blur-sm">
                <Button
                  onClick={() => void applyZoom(1)}
                  size="sm"
                  type="button"
                  variant={zoomLevel < 1.5 ? "primary" : "tertiary"}
                >
                  1x
                </Button>
                {zoomRange.max >= 2 ? (
                  <Button
                    onClick={() => void applyZoom(2)}
                    size="sm"
                    type="button"
                    variant={zoomLevel >= 1.5 ? "primary" : "tertiary"}
                  >
                    2x
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Camera unavailable overlay */}
          {cameraState !== "active" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-muted px-6 text-center text-foreground">
              {cameraState === "starting" ? (
                <>
                  <Spinner className="size-6 text-primary" />
                  <p className="text-xs font-medium">
                    Starting camera viewfinder…
                  </p>
                </>
              ) : (
                <>
                  <QrCodeIcon
                    aria-hidden="true"
                    className="size-8 text-muted-foreground"
                  />
                  <p className="text-sm font-medium">
                    {cameraState === "denied"
                      ? "Camera permission blocked"
                      : "Live camera unavailable on this browser"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Use Snap bill / PDF or type the code below to send straight
                    to desktop.
                  </p>
                </>
              )}
            </div>
          ) : null}
        </div>
      </Card>

      {/* Cooldown quick-override chip */}
      {cooldownCandidate ? (
        <div className="flex items-center justify-between gap-2 rounded-control border border-border bg-card px-3 py-2">
          <span className="truncate text-xs text-muted-foreground">
            Same {cooldownCandidate.formatLabel} scanned recently
          </span>
          <Button
            className="whitespace-nowrap"
            onClick={() => void dispatchScanText(cooldownCandidate.value, true)}
            size="sm"
            type="button"
            variant="secondary"
          >
            <PlusIcon aria-hidden="true" className="size-3" />
            <span>Scan same code again (+1)</span>
          </Button>
        </div>
      ) : null}

      {/* Status banner (kept visible with role="status" for live announcements & E2E checks) */}
      {statusMessage || !isOnline || queueCount > 0 ? (
        <Alert variant={isOnline ? "default" : "warning"}>
          <AlertDescription role="status">
            {!isOnline
              ? `Queued offline (${queueCount} pending). Scans auto-deliver when back online.`
              : (statusMessage ?? `${queueCount} queued scan(s) syncing…`)}
          </AlertDescription>
        </Alert>
      ) : null}

      {!fullscreenCamera ? (
        <>
          {/* Bill / Invoice Photo & PDF Capture Card */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">
                Snap bill / invoice photo or PDF
              </CardTitle>
              <CardDescription className="text-xs">
                Captures full-res photos directly into Coridawn&apos;s Capture
                Inbox.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Input
                ref={cameraFileInputRef}
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => void handleFileUpload(e)}
                type="file"
              />
              <Input
                ref={galleryFileInputRef}
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="hidden"
                onChange={(e) => void handleFileUpload(e)}
                type="file"
              />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Button
                  className="whitespace-nowrap"
                  disabled={photoUploading}
                  onClick={() => cameraFileInputRef.current?.click()}
                  size="sm"
                  type="button"
                  variant="primary"
                >
                  {photoUploading ? (
                    <Spinner className="size-4" />
                  ) : (
                    <ImageAdd02Icon aria-hidden="true" className="size-4" />
                  )}
                  <span>Open Camera (Full-Res Photo)</span>
                </Button>

                <Button
                  className="whitespace-nowrap"
                  disabled={photoUploading}
                  onClick={() => galleryFileInputRef.current?.click()}
                  size="sm"
                  type="button"
                  variant="secondary"
                >
                  <UploadIcon aria-hidden="true" className="size-4" />
                  <span>Upload PDF / Gallery</span>
                </Button>
              </div>

              {lastPhotoPreview ? (
                <div className="flex items-center gap-3 rounded-control border border-border bg-muted/30 p-2">
                  <img
                    alt="Last captured bill preview"
                    className="size-12 rounded-control object-cover"
                    src={lastPhotoPreview}
                  />
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-xs font-medium">
                      Latest bill photo
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {photoUploading ? "Uploading…" : "Sent to Capture Inbox"}
                    </span>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Collapsible Manual Code Fallback (auto-open when camera !== active) */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm font-semibold">
                  Type code manually
                </CardTitle>
                {cameraState === "active" ? (
                  <Button
                    aria-expanded={showManualInput}
                    onClick={() => setManualExpanded((prev) => !prev)}
                    size="sm"
                    type="button"
                    variant="tertiary"
                  >
                    {showManualInput ? (
                      <ChevronUpIcon aria-hidden="true" className="size-4" />
                    ) : (
                      <ChevronDownIcon aria-hidden="true" className="size-4" />
                    )}
                    <span>{showManualInput ? "Hide" : "Type"}</span>
                  </Button>
                ) : null}
              </div>
            </CardHeader>

            {showManualInput ? (
              <CardContent>
                <form
                  className="flex items-center gap-2"
                  onSubmit={(e) => void handleManualSubmit(e)}
                >
                  <Label htmlFor="manual-scan-input" className="sr-only">
                    Barcode, GSTIN, or QR payload
                  </Label>
                  <Input
                    id="manual-scan-input"
                    onChange={(e) => setManualText(e.target.value)}
                    placeholder="Barcode, ISBN, GSTIN, or QR…"
                    value={manualText}
                  />
                  <Button size="sm" type="submit" variant="primary">
                    Send
                  </Button>
                </form>
              </CardContent>
            ) : null}
          </Card>

          {/* Recent Sends Delivery Receipt Feed */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm font-semibold">
                  Recent Sends
                </CardTitle>
                <span className="text-xs text-muted-foreground">
                  {recentSends.length} item{recentSends.length === 1 ? "" : "s"}
                </span>
              </div>
            </CardHeader>

            <CardContent>
              {recentSends.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Nothing sent yet. Scan any barcode, QR, or bill photo above.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {recentSends.map((row) => (
                    <li
                      key={row.idempotencyKey}
                      className="flex items-center justify-between gap-2 rounded-control border border-border bg-card p-2.5"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge size="xs" variant="info-light">
                            {row.formatLabel}
                          </Badge>
                          {row.repeatCount > 1 ? (
                            <Badge size="xs" variant="neutral">
                              ×{row.repeatCount}
                            </Badge>
                          ) : null}
                        </div>
                        <span className="truncate text-xs text-foreground tabular-nums">
                          {row.payloadLabel}
                        </span>
                        {row.errorMessage ? (
                          <span className="text-xs text-destructive">
                            {row.errorMessage}
                          </span>
                        ) : null}
                      </div>

                      <div className="shrink-0">
                        {row.status === "sending" ? (
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Spinner className="size-3.5" />
                            <span>Sending…</span>
                          </div>
                        ) : row.status === "delivered" ? (
                          <Badge size="xs" variant="success-light">
                            <CheckCircleIcon
                              aria-hidden="true"
                              className="size-3"
                            />
                            <span>Delivered · Just now</span>
                          </Badge>
                        ) : row.status === "queued" ? (
                          <Badge size="xs" variant="warning-light">
                            <span>Queued offline</span>
                          </Badge>
                        ) : (
                          <Button
                            onClick={() => void retryRecentSend(row)}
                            size="sm"
                            type="button"
                            variant="secondary"
                          >
                            Failed · Tap to retry
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
