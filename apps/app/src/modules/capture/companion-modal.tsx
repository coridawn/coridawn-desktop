"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  ActivityIcon,
  CheckCircleIcon,
  ExternalLinkIcon,
  PhoneIcon,
  QrCodeIcon,
  RefreshCwIcon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import {
  useCaptureContext,
  type CompanionReceivedItem,
  type CompanionTargetContext,
} from "./capture-provider";
import { useCompanyHref } from "@/lib/company-urls";

interface CompanionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetContext?: CompanionTargetContext;
}

export function CompanionModal({
  open,
  onOpenChange,
  targetContext,
}: CompanionModalProps) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const capture = useCaptureContext();
  const {
    companionSession,
    companionQrDataUrl,
    companionStatus,
    companionDeviceLabel,
    companionTransportMode,
    companionError,
    companionReceived,
    startCompanionSession,
    disconnectCompanionSession,
    openSmartScanCard,
  } = capture;

  React.useEffect(() => {
    if (!open) return;
    if (
      !companionSession ||
      companionStatus === "disconnected" ||
      companionStatus === "expired"
    ) {
      void startCompanionSession({ targetContext });
    }
  }, [
    open,
    companionSession,
    companionStatus,
    startCompanionSession,
    targetContext,
  ]);

  const statusBadge =
    companionStatus === "claimed"
      ? {
          variant: "success-light" as const,
          label: `Live · ${companionDeviceLabel || "Phone paired"}`,
        }
      : companionStatus === "waiting"
        ? { variant: "info-light" as const, label: "Waiting for phone" }
        : companionStatus === "connecting"
          ? { variant: "neutral" as const, label: "Connecting…" }
          : companionStatus === "expired" || companionStatus === "disconnected"
            ? { variant: "warning-light" as const, label: companionStatus }
            : { variant: "neutral" as const, label: "Idle" };

  function handleInspectItem(item: CompanionReceivedItem) {
    if (!item.payloadText) {
      onOpenChange(false);
      router.push(hrefFor("/capture/inbox"));
      return;
    }
    const kind = item.type === "tax_qr" ? "qr" : "barcode";
    onOpenChange(false);
    openSmartScanCard(item.payloadText, kind, item.count, item.resolution);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <DialogTitle className="flex items-center gap-2">
              <PhoneIcon aria-hidden="true" className="size-4 text-primary" />
              <span>Pair phone companion</span>
            </DialogTitle>
            <Badge size="sm" variant={statusBadge.variant}>
              {statusBadge.label}
            </Badge>
          </div>
          <DialogDescription>
            Scan the QR with your phone camera to send barcodes, GST e-Invoice
            QRs, UPI QRs, or bill photos directly into Coridawn.
          </DialogDescription>
        </DialogHeader>

        <DialogPanel className="flex flex-col gap-4">
          {companionError ? (
            <Alert variant="error">
              <AlertDescription>{companionError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid grid-cols-1 gap-4 rounded-control border border-border bg-muted/25 p-4 sm:grid-cols-[auto_1fr]">
            <div className="flex flex-col items-center justify-center rounded-control border border-border bg-card p-2">
              {companionQrDataUrl ? (
                <img
                  alt="Phone companion pairing QR code"
                  className="size-40 object-contain"
                  src={companionQrDataUrl}
                />
              ) : (
                <div className="flex size-40 flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Spinner className="size-5" />
                  <span>Generating QR…</span>
                </div>
              )}
            </div>

            <div className="flex flex-col justify-between gap-3">
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted-foreground">
                  6-digit PIN fallback
                </span>
                <div
                  className="font-mono text-2xl font-semibold tracking-widest text-foreground tabular-nums"
                  data-testid="companion-pin-display"
                >
                  {companionSession?.pin ?? "------"}
                </div>
                <p className="text-xs text-muted-foreground">
                  Connection stays active in the top bar when you close this
                  dialog.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge size="xs" variant="outline">
                  <ActivityIcon aria-hidden="true" className="size-3" />
                  <span>
                    {companionTransportMode === "sse"
                      ? "Live stream"
                      : "Polling"}
                  </span>
                </Badge>
                {companionSession?.maskedCompanyLabel ? (
                  <span className="truncate">
                    {companionSession.maskedCompanyLabel}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                Received items ({companionReceived.length})
              </span>
              <span className="text-xs text-muted-foreground">
                Duplicate scans group automatically
              </span>
            </div>

            {companionReceived.length === 0 ? (
              <div className="flex items-center gap-2 rounded-control border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">
                <QrCodeIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 opacity-60"
                />
                <span>
                  Point your phone at any barcode, e-Invoice QR, UPI QR, or bill
                  photo.
                </span>
              </div>
            ) : (
              <ul className="flex max-h-60 flex-col gap-2 overflow-y-auto pr-0.5">
                {companionReceived.map((item) => {
                  const primaryAction = item.resolution?.actions?.[0] ?? null;
                  return (
                    <li
                      key={`${item.id}:${item.seq}`}
                      className="flex flex-col gap-2 rounded-control border border-border bg-card p-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge
                              size="xs"
                              variant={
                                item.resolution?.matched
                                  ? "success-light"
                                  : item.resolution?.isAiSuggestion
                                    ? "ai-light"
                                    : "info-light"
                              }
                            >
                              {item.resolution?.formatLabel ??
                                (item.type === "tax_qr" ? "QR" : item.type)}
                            </Badge>
                            {item.count > 1 ? (
                              <Badge size="xs" variant="neutral">
                                ×{item.count}
                              </Badge>
                            ) : null}
                            {item.resolution?.isAiSuggestion ? (
                              <SparklesIcon
                                aria-hidden="true"
                                className="size-3 text-ai"
                              />
                            ) : item.resolution?.matched ? (
                              <CheckCircleIcon
                                aria-hidden="true"
                                className="size-3 text-primary"
                              />
                            ) : null}
                            <span className="truncate text-xs font-medium text-foreground">
                              {item.resolution?.title ??
                                item.payloadText ??
                                "Uploaded bill photo"}
                            </span>
                          </div>
                          {item.payloadText ? (
                            <span className="truncate font-mono text-xs text-muted-foreground">
                              {item.payloadText}
                            </span>
                          ) : null}
                        </div>

                        {item.resolving ? (
                          <Spinner className="size-3.5 shrink-0 text-muted-foreground" />
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {primaryAction?.href ? (
                          <Button
                            className="whitespace-nowrap"
                            onClick={() => {
                              onOpenChange(false);
                              router.push(hrefFor(primaryAction.href!));
                            }}
                            size="sm"
                            type="button"
                            variant="primary"
                          >
                            <span>{primaryAction.label}</span>
                            <ExternalLinkIcon
                              aria-hidden="true"
                              className="size-3"
                            />
                          </Button>
                        ) : null}
                        <Button
                          className="whitespace-nowrap"
                          onClick={() => handleInspectItem(item)}
                          size="sm"
                          type="button"
                          variant="secondary"
                        >
                          All actions
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </DialogPanel>

        <DialogFooter className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {companionSession ? (
              <Button
                className="whitespace-nowrap"
                onClick={() => void disconnectCompanionSession()}
                size="sm"
                type="button"
                variant="secondary"
              >
                Disconnect phone
              </Button>
            ) : null}
            <Button
              className="whitespace-nowrap"
              onClick={() =>
                void startCompanionSession({ forceNew: true, targetContext })
              }
              size="sm"
              type="button"
              variant="tertiary"
            >
              <RefreshCwIcon aria-hidden="true" className="size-3.5" />
              <span>New code</span>
            </Button>
          </div>
          <Button
            className="whitespace-nowrap"
            onClick={() => onOpenChange(false)}
            size="sm"
            type="button"
            variant="primary"
          >
            {companionStatus === "claimed" || companionStatus === "waiting"
              ? "Keep connected & close"
              : "Done"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
