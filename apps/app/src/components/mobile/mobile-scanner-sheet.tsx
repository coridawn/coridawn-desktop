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
import { cn } from "@coridawn/ui/lib/utils";
import { useCompanyHref } from "@/lib/company-urls";
import {
  DEFAULT_ERP_ADAPTIVE_ACTIONS,
  rankAdaptiveActions,
  resolveBarcodeOrQr,
  type CaptureResolutionResult,
  type ErpPersonaRole,
} from "@/features/capture";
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
  hrefForCode: (code: string) => string;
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
  const streamRef = React.useRef<MediaStream | null>(null);

  const [cameraState, setCameraState] = React.useState<
    "idle" | "active" | "unavailable"
  >("idle");
  const [torchSupported, setTorchSupported] = React.useState(false);
  const [torchOn, setTorchOn] = React.useState(false);
  const [zoom, setZoom] = React.useState<(typeof ZOOM_LEVELS)[number]>(1);
  const [focusPoint, setFocusPoint] = React.useState<{
    x: number;
    y: number;
  } | null>(null);
  const [manualCode, setManualCode] = React.useState("");
  const [scannedCode, setScannedCode] = React.useState<string | null>(null);
  const [queuedFeedback, setQueuedFeedback] = React.useState<string | null>(
    null,
  );

  const stopCamera = React.useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
    setCameraState("idle");
  }, []);

  React.useEffect(() => {
    if (!open) {
      stopCamera();
      setScannedCode(null);
      setQueuedFeedback(null);
      setFocusPoint(null);
      return;
    }

    let cancelled = false;
    async function startCamera() {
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
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === "function") {
          const caps =
            track.getCapabilities() as MediaTrackCapabilitiesWithExtras;
          setTorchSupported(Boolean(caps.torch));
        }
        setCameraState("active");
      } catch {
        if (!cancelled) setCameraState("unavailable");
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, stopCamera]);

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
      x: Math.max(12, Math.min(88, ((event.clientX - rect.left) / rect.width) * 100)),
      y: Math.max(12, Math.min(88, ((event.clientY - rect.top) / rect.height) * 100)),
    });
  };

  const handleManualSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    setScannedCode(cleaned);
    setQueuedFeedback(null);
  };

  const resolvedCapture: CaptureResolutionResult | null = React.useMemo(
    () => (scannedCode ? resolveBarcodeOrQr(scannedCode) : null),
    [scannedCode],
  );

  const postScanActions: ReadonlyArray<PostScanActionDef> = React.useMemo(() => {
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
        description: "Draft item master with suggested HSN & GST rate",
        hrefForCode: (code) => `/items/new?barcode=${encodeURIComponent(code)}`,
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
  }, [workspaceMode, resolvedCapture]);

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
    router.push(hrefFor(action.hrefForCode(scannedCode)));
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
              Tap viewfinder to focus, toggle torch, or enter code manually.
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

        {/* Full-bleed camera viewfinder */}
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
          className="relative flex aspect-square w-full cursor-crosshair items-center justify-center overflow-hidden bg-surface-tertiary"
        >
          {cameraState === "active" ? (
            <video
              ref={videoRef}
              playsInline
              muted
              className={cn(
                "size-full object-cover transition-transform duration-200 motion-reduce:transition-none",
                zoom === 1.5 && "scale-125",
                zoom === 2 && "scale-150",
              )}
            />
          ) : (
            <div className="flex flex-col items-center gap-2 px-6 text-center text-muted-foreground">
              <QrCodeIcon className="size-10" aria-hidden="true" />
              <p className="text-sm font-medium text-foreground">
                {cameraState === "unavailable"
                  ? "Camera unavailable on this device"
                  : "Starting camera…"}
              </p>
              <p className="text-xs">
                Use a USB barcode gun or type/paste a barcode, SKU, or QR value
                below.
              </p>
            </div>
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

          {/* Viewfinder controls: torch + zoom */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-3 bottom-3 left-3 flex items-center justify-between gap-2"
          >
            <Button
              type="button"
              size="sm"
              variant={torchOn ? "primary" : "secondary"}
              disabled={!torchSupported}
              aria-pressed={torchOn}
              aria-label="Toggle torch"
              onClick={() => {
                void handleToggleTorch();
              }}
              className="gap-1"
            >
              <LightbulbIcon className="size-3.5" aria-hidden="true" />
              <span>{torchOn ? "Torch On" : "Torch"}</span>
            </Button>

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
          </div>
        </div>

        {/* Manual / HID barcode input fallback */}
        <div className="flex flex-col gap-3 p-4">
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

          <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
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

          {/* Instant post-scan action sheet */}
          {scannedCode && (
            <div
              data-slot="post-scan-action-sheet"
              className="flex flex-col gap-2 border-t border-border pt-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-foreground">
                  {resolvedCapture?.kind === "gst_qr" && resolvedCapture.gstQr
                    ? `GST e-Invoice QR: ${resolvedCapture.gstQr.docNo ?? resolvedCapture.gstQr.sellerGstin ?? scannedCode}`
                    : resolvedCapture?.kind === "upi_qr" && resolvedCapture.upiQr
                      ? `UPI QR: ${resolvedCapture.upiQr.payeeName ?? resolvedCapture.upiQr.payeeVpa}`
                      : `Scanned: ${scannedCode}`}
                </span>
                <Badge variant="success-light">
                  {resolvedCapture?.kind === "gst_qr"
                    ? "GST QR · ₹0"
                    : resolvedCapture?.kind === "upi_qr"
                      ? "UPI QR · ₹0"
                      : resolvedCapture?.kind === "barcode"
                        ? "Barcode · ₹0"
                        : resolvedCapture?.kind === "sku"
                          ? "SKU · ₹0"
                          : "Ready"}
                </Badge>
              </div>

              {resolvedCapture?.kind === "gst_qr" && resolvedCapture.gstQr && (
                <p className="text-xs text-muted-foreground">
                  {resolvedCapture.gstQr.sellerGstin
                    ? `Seller ${resolvedCapture.gstQr.sellerGstin}`
                    : "GST QR decoded"}
                  {resolvedCapture.gstQr.totalInvoiceValue
                    ? ` · ₹${resolvedCapture.gstQr.totalInvoiceValue}`
                    : ""}
                  {resolvedCapture.gstQr.sourceFormat === "jwt_unverified"
                    ? " · signature not verified"
                    : ""}
                </p>
              )}

              {resolvedCapture?.kind === "upi_qr" && resolvedCapture.upiQr && (
                <p className="text-xs text-muted-foreground">
                  {resolvedCapture.upiQr.payeeVpa}
                  {resolvedCapture.upiQr.amount
                    ? ` · ₹${resolvedCapture.upiQr.amount}`
                    : ""}
                </p>
              )}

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
