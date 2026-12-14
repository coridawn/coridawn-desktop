"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  AlertTriangleIcon,
  CheckIcon,
  QrCodeIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "@coridawn/ui/components/ui/sheet";
import { useCaptureConsumer } from "./capture-provider";

interface StockCountLineView {
  id: string;
  stockItemId: string;
  itemName: string;
  batchNumber: string | null;
  expectedQty: string;
  countedQty: string;
  unitRate: string;
  varianceQty: string;
  varianceValue: string;
}

interface StockCountSessionView {
  id: string;
  godownId: string | null;
  status: "draft" | "posted" | "discarded";
  postedVoucherId: string | null;
  notes: string | null;
  lines: StockCountLineView[];
  totalVarianceValue: string;
}

interface ScanStockCountSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  godowns: Array<{ id: string; name: string }>;
  items: Array<{ id: string; name: string }>;
}

const INR = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});

export function ScanStockCountSheet({
  open,
  onOpenChange,
  godowns,
  items,
}: ScanStockCountSheetProps) {
  const router = useRouter();
  const [godownId, setGodownId] = React.useState(godowns[0]?.id ?? "");
  const [session, setSession] = React.useState<StockCountSessionView | null>(
    null,
  );
  const [barcodeInput, setBarcodeInput] = React.useState("");
  const [selectedItemId, setSelectedItemId] = React.useState(
    items[0]?.id ?? "",
  );
  const [busy, setBusy] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const ensureSession =
    React.useCallback(async (): Promise<StockCountSessionView | null> => {
      if (session && session.status === "draft") return session;
      const res = await fetch("/api/capture/stock-counts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          godownId: godownId || null,
          notes: "Barcode shelf count",
        }),
      });
      const json = (await res.json()) as StockCountSessionView & {
        error?: string;
      };
      if (!res.ok) {
        setError(json.error ?? "Failed to start stock count session.");
        return null;
      }
      setSession(json);
      return json;
    }, [godownId, session]);

  const recordItemScan = React.useCallback(
    async (
      stockItemId: string,
      opts?: { deltaQty?: string; absoluteCountedQty?: string },
    ) => {
      setBusy(true);
      setError(null);
      try {
        const draft = await ensureSession();
        if (!draft) return;
        const res = await fetch("/api/capture/stock-counts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "scan",
            sessionId: draft.id,
            stockItemId,
            deltaQty: opts?.deltaQty,
            absoluteCountedQty: opts?.absoluteCountedQty,
          }),
        });
        const json = (await res.json()) as StockCountSessionView & {
          error?: string;
        };
        if (!res.ok) {
          setError(json.error ?? "Failed to update stock count line.");
          return;
        }
        setSession(json);
        setStatusMessage(
          "Count draft updated (ledger untouched until confirmation).",
        );
      } finally {
        setBusy(false);
      }
    },
    [ensureSession],
  );

  const handleBarcodeValue = React.useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;
      setBusy(true);
      setError(null);
      try {
        const resolveRes = await fetch("/api/capture/resolve-barcode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ barcode: code }),
        });
        const resolved = (await resolveRes.json()) as {
          matchType: string;
          items: Array<{
            stockItemId: string;
            name: string;
            conversionFactor?: string;
          }>;
          gs1?: { hint?: string };
        };
        if (resolved.matchType === "invalid_check_digit") {
          setError(resolved.gs1?.hint ?? "Invalid barcode check digit.");
          return;
        }
        if (resolved.items.length === 0) {
          setError(`No catalog item matched barcode ${code}.`);
          return;
        }
        const first = resolved.items[0]!;
        const delta =
          first.conversionFactor && Number(first.conversionFactor) > 0
            ? first.conversionFactor
            : "1";
        await recordItemScan(first.stockItemId, { deltaQty: delta });
      } finally {
        setBusy(false);
      }
    },
    [recordItemScan],
  );

  useCaptureConsumer(
    ["barcode"],
    (event) => {
      if (!event.rawValue) return;
      void handleBarcodeValue(event.rawValue);
    },
    { enabled: open, priority: 20 },
  );

  async function handleConfirmCount() {
    if (!session || session.lines.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/capture/stock-counts/${encodeURIComponent(session.id)}/confirm`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      );
      const json = (await res.json()) as {
        session?: StockCountSessionView;
        postedCount?: number;
        error?: string;
      };
      if (!res.ok || !json.session) {
        setError(json.error ?? "Failed to post stock count variance.");
        return;
      }
      setSession(json.session);
      setStatusMessage(
        `Posted ${json.postedCount ?? 0} stock variance adjustment(s) through kernel.`,
      );
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetPopup side="right" className="w-full max-w-xl">
        <SheetHeader>
          <div className="flex items-center gap-2">
            <QrCodeIcon className="size-4 text-primary" aria-hidden="true" />
            <SheetTitle>Scan stock count</SheetTitle>
          </div>
          <SheetDescription>
            Hardware and phone scans accumulate in a draft count sheet. Stock
            ledger moves only after you review variance and confirm.
          </SheetDescription>
        </SheetHeader>

        <SheetPanel className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="scan-count-godown">Godown</Label>
              <Select
                value={godownId || "__all__"}
                disabled={Boolean(session)}
                onValueChange={(v) =>
                  setGodownId(!v || v === "__all__" ? "" : v)
                }
              >
                <SelectTrigger id="scan-count-godown" aria-label="Godown">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">All / Primary stock</SelectItem>
                  {godowns.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="scan-count-barcode">Enter or scan barcode</Label>
              <div className="flex gap-2">
                <Input
                  id="scan-count-barcode"
                  className="tabular-nums"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const v = barcodeInput;
                      setBarcodeInput("");
                      void handleBarcodeValue(v);
                    }
                  }}
                  placeholder="Scan barcode…"
                />
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy || !barcodeInput.trim()}
                  onClick={() => {
                    const v = barcodeInput;
                    setBarcodeInput("");
                    void handleBarcodeValue(v);
                  }}
                >
                  Add
                </Button>
              </div>
            </div>
          </div>

          <div className="flex items-end gap-2">
            <div className="flex flex-1 flex-col gap-1.5">
              <Label htmlFor="scan-count-manual-item">
                Or pick item manually (+1)
              </Label>
              <Select
                value={selectedItemId || undefined}
                onValueChange={(v) => setSelectedItemId(v ?? "")}
              >
                <SelectTrigger
                  id="scan-count-manual-item"
                  aria-label="Manual item"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {items.map((it) => (
                    <SelectItem key={it.id} value={it.id}>
                      {it.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={busy || !selectedItemId || session?.status === "posted"}
              onClick={() =>
                void recordItemScan(selectedItemId, { deltaQty: "1" })
              }
            >
              +1 unit
            </Button>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
            >
              <AlertTriangleIcon
                className="mt-0.5 size-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          {statusMessage && (
            <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 p-2.5 text-xs text-foreground">
              <CheckIcon className="size-3.5 text-primary" aria-hidden="true" />
              <span>{statusMessage}</span>
            </div>
          )}

          <div className="rounded-md border">
            <div className="grid grid-cols-12 border-b bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">
              <span className="col-span-5">Item</span>
              <span className="col-span-2 text-right">Book</span>
              <span className="col-span-2 text-right">Count</span>
              <span className="col-span-3 text-right">Variance</span>
            </div>
            {!session || session.lines.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                Scan a product barcode or tap +1 unit to begin counting.
              </div>
            ) : (
              <div className="divide-y">
                {session.lines.map((line) => (
                  <div
                    key={line.id}
                    className="grid grid-cols-12 items-center gap-2 px-3 py-2 text-xs"
                  >
                    <span className="col-span-5 truncate font-medium">
                      {line.itemName}
                    </span>
                    <span className="col-span-2 text-right tabular-nums text-muted-foreground">
                      {line.expectedQty}
                    </span>
                    <div className="col-span-2 flex justify-end">
                      <Input
                        aria-label={`Counted quantity for ${line.itemName}`}
                        className="h-7 w-16 text-right text-xs tabular-nums"
                        defaultValue={line.countedQty}
                        disabled={session.status === "posted"}
                        onBlur={(e) => {
                          const nextVal = e.target.value.trim();
                          if (
                            nextVal &&
                            nextVal !== line.countedQty &&
                            /^\d+(\.\d{1,4})?$/.test(nextVal)
                          ) {
                            void recordItemScan(line.stockItemId, {
                              absoluteCountedQty: nextVal,
                            });
                          }
                        }}
                      />
                    </div>
                    <div className="col-span-3 flex flex-col items-end tabular-nums">
                      <span>{line.varianceQty}</span>
                      <span className="text-muted-foreground">
                        {INR.format(Number(line.varianceValue))}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {session && (
            <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 text-xs">
              <div className="flex items-center gap-2">
                <span>Session status:</span>
                <Badge
                  variant={
                    session.status === "posted"
                      ? "success-light"
                      : "warning-light"
                  }
                >
                  {session.status}
                </Badge>
              </div>
              <span className="font-medium tabular-nums">
                Total variance: {INR.format(Number(session.totalVarianceValue))}
              </span>
            </div>
          )}
        </SheetPanel>

        <SheetFooter className="border-t p-4">
          <Button
            type="button"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
          <Button
            type="button"
            primaryCta
            disabled={
              busy ||
              !session ||
              session.status !== "draft" ||
              session.lines.length === 0
            }
            onClick={() => void handleConfirmCount()}
          >
            {busy ? "Posting…" : "Confirm & post variance"}
          </Button>
        </SheetFooter>
      </SheetPopup>
    </Sheet>
  );
}
