"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/ui/card";
import {
  CheckCircleIcon,
  ExternalLinkIcon,
  LinkIcon,
  QrCodeIcon,
  SearchIcon,
  SparklesIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import { useAiPanel } from "@/components/shell/ai-panel-context";
import type {
  SmartScanActionItem,
  SmartScanResolutionResponse,
} from "@/lib/capture/resolve-scan-service";
import { useCompanyHref } from "@/lib/company-urls";

export interface SmartScanCardProps {
  open: boolean;
  loading: boolean;
  rawValue: string;
  repeatCount: number;
  resolution: SmartScanResolutionResponse | null;
  error: string | null;
  onClose: () => void;
  onRetry: () => void;
  onLinkedSuccess: () => void;
}

interface SearchStockItemOption {
  id: string;
  name: string;
  hsnSac: string | null;
  gstRate: string | null;
  baseUnit: string | null;
}

export function SmartScanActionCard({
  open,
  loading,
  rawValue,
  repeatCount,
  resolution,
  error,
  onClose,
  onRetry,
  onLinkedSuccess,
}: SmartScanCardProps) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const { ask } = useAiPanel();

  const [linkModeOpen, setLinkModeOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [searching, setSearching] = React.useState(false);
  const [searchResults, setSearchResults] = React.useState<
    SearchStockItemOption[]
  >([]);
  const [linkingItemId, setLinkingItemId] = React.useState<string | null>(null);
  const [actionBusy, setActionBusy] = React.useState<string | null>(null);
  const [localError, setLocalError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setLinkModeOpen(false);
    setSearchQuery("");
    setSearchResults([]);
    setLocalError(null);
  }, [rawValue, open]);

  React.useEffect(() => {
    if (!linkModeOpen) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearching(true);
      void fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
        cache: "no-store",
      })
        .then(async (res) => {
          if (!res.ok) return { items: [] };
          return (await res.json()) as { items?: SearchStockItemOption[] };
        })
        .then((data) => {
          if (!cancelled) {
            setSearchResults(data.items ?? []);
          }
        })
        .catch(() => {
          if (!cancelled) setSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [linkModeOpen, searchQuery]);

  if (!open) return null;

  async function handleActionClick(action: SmartScanActionItem) {
    setLocalError(null);
    if (action.intent === "navigate" && action.href) {
      onClose();
      router.push(hrefFor(action.href));
      return;
    }

    if (action.intent === "link_existing_item") {
      setLinkModeOpen((prev) => !prev);
      return;
    }

    if (action.intent === "copy") {
      try {
        await navigator.clipboard.writeText(rawValue);
        toastManager.add({
          title: "Copied to clipboard",
          type: "info",
        });
      } catch {
        setLocalError("Clipboard access was blocked by the browser.");
      }
      return;
    }

    if (action.intent === "decode_einvoice") {
      setActionBusy(action.id);
      try {
        const res = await fetch("/api/capture/documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rawQrText: rawValue,
            sourceChannel: "scanner_qr",
          }),
        });
        const json = (await res.json()) as { id?: string; error?: string };
        if (!res.ok || !json.id) {
          setLocalError(json.error ?? "Failed to create draft bill from QR.");
          return;
        }
        onClose();
        router.push(hrefFor(`/capture/inbox/${json.id}`));
      } catch {
        setLocalError("Network error while decoding e-Invoice QR.");
      } finally {
        setActionBusy(null);
      }
      return;
    }

    if (action.intent === "ask_ai") {
      const hintParts = [
        `I just scanned ${resolution?.formatLabel ?? "code"}: ${rawValue}.`,
        resolution?.suggestion?.suggestedCategory
          ? `Detected category hint: ${resolution.suggestion.suggestedCategory}.`
          : null,
        resolution?.suggestion?.suggestedHsn
          ? `Suggested HSN: ${resolution.suggestion.suggestedHsn} (${resolution.suggestion.suggestedGstRate ?? "verify"}% GST).`
          : null,
        "Please identify what this product or document likely is and draft a stock item or bill entry for me to review.",
      ]
        .filter(Boolean)
        .join(" ");
      onClose();
      ask(hintParts);
    }
  }

  async function handleLinkItem(item: SearchStockItemOption) {
    setLinkingItemId(item.id);
    setLocalError(null);
    try {
      const res = await fetch("/api/capture/link-barcode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stockItemId: item.id,
          barcode: rawValue,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setLocalError(json.error ?? "Could not link barcode to that item.");
        return;
      }
      toastManager.add({
        title: `Linked barcode to ${item.name}`,
        description: `Code ${rawValue} is now linked for future scans.`,
        type: "success",
      });
      setLinkModeOpen(false);
      onLinkedSuccess();
    } catch {
      setLocalError("Network error while linking barcode.");
    } finally {
      setLinkingItemId(null);
    }
  }

  const formatBadgeVariant = resolution?.matched
    ? "success-light"
    : resolution?.isAiSuggestion
      ? "ai-light"
      : "info-light";

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-50 w-full max-w-md px-4 sm:px-0"
      data-testid="smart-scan-action-card"
    >
      <Card className="pointer-events-auto border-border/80 bg-card shadow-popover transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none">
        <CardHeader className="gap-1.5 pb-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <QrCodeIcon
                aria-hidden="true"
                className="size-4 shrink-0 text-primary"
              />
              <Badge size="xs" variant={formatBadgeVariant}>
                {resolution?.formatLabel ?? "Scanned Code"}
              </Badge>
              {repeatCount > 1 ? (
                <Badge size="xs" variant="neutral">
                  ×{repeatCount}
                </Badge>
              ) : null}
              {resolution?.isAiSuggestion ? (
                <Badge
                  size="xs"
                  variant="ai-light"
                  className="border border-ai-field-border"
                >
                  <SparklesIcon aria-hidden="true" className="size-3 text-ai" />
                  <span>Smart match</span>
                </Badge>
              ) : null}
            </div>
            <Button
              aria-label="Close scan actions"
              onClick={onClose}
              size="sm"
              type="button"
              variant="tertiary"
            >
              <XIcon aria-hidden="true" className="size-3.5" />
            </Button>
          </div>

          <div className="flex flex-col gap-0.5 pt-0.5">
            <CardTitle className="truncate text-sm font-semibold">
              {loading
                ? "Analyzing scan…"
                : (resolution?.title ?? "Ready to act on scan")}
            </CardTitle>
            <CardDescription className="flex flex-col gap-0.5 text-xs">
              <span className="truncate tabular-nums text-foreground/80">
                {rawValue.length > 56 ? `${rawValue.slice(0, 56)}…` : rawValue}
              </span>
              {resolution?.subtitle ? (
                <span className="text-muted-foreground">
                  {resolution.subtitle}
                </span>
              ) : null}
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-2.5 pt-0">
          {loading ? (
            <div
              className="flex items-center gap-2 py-2 text-xs text-muted-foreground"
              role="status"
            >
              <Spinner className="size-3.5" />
              <span>Checking stock items, GSTINs, e-Invoice & HSN rules…</span>
            </div>
          ) : null}

          {error ? (
            <Alert variant="error">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {localError ? (
            <Alert variant="error">
              <AlertDescription>{localError}</AlertDescription>
            </Alert>
          ) : null}

          {resolution?.matched && resolution.matchedItems?.[0] ? (
            <div className="flex items-center justify-between gap-2 rounded-control border border-border bg-muted/30 px-2.5 py-2 text-xs">
              <div className="flex min-w-0 items-center gap-1.5">
                <CheckCircleIcon
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-primary"
                />
                <span className="truncate font-medium text-foreground">
                  {resolution.matchedItems[0].name}
                </span>
              </div>
              {resolution.matchedItems[0].standardSellingPrice ? (
                <span className="shrink-0 font-medium tabular-nums text-foreground">
                  ₹{resolution.matchedItems[0].standardSellingPrice}
                </span>
              ) : null}
            </div>
          ) : null}

          {resolution?.isAiSuggestion && resolution.aiNote ? (
            <div className="flex items-start gap-2 rounded-control border border-ai/30 bg-ai-surface/50 px-2.5 py-2 text-xs">
              <SparklesIcon
                aria-hidden="true"
                className="mt-0.5 size-3.5 shrink-0 text-ai"
              />
              <div className="flex flex-col gap-0.5">
                <span className="font-medium text-foreground">
                  Suggested classification
                </span>
                <span className="text-muted-foreground">
                  {resolution.aiNote}
                </span>
              </div>
            </div>
          ) : null}

          {!loading && resolution?.actions && resolution.actions.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              {resolution.actions.map((action) => {
                const isPrimary = action.variant === "primary";
                const isAi = action.variant === "ai";
                return (
                  <Button
                    key={action.id}
                    className={
                      isAi
                        ? "justify-start whitespace-nowrap border-ai/40 bg-ai/8 text-ai hover:bg-ai/15"
                        : "justify-between whitespace-nowrap"
                    }
                    disabled={actionBusy !== null}
                    onClick={() => void handleActionClick(action)}
                    size="sm"
                    type="button"
                    variant={isPrimary ? "primary" : "secondary"}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      {isAi ? (
                        <SparklesIcon
                          aria-hidden="true"
                          className="size-3.5 shrink-0 text-ai"
                        />
                      ) : action.intent === "link_existing_item" ? (
                        <LinkIcon
                          aria-hidden="true"
                          className="size-3.5 shrink-0"
                        />
                      ) : null}
                      <span className="truncate">{action.label}</span>
                    </span>
                    {actionBusy === action.id ? (
                      <Spinner className="size-3.5" />
                    ) : action.intent === "navigate" ? (
                      <ExternalLinkIcon
                        aria-hidden="true"
                        className="size-3.5 shrink-0 opacity-70"
                      />
                    ) : null}
                  </Button>
                );
              })}
            </div>
          ) : null}

          {linkModeOpen ? (
            <div className="flex flex-col gap-2 rounded-control border border-border bg-muted/20 p-2.5">
              <Label
                htmlFor="smart-scan-link-search"
                className="text-xs font-medium"
              >
                Search stock item to link barcode
              </Label>
              <div className="relative flex items-center">
                <SearchIcon
                  aria-hidden="true"
                  className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
                />
                <Input
                  id="smart-scan-link-search"
                  autoFocus
                  className="pl-8"
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Type item name or HSN (min 2 chars)…"
                  size="sm"
                  value={searchQuery}
                />
              </div>

              {searching ? (
                <div
                  className="flex items-center gap-2 py-1 text-xs text-muted-foreground"
                  role="status"
                >
                  <Spinner className="size-3" />
                  <span>Searching catalog…</span>
                </div>
              ) : null}

              {!searching &&
              searchQuery.trim().length >= 2 &&
              searchResults.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No matching stock items found. Use Create New Stock Item above
                  instead.
                </p>
              ) : null}

              {searchResults.length > 0 ? (
                <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto">
                  {searchResults.map((item) => (
                    <li key={item.id}>
                      <Button
                        className="w-full justify-between whitespace-nowrap"
                        disabled={linkingItemId !== null}
                        onClick={() => void handleLinkItem(item)}
                        size="sm"
                        type="button"
                        variant="tertiary"
                      >
                        <span className="truncate text-left font-medium">
                          {item.name}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
                          {item.hsnSac
                            ? `HSN ${item.hsnSac}`
                            : (item.baseUnit ?? "Link")}
                          {linkingItemId === item.id ? (
                            <Spinner className="size-3" />
                          ) : null}
                        </span>
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </CardContent>

        {error ? (
          <CardFooter className="justify-end pt-0">
            <Button
              onClick={onRetry}
              size="sm"
              type="button"
              variant="secondary"
            >
              Retry
            </Button>
          </CardFooter>
        ) : null}
      </Card>
    </div>
  );
}
