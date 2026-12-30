"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  ImageAdd02Icon,
  LightbulbIcon,
  PackageIcon,
  PlusIcon,
  QrCodeIcon,
  ReceiptIcon,
  SearchIcon,
  TruckIcon,
  UsersIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { Spinner } from "@coridawn/ui/components/ui/spinner";
import { cn } from "@coridawn/ui/lib/utils";
import { useCompanyHref } from "@/lib/company-urls";
import {
  DEFAULT_ERP_ADAPTIVE_ACTIONS,
  rankAdaptiveActions,
  resolveBarcodeOrQr,
  type CaptureResolutionResult,
  type ErpPersonaRole,
} from "@/features/capture";
import type { BarcodeLookupResult } from "@/features/capture/barcode-lookup";
import {
  createLiveScannerDecoder,
  decodeImageFile,
  playScanLockFeedback,
} from "@/features/capture/scanner-decoder";
import { useShell } from "../shell/shell-context";
import { formatAccountingTerm } from "../shell/workspace-mode";

const ZOOM_LEVELS = [1, 1.5, 2] as const;

export type PostScanActionKey =
  | "add_to_bill"
  | "receive_grn"
  | "adjust_stock"
  | "create_item_ai"
  | "lookup_party";

export interface PostScanActionDef {
  key: PostScanActionKey;
  label: string;
  description: string;
  hrefForCode: (code: string, lookup: BarcodeLookupResult | null) => string;
}

export interface MobileScannerSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyHandle?: string | null;
  isOnline: boolean;
  onEnqueueOfflineScan?: (payload: {
    code: string;
    action: PostScanActionKey;
    scannedAt: string;
  }) => void;
}

interface MediaTrackCapabilitiesWithExtras extends MediaTrackCapabilities {
  torch?: boolean;
  zoom?: { min: number; max: number; step: number };
}

type CameraState = "idle" | "requesting" | "active" | "denied" | "unavailable";

function buildCreateItemHref(
  code: string,
  lookup: BarcodeLookupResult | null,
): string {
  const sp = new URLSearchParams();
  sp.set("barcode", lookup?.barcode ?? code);
  if (lookup?.title) sp.set("name", lookup.title);
  if (lookup?.suggestedHsn) sp.set("suggestedHsn", lookup.suggestedHsn);
  if (lookup?.suggestedGstRate) sp.set("suggestedGst", lookup.suggestedGstRate);
  if (lookup?.suggestedUom) sp.set("suggestedUnit", lookup.suggestedUom);
  if (lookup?.suggestedCategory) {
    sp.set("suggestedCategory", lookup.suggestedCategory);
  }
  return `/items/new?${sp.toString()}`;
}

export function MobileScannerSheet({
  open,
  onOpenChange,
  companyHandle,
  isOnline,
  onEnqueueOfflineScan,
}: MobileScannerSheetProps) {
  const router = useRouter();
  const hrefFor = useCompanyHref(companyHandle);
  const { workspaceMode } = useShell();

  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const scannedCodeRef = React.useRef<string | null>(null);

  const [cameraState, setCameraState] = React.useState<CameraState>("idle");
  const [torchSupported, setTorchSupported] = React.useState(false);
  const [torchOn, setTorchOn] = React.useState(false);
  const [zoom, setZoom] = React.useState<(typeof ZOOM_LEVELS)[number]>(1);
  const [focusPoint, setFocusPoint] = React.useState<{
    x: number;
    y: number;
  } | null>(null);
  const [manualCode, setManualCode] = React.useState("");
  const [scannedCode, setScannedCode] = React.useState<string | null>(null);
  const [lookupResult, setLookupResult] =
    React.useState<BarcodeLookupResult | null>(null);
  const [lookupLoading, setLookupLoading] = React.useState(false);
  const [photoError, setPhotoError] = React.useState<string | null>(null);
  const [queuedFeedback, setQueuedFeedback] = React.useState<string | null>(
    null,
  );
  const [streamReadyCount, setStreamReadyCount] = React.useState(0);

  React.useEffect(() => {
    scannedCodeRef.current = scannedCode;
  }, [scannedCode]);

  const stopCamera = React.useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
    setCameraState("idle");
  }, []);

  React.useEffect(() => {
    if (!open) {
      stopCamera();
      setScannedCode(null);
      setLookupResult(null);
      setLookupLoading(false);
      setPhotoError(null);
      setQueuedFeedback(null);
      setFocusPoint(null);
      return;
    }

    let cancelled = false;
    async function startCamera() {
      setCameraState("requesting");
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        if (!cancelled) setCameraState("unavailable");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === "function") {
          const caps =
            track.getCapabilities() as MediaTrackCapabilitiesWithExtras;
          setTorchSupported(Boolean(caps.torch));
        }
        setCameraState("active");
        setStreamReadyCount((c) => c + 1);
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof Error ? err.name : "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          setCameraState("denied");
        } else {
          setCameraState("unavailable");
        }
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, stopCamera]);

  // Attach MediaStream to the always-mounted <video> element once both exist
  React.useEffect(() => {
    if (!open || cameraState !== "active") return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;
    if (video.srcObject !== stream) {
      video.srcObject = stream;
    }
    void video.play().catch(() => {});
  }, [open, cameraState, streamReadyCount]);

  // Continuous cross-browser barcode/QR decoding loop
  React.useEffect(() => {
    if (!open || cameraState !== "active" || scannedCode) return;

    let cancelled = false;
    let timerId: number | null = null;
    let decoding = false;

    async function runLoop() {
      const decoder = await createLiveScannerDecoder();
      if (cancelled) return;

      const tick = async () => {
        if (cancelled || scannedCodeRef.current) return;
        const video = videoRef.current;
        if (video && !decoding && video.readyState >= 2) {
          decoding = true;
          try {
            const value = await decoder.decodeVideoFrame(video);
            if (value && !cancelled && !scannedCodeRef.current) {
              playScanLockFeedback();
              setScannedCode(value);
              setPhotoError(null);
              setQueuedFeedback(null);
              return;
            }
          } finally {
            decoding = false;
          }
        }
        if (!cancelled) {
          timerId = window.setTimeout(() => {
            void tick();
          }, 250);
        }
      };

      void tick();
    }

    void runLoop();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [open, cameraState, scannedCode]);

  // Automatic server-side barcode/QR product enrichment waterfall
  React.useEffect(() => {
    if (!open || !scannedCode) {
      setLookupResult(null);
      setLookupLoading(false);
      return;
    }
    if (!isOnline) {
      setLookupResult(null);
      setLookupLoading(false);
      return;
    }

    const controller = new AbortController();
    setLookupLoading(true);
    setLookupResult(null);

    fetch("/api/capture/barcode-lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: scannedCode }),
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { ok?: boolean; data?: BarcodeLookupResult } | null) => {
        if (json?.ok && json.data) {
          setLookupResult(json.data);
        }
      })
      .catch(() => {
        // Silent fallback to local GS1 parser
      })
      .finally(() => {
        if (!controller.signal.aborted) setLookupLoading(false);
      });

    return () => controller.abort();
  }, [open, scannedCode, isOnline]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // Device rejected torch constraint
    }
  };

  const handleSelectZoom = async (level: (typeof ZOOM_LEVELS)[number]) => {
    setZoom(level);
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ zoom: level } as MediaTrackConstraintSet],
      });
    } catch {
      // Fallback relies on visual CSS zoom transform below
    }
  };

  const handleTapToFocus = (event: React.MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    setFocusPoint({
      x: Math.max(
        12,
        Math.min(88, ((event.clientX - rect.left) / rect.width) * 100),
      ),
      y: Math.max(
        12,
        Math.min(88, ((event.clientY - rect.top) / rect.height) * 100),
      ),
    });
  };

  const handleManualSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    setScannedCode(cleaned);
    setPhotoError(null);
    setQueuedFeedback(null);
  };

  const handlePhotoUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPhotoError(null);
    const decoded = await decodeImageFile(file);
    if (!decoded) {
      setPhotoError(
        "No barcode or QR code detected in that photo. Try a sharper, closer shot or enter the code manually.",
      );
      return;
    }
    playScanLockFeedback();
    setScannedCode(decoded);
    setQueuedFeedback(null);
  };

  const resolvedCapture: CaptureResolutionResult | null = React.useMemo(
    () => (scannedCode ? resolveBarcodeOrQr(scannedCode) : null),
    [scannedCode],
  );

  const postScanActions: ReadonlyArray<PostScanActionDef> =
    React.useMemo(() => {
      const baseActions: PostScanActionDef[] = [
        {
          key: "add_to_bill",
          label: "Add to Active Bill",
          description: "Append SKU or HSN directly to a sales draft",
          hrefForCode: (code) =>
            `/vouchers/new?type=sales&scan=${encodeURIComponent(code)}`,
        },
        {
          key: "receive_grn",
          label: "Receive GRN",
          description: "Match incoming stock against a Purchase Order",
          hrefForCode: (code) =>
            `/vouchers/new?type=purchase&scan=${encodeURIComponent(code)}`,
        },
        {
          key: "adjust_stock",
          label: "Adjust Stock",
          description: "Record physical count or shrinkage variance",
          hrefForCode: (code) => `/items?search=${encodeURIComponent(code)}`,
        },
        {
          key: "create_item_ai",
          label: "Create New Item (AI Autofill)",
          description: lookupResult?.title
            ? `Prefill "${lookupResult.title}" with HSN & unit`
            : "Draft item master with suggested HSN & GST rate",
          hrefForCode: buildCreateItemHref,
        },
        {
          key: "lookup_party",
          label: `Lookup ${formatAccountingTerm("ledger_account", workspaceMode)} / Party`,
          description: "Inspect balance, GSTIN, or recent vouchers",
          hrefForCode: (code) => `/parties?search=${encodeURIComponent(code)}`,
        },
      ];

      if (!resolvedCapture) return baseActions;

      const role: ErpPersonaRole =
        workspaceMode === "ca_pro" ? "accountant" : "founder";
      const ranked = rankAdaptiveActions({
        role,
        contextRoute: "/capture",
        actions: DEFAULT_ERP_ADAPTIVE_ACTIONS,
        usageStats: [],
      });

      const rankOrder = new Map<string, number>();
      for (const [idx, item] of ranked.entries()) {
        rankOrder.set(item.actionId, idx);
      }

      return [...baseActions].sort((a, b) => {
        const aRank = rankOrder.get(a.key) ?? baseActions.length;
        const bRank = rankOrder.get(b.key) ?? baseActions.length;
        return aRank - bRank;
      });
    }, [workspaceMode, resolvedCapture, lookupResult]);

  const handleActionSelect = (action: PostScanActionDef) => {
    if (!scannedCode) return;
    if (!isOnline && onEnqueueOfflineScan) {
      onEnqueueOfflineScan({
        code: scannedCode,
        action: action.key,
        scannedAt: new Date().toISOString(),
      });
      setQueuedFeedback(
        `Saved "${scannedCode}" offline for ${action.label}. It will sync when back online.`,
      );
      return;
    }
    onOpenChange(false);
    router.push(hrefFor(action.hrefForCode(scannedCode, lookupResult)));
  };

  const renderActionIcon = (key: PostScanActionKey) => {
    switch (key) {
      case "add_to_bill":
        return <ReceiptIcon className="size-4 shrink-0" aria-hidden="true" />;
      case "receive_grn":
        return <TruckIcon className="size-4 shrink-0" aria-hidden="true" />;
      case "adjust_stock":
        return <PackageIcon className="size-4 shrink-0" aria-hidden="true" />;
      case "create_item_ai":
        return <PlusIcon className="size-4 shrink-0" aria-hidden="true" />;
      case "lookup_party":
        return <UsersIcon className="size-4 shrink-0" aria-hidden="true" />;
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md overflow-hidden p-0">
        <DialogHeader className="flex flex-row items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <DialogTitle className="flex items-center gap-1.5 text-sm font-semibold">
              <QrCodeIcon className="size-4 shrink-0" aria-hidden="true" />
              <span>Quick Scan</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Point at any barcode or QR, upload a photo, or enter manually.
            </DialogDescription>
          </div>
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="Close scanner"
            onClick={() => onOpenChange(false)}
          >
            <XIcon className="size-4" aria-hidden="true" />
          </Button>
        </DialogHeader>

        <Input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          aria-label="Scan barcode from photo"
          onChange={(e) => {
            void handlePhotoUpload(e);
          }}
        />

        {/* Full-bleed camera viewfinder — <video> stays mounted so srcObject always binds */}
        <div
          role="button"
          tabIndex={0}
          aria-label="Camera viewfinder. Tap to focus."
          onClick={handleTapToFocus}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              setFocusPoint({ x: 50, y: 50 });
            }
          }}
          className="relative flex min-h-72 aspect-square w-full cursor-crosshair items-center justify-center overflow-hidden bg-surface-tertiary"
        >
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            data-slot="scanner-video"
            className={cn(
              "size-full object-cover transition-transform duration-200 motion-reduce:transition-none",
              cameraState === "active" ? "opacity-100" : "opacity-0",
              zoom === 1.5 && "scale-125",
              zoom === 2 && "scale-150",
            )}
          />

          {cameraState !== "active" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-muted-foreground">
              <QrCodeIcon className="size-10" aria-hidden="true" />
              <p className="text-sm font-medium text-foreground">
                {cameraState === "denied"
                  ? "Camera permission denied"
                  : cameraState === "unavailable"
                    ? "No live camera detected"
                    : "Requesting camera permission…"}
              </p>
              <p className="text-xs">
                {cameraState === "denied"
                  ? "Allow camera access in your browser site settings, or scan from a photo / enter the code below."
                  : cameraState === "unavailable"
                    ? "Snap or upload a barcode photo, use a USB barcode gun, or enter the code below."
                    : "Hold a barcode or QR steady once the live preview starts."}
              </p>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="mt-1 gap-1.5"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
              >
                <ImageAdd02Icon className="size-3.5" aria-hidden="true" />
                <span>Scan from photo</span>
              </Button>
            </div>
          )}

          {/* Subtle scan target frame when camera is active */}
          {cameraState === "active" && !scannedCode && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute h-36 w-56 rounded-lg border-2 border-primary/80"
            />
          )}

          {/* Tap-to-focus reticle */}
          {focusPoint && (
            <span
              aria-hidden="true"
              style={{
                left: `${focusPoint.x}%`,
                top: `${focusPoint.y}%`,
              }}
              className="pointer-events-none absolute size-12 -translate-x-1/2 -translate-y-1/2 rounded-lg border-2 border-primary transition-opacity duration-200 motion-reduce:transition-none"
            />
          )}

          {/* Viewfinder controls: torch + photo fallback + zoom */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-3 bottom-3 left-3 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-1.5">
              {torchSupported ? (
                <Button
                  type="button"
                  size="sm"
                  variant={torchOn ? "primary" : "secondary"}
                  aria-pressed={torchOn}
                  aria-label="Toggle torch"
                  onClick={() => {
                    void handleToggleTorch();
                  }}
                  className="gap-1"
                >
                  <LightbulbIcon className="size-3.5" aria-hidden="true" />
                  <span>{torchOn ? "On" : "Torch"}</span>
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="secondary"
                aria-label="Choose photo to scan"
                onClick={() => fileInputRef.current?.click()}
                className="gap-1"
              >
                <ImageAdd02Icon className="size-3.5" aria-hidden="true" />
                <span>Photo</span>
              </Button>
            </div>

            {cameraState === "active" ? (
              <div
                role="group"
                aria-label="Camera zoom"
                className="flex items-center gap-1 rounded-full bg-page-bg p-0.5"
              >
                {ZOOM_LEVELS.map((level) => (
                  <Button
                    key={level}
                    type="button"
                    size="sm"
                    variant={zoom === level ? "primary" : "tertiary"}
                    aria-pressed={zoom === level}
                    onClick={() => {
                      void handleSelectZoom(level);
                    }}
                    className="rounded-full tabular-nums"
                  >
                    {level}x
                  </Button>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        {/* Manual / HID barcode input fallback */}
        <div className="flex max-h-96 flex-col gap-3 overflow-y-auto p-4">
          {!isOnline && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg bg-warning/10 px-3 py-2 text-xs text-foreground"
            >
              <AlertTriangleIcon
                className="size-3.5 shrink-0 text-warning-foreground"
                aria-hidden="true"
              />
              <span>
                Offline mode — scans will be queued locally with an idempotency
                key.
              </span>
            </div>
          )}

          {photoError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-foreground"
            >
              <AlertTriangleIcon
                className="size-3.5 shrink-0 text-destructive"
                aria-hidden="true"
              />
              <span>{photoError}</span>
            </div>
          )}

          <form
            onSubmit={handleManualSubmit}
            className="flex items-center gap-2"
          >
            <Input
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Scan or enter barcode / SKU / GST QR"
              aria-label="Barcode or SKU"
              className="min-w-0 flex-1"
            />
            <Button type="submit" size="sm" variant="secondary">
              <SearchIcon className="size-3.5" aria-hidden="true" />
              <span>Resolve</span>
            </Button>
          </form>

          {/* Instant post-scan enrichment card + action sheet */}
          {scannedCode && (
            <div
              data-slot="post-scan-action-sheet"
              className="flex flex-col gap-2 border-t border-border pt-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-foreground">
                  {lookupResult?.title
                    ? lookupResult.title
                    : resolvedCapture?.kind === "gst_qr" &&
                        resolvedCapture.gstQr
                      ? `GST e-Invoice QR: ${resolvedCapture.gstQr.docNo ?? resolvedCapture.gstQr.sellerGstin ?? scannedCode}`
                      : resolvedCapture?.kind === "upi_qr" &&
                          resolvedCapture.upiQr
                        ? `UPI QR: ${resolvedCapture.upiQr.payeeName ?? resolvedCapture.upiQr.payeeVpa}`
                        : `Scanned: ${scannedCode}`}
                </span>
                <Badge variant="success-light">
                  {lookupLoading
                    ? "Looking up…"
                    : lookupResult?.matchedInCompany
                      ? "In stock"
                      : lookupResult?.source &&
                          lookupResult.source !== "unmatched"
                        ? lookupResult.source
                        : (lookupResult?.format ?? "Ready")}
                </Badge>
              </div>

              {lookupLoading ? (
                <div className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                  <Spinner className="size-3.5" />
                  <span>Checking company catalog &amp; product registry…</span>
                </div>
              ) : lookupResult ? (
                <div className="flex items-start gap-2.5 rounded-lg bg-muted/60 p-2.5 text-xs">
                  {lookupResult.imageUrl ? (
                    <img
                      src={lookupResult.imageUrl}
                      alt={lookupResult.title ?? scannedCode}
                      className="size-12 shrink-0 rounded-md bg-card object-contain"
                    />
                  ) : null}
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    {lookupResult.title ? (
                      <>
                        <span className="truncate font-semibold text-foreground">
                          {lookupResult.title}
                        </span>
                        <span className="text-muted-foreground">
                          {[
                            lookupResult.brand,
                            lookupResult.suggestedUom
                              ? `Unit: ${lookupResult.suggestedUom}`
                              : null,
                            lookupResult.suggestedHsn
                              ? `HSN ${lookupResult.suggestedHsn}`
                              : null,
                            lookupResult.suggestedGstRate
                              ? `${lookupResult.suggestedGstRate}% GST`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || lookupResult.barcode}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">
                        {[lookupResult.gs1Country, lookupResult.format]
                          .filter(Boolean)
                          .join(" ") || "Code"}{" "}
                        · Not in public catalog — create item
                      </span>
                    )}
                    {lookupResult.existingItem?.sellingPrice ? (
                      <span className="font-medium text-foreground tabular-nums">
                        Selling price: ₹{lookupResult.existingItem.sellingPrice}
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {queuedFeedback && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-xs text-foreground"
                >
                  <CheckCircle2Icon
                    className="size-3.5 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span>{queuedFeedback}</span>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                {postScanActions.map((action) => (
                  <Button
                    key={action.key}
                    type="button"
                    variant="secondary"
                    onClick={() => handleActionSelect(action)}
                    className="h-auto w-full justify-start gap-2.5 py-2 text-left"
                  >
                    <span className="text-muted-foreground">
                      {renderActionIcon(action.key)}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium text-foreground">
                        {action.label}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {action.description}
                      </span>
                    </span>
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>
      </DialogPopup>
    </Dialog>
  );
}
