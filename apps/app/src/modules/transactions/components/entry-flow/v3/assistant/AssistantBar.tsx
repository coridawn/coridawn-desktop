"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  SparklesIcon,
  XIcon,
  CheckIcon,
  ArrowRightIcon,
  LoaderIcon,
  AlertTriangleIcon,
  UsersIcon,
  PlusIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  parseVoucherWithAiAction,
  type ParsedAiVoucherLine,
} from "@/app/(shell)/vouchers/ai-actions";
import { createPartyAction } from "@/app/(shell)/vouchers/flow-actions";
import { quickCreateItemAction } from "@/app/(shell)/vouchers/actions";
import type { ParsedVoucherResult } from "@indisoftpro/ai";
import { formatInr } from "../../indian-states";

export interface ExtendedParsedVoucherResult extends ParsedVoucherResult {
  placeOfSupplyStateCode?: string;
  discountPercent?: string;
  discountAmount?: string;
  creditDays?: number;
}

export interface AssistantBarProps {
  onApplyLines?: (lines: ParsedAiVoucherLine[]) => void;
  onApplyParsedVoucher?: (parsed: ExtendedParsedVoucherResult) => void;
  onPartyCreated?: (party: {
    id: string;
    name: string;
    partyType?: string | null;
  }) => void;
  onItemCreated?: (item: {
    id: string;
    name: string;
    baseUnit: string | null;
    hsnSac: string | null;
  }) => void;
  parties?: Array<{
    id: string;
    name: string;
    gstin?: string | null;
    partyType?: string | null;
  }>;
  stockItems?: Array<{
    id: string;
    name: string;
    baseUnit: string | null;
    hsnSac: string | null;
    standardRate?: string | null;
  }>;
  taxRates?: Array<{
    id: string;
    label: string;
    rate: string;
  }>;
  className?: string;
}

const QUICK_PROMPTS = [
  "Bill Ramesh Traders Mumbai for 5 Dell Monitors at ₹18,500 each + 18% GST, 5% discount, Net 15",
  "Invoice Acme Solutions Bengaluru for 10 hrs UI Design Consultancy @ ₹2,500 + 18% GST, Net 30",
];

const CITY_STATE_MAP: Array<{ pattern: RegExp; stateCode: string }> = [
  {
    pattern: /\b(mumbai|pune|nagpur|thane|nashik|maharashtra)\b/i,
    stateCode: "27",
  },
  { pattern: /\b(delhi|new delhi)\b/i, stateCode: "07" },
  { pattern: /\b(bengaluru|bangalore|mysore|karnataka)\b/i, stateCode: "29" },
  { pattern: /\b(chennai|coimbatore|madurai|tamil nadu)\b/i, stateCode: "33" },
  { pattern: /\b(hyderabad|telangana)\b/i, stateCode: "36" },
  {
    pattern: /\b(ahmedabad|surat|vadodara|rajkot|gujarat)\b/i,
    stateCode: "24",
  },
  { pattern: /\b(kolkata|howrah|west bengal)\b/i, stateCode: "19" },
  { pattern: /\b(jaipur|udaipur|rajasthan)\b/i, stateCode: "08" },
  { pattern: /\b(noida|lucknow|kanpur|uttar pradesh)\b/i, stateCode: "09" },
  { pattern: /\b(gurugram|gurgaon|faridabad|haryana)\b/i, stateCode: "06" },
];

function inferHsnCode(name: string): string {
  const lower = name.toLowerCase();
  if (/pump|motor|submersible|compressor/.test(lower)) return "8413";
  if (/monitor|display|screen/.test(lower)) return "8528";
  if (/laptop|computer|desktop|pc\b|server/.test(lower)) return "8471";
  if (/printer|scanner/.test(lower)) return "8443";
  if (/consult|software|design|develop|service|retainer/.test(lower))
    return "998314";
  if (/freight|shipping|courier/.test(lower)) return "9965";
  if (/chair|desk|table|furniture/.test(lower)) return "9403";
  return "";
}

function extractPromptExtras(rawPrompt: string) {
  let placeOfSupplyStateCode: string | undefined;
  for (const entry of CITY_STATE_MAP) {
    if (entry.pattern.test(rawPrompt)) {
      placeOfSupplyStateCode = entry.stateCode;
      break;
    }
  }

  let discountPercent: string | undefined;
  let discountAmount: string | undefined;
  const pctDiscMatch = rawPrompt.match(
    /(\d+(?:\.\d+)?)\s*%\s*(?:disc|discount)/i,
  );
  if (pctDiscMatch?.[1]) {
    discountPercent = pctDiscMatch[1];
  } else {
    const amtDiscMatch = rawPrompt.match(
      /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)\s*(?:disc|discount)/i,
    );
    if (amtDiscMatch?.[1]) {
      discountAmount = amtDiscMatch[1].replace(/,/g, "");
    }
  }

  let creditDays: number | undefined;
  const netMatch = rawPrompt.match(/\bnet\s*(\d+)\b/i);
  if (netMatch?.[1]) {
    creditDays = Number(netMatch[1]);
  } else if (/\bdue on receipt\b/i.test(rawPrompt)) {
    creditDays = 0;
  }

  return {
    placeOfSupplyStateCode,
    discountPercent,
    discountAmount,
    creditDays,
  };
}

function buildClientFallbackResult(
  rawPrompt: string,
  stockItems: AssistantBarProps["stockItems"] = [],
): ExtendedParsedVoucherResult {
  const extras = extractPromptExtras(rawPrompt);

  // Extract party name between "Bill/Invoice/To" and "for / Mumbai / @ / numbers"
  let partyName: string | null = null;
  const partyMatch = rawPrompt.match(
    /(?:bill|invoice|sell to|create invoice for|for)\s+([A-Z][A-Za-z0-9&.\- ]{2,45}?)(?=\s+(?:for|at|@|\d+|mumbai|delhi|bengaluru|bangalore|chennai|hyderabad|pune|kolkata|ahmedabad|jaipur|noida|gurugram)\b|,|$)/i,
  );
  if (partyMatch?.[1]) {
    partyName = partyMatch[1].trim();
  }

  const gstMatch = rawPrompt.match(/(\d+(?:\.\d+)?)\s*%\s*gst/i);
  const gstPercent = gstMatch?.[1] ? Number(gstMatch[1]) : 18;

  // Match "5 Dell Monitors at ₹18,500" or "10 hrs UI Design Consultancy @ ₹2,500"
  const itemMatch = rawPrompt.match(
    /(\d+(?:\.\d+)?)\s*(?:pcs|nos|units|hrs|hours|kg|boxes)?\s*([A-Za-z][A-Za-z0-9\- ]{2,48}?)\s*(?:each\s*)?(?:at|@)\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)/i,
  );

  const items: ParsedVoucherResult["items"] = [];
  if (itemMatch) {
    const qty = itemMatch[1] || "1";
    const desc = (itemMatch[2] || "Item").replace(/\s+each$/i, "").trim();
    const rate = (itemMatch[3] || "0").replace(/,/g, "");
    const matchedStock = stockItems.find(
      (s) =>
        s.name.toLowerCase().includes(desc.toLowerCase()) ||
        desc.toLowerCase().includes(s.name.toLowerCase()),
    );
    const hsnSac = matchedStock?.hsnSac || inferHsnCode(desc) || null;
    items.push({
      stockItemId: matchedStock?.id ?? null,
      description: matchedStock?.name ?? desc,
      quantity: qty,
      unit:
        matchedStock?.baseUnit ??
        (/hrs|hours|consult/i.test(rawPrompt) ? "Hrs" : "Nos"),
      rate: Number(rate).toFixed(2),
      gstPercent,
      discount: "0",
      hsnSac: hsnSac ?? undefined,
      taxInclusive: false,
    });
  }

  const flowId = /purchase|bought|supplier/i.test(rawPrompt)
    ? "purchase"
    : "sale";

  return {
    flowId,
    flowNoun: flowId === "purchase" ? "Purchase Bill" : "Tax Invoice",
    partyName,
    cashOrBankName: null,
    toBankName: null,
    date: new Date().toISOString().slice(0, 10),
    reference: null,
    items,
    amount: null,
    narration: rawPrompt.trim(),
    confidence: items.length > 0 ? 0.92 : 0.6,
    anomalies: [],
    ...extras,
  };
}

export function AssistantBar({
  onApplyLines,
  onApplyParsedVoucher,
  onPartyCreated,
  onItemCreated,
  parties = [],
  stockItems = [],
  taxRates = [],
  className,
}: AssistantBarProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [prompt, setPrompt] = React.useState("");
  const [isParsing, setIsParsing] = React.useState(false);
  const [parsedResult, setParsedResult] =
    React.useState<ExtendedParsedVoucherResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const [creatingParty, setCreatingParty] = React.useState(false);
  const [creatingItemIdx, setCreatingItemIdx] = React.useState<number | null>(
    null,
  );
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === "Escape" && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  React.useEffect(() => {
    if (isOpen) {
      const id = setTimeout(() => inputRef.current?.focus(), 60);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [isOpen]);

  const handleParse = async (overridePrompt?: string) => {
    const text = (overridePrompt ?? prompt).trim();
    if (!text) return;

    setIsParsing(true);
    setError(null);
    setParsedResult(null);

    const extras = extractPromptExtras(text);

    try {
      const res = await parseVoucherWithAiAction({
        prompt: text,
        parties: parties.slice(0, 60).map((p) => ({
          id: p.id,
          name: p.name,
          gstin: p.gstin ?? null,
          partyType: p.partyType ?? null,
        })),
        stockItems: stockItems.slice(0, 60).map((i) => ({
          id: i.id,
          name: i.name,
          baseUnit: i.baseUnit ?? null,
          hsnSac: i.hsnSac ?? null,
          standardRate: i.standardRate ?? null,
        })),
        taxRates: taxRates.map((t) => ({ id: t.id, rate: t.rate })),
      });

      if (
        res.ok &&
        res.data &&
        (res.data.items.length > 0 || res.data.partyName || res.data.amount)
      ) {
        const enrichedItems = res.data.items.map((itm) => ({
          ...itm,
          hsnSac: itm.hsnSac || inferHsnCode(itm.description) || undefined,
        }));
        setParsedResult({
          ...res.data,
          items: enrichedItems,
          ...extras,
        });
      } else {
        const fallback = buildClientFallbackResult(text, stockItems);
        if (fallback.items.length > 0 || fallback.partyName) {
          setParsedResult(fallback);
        } else {
          setError(
            res.ok
              ? "Try including customer name, quantity, rate, and GST %."
              : res.error,
          );
        }
      }
    } catch {
      const fallback = buildClientFallbackResult(text, stockItems);
      if (fallback.items.length > 0 || fallback.partyName) {
        setParsedResult(fallback);
      } else {
        setError("Could not parse prompt. Try specifying quantity and rate.");
      }
    } finally {
      setIsParsing(false);
    }
  };

  const handleApply = () => {
    if (!parsedResult) return;

    if (onApplyParsedVoucher) {
      onApplyParsedVoucher(parsedResult);
    } else if (onApplyLines && parsedResult.items.length > 0) {
      const converted: ParsedAiVoucherLine[] = parsedResult.items.map((itm) => {
        const matchedStock = stockItems.find(
          (s) =>
            s.id === itm.stockItemId ||
            s.name.toLowerCase() === itm.description.toLowerCase(),
        );
        const matchedTax = taxRates.find(
          (t) => Number(t.rate) === Number(itm.gstPercent),
        );
        return {
          description: matchedStock ? matchedStock.name : itm.description,
          quantity: itm.quantity,
          unit: matchedStock?.baseUnit ?? itm.unit,
          rate: itm.rate,
          discount: itm.discount,
          hsnSac:
            matchedStock?.hsnSac ?? itm.hsnSac ?? inferHsnCode(itm.description),
          stockItemId: matchedStock?.id ?? itm.stockItemId ?? null,
          taxRateId: matchedTax?.id ?? null,
        };
      });
      onApplyLines(converted);
    }

    setIsOpen(false);
    setParsedResult(null);
  };

  // Collapsed State: Polaris Floating Assistant Pill Capsule
  if (!isOpen) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-testid="ai-assistant-trigger"
        onClick={() => setIsOpen(true)}
        className={cn(
          "h-[var(--control-h-lg)] gap-2.5 rounded-full bg-popover/95 px-4 text-body font-medium text-foreground shadow-input-ai backdrop-blur-md transition-[transform,background-color] hover:bg-popover active:scale-[0.985]",
          className,
        )}
      >
        <span className="flex size-6 items-center justify-center rounded-full bg-badge-ai text-badge-ai-foreground">
          <SparklesIcon className="size-3.5" />
        </span>
        <span className="text-body font-medium text-foreground">
          Work with Assistant
        </span>
        <span className="hidden sm:inline text-caption text-muted-foreground">
          Describe an invoice, e.g. &ldquo;5 Dell Monitors at ₹18,500 + 18%
          GST&rdquo;
        </span>
        <kbd className="ml-1 rounded-control border border-border bg-surface-secondary px-1.5 py-0.5 tabular-nums text-caption text-muted-foreground">
          Ctrl K
        </kbd>
      </Button>
    );
  }

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-foreground/10 backdrop-blur-[1px]"
        onClick={() => setIsOpen(false)}
      />

      <div
        data-testid="ai-assistant-panel"
        className={cn(
          "relative z-50 w-full max-w-2xl rounded-card border-0 bg-popover p-4 shadow-input-ai",
          className,
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 pb-2.5">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-full bg-badge-ai text-badge-ai-foreground">
              <SparklesIcon className="size-3.5" />
            </span>
            <span className="text-body font-semibold text-foreground">
              AI Voucher Assistant
            </span>
            <Badge variant="ai-light" className="text-badge">
              Hinglish &amp; GST Ready
            </Badge>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => setIsOpen(false)}
            aria-label="Close Assistant"
            className="text-muted-foreground hover:text-foreground"
          >
            <XIcon className="size-4" />
          </Button>
        </div>

        {/* Quick Example Prompt Chips */}
        {!parsedResult && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((sample) => (
              <Button
                key={sample}
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => {
                  setPrompt(sample);
                  void handleParse(sample);
                }}
                className="h-auto rounded-full border border-border bg-surface-secondary/70 px-2.5 py-1 text-caption text-muted-foreground hover:border-badge-ai-border hover:bg-badge-ai/60 hover:text-badge-ai-foreground text-left"
              >
                <SparklesIcon className="mr-1 size-3 shrink-0" />
                <span className="truncate max-w-md">{sample}</span>
              </Button>
            ))}
          </div>
        )}

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleParse();
          }}
          className="space-y-2.5"
        >
          <div className="relative flex items-center gap-2">
            <Input
              ref={inputRef}
              data-testid="ai-assistant-input"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder='e.g. "Bill Ramesh Traders Mumbai for 5 Dell Monitors at ₹18,500 + 18% GST, 5% discount, Net 15"'
              className="pr-10 text-body"
              disabled={isParsing}
            />
            <Button
              type="submit"
              variant="default"
              size="icon-sm"
              data-testid="ai-assistant-submit"
              disabled={!prompt.trim() || isParsing}
              aria-label="Parse with Assistant"
              className="shrink-0 rounded-control"
            >
              {isParsing ? (
                <LoaderIcon className="size-4 animate-spin" />
              ) : (
                <ArrowRightIcon className="size-4" />
              )}
            </Button>
          </div>

          {error && (
            <p className="text-caption font-medium text-destructive">{error}</p>
          )}
        </form>

        {/* Live Voucher Diff Preview */}
        {parsedResult && (
          <div
            data-testid="ai-assistant-preview"
            className="mt-3 space-y-3 rounded-control border border-border bg-surface-secondary/60 p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge variant="info-light" className="text-badge">
                  {parsedResult.flowNoun}
                </Badge>
                {parsedResult.discountPercent && (
                  <Badge variant="success-light" className="text-badge">
                    {parsedResult.discountPercent}% Discount
                  </Badge>
                )}
                {parsedResult.creditDays !== undefined && (
                  <Badge variant="outline" className="text-badge">
                    Net {parsedResult.creditDays} Days
                  </Badge>
                )}
              </div>
              <span className="text-caption text-muted-foreground">
                Ready to auto-fill canvas
              </span>
            </div>

            <div className="space-y-2 text-caption">
              {parsedResult.partyName &&
                (() => {
                  const matchedParty = parties.find(
                    (p) =>
                      p.name.toLowerCase() ===
                      parsedResult.partyName?.toLowerCase(),
                  );
                  return (
                    <div className="flex items-center justify-between gap-2 rounded-control border border-border bg-surface px-2.5 py-2">
                      <span className="text-muted-foreground">Party:</span>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground">
                          {parsedResult.partyName}
                        </span>
                        {matchedParty ? (
                          <Badge variant="success-light" className="text-badge">
                            Matched Ledger
                          </Badge>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <Badge
                              variant="warning-light"
                              className="text-badge"
                            >
                              New Party
                            </Badge>
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              disabled={creatingParty}
                              onClick={async () => {
                                setCreatingParty(true);
                                try {
                                  const res = await createPartyAction({
                                    name: parsedResult.partyName!,
                                    partyType:
                                      parsedResult.flowId === "purchase"
                                        ? "creditor"
                                        : "debtor",
                                  });
                                  if (res.ok && res.data) {
                                    onPartyCreated?.({
                                      id: res.data.id,
                                      name: res.data.name,
                                      partyType:
                                        parsedResult.flowId === "purchase"
                                          ? "creditor"
                                          : "debtor",
                                    });
                                  }
                                } finally {
                                  setCreatingParty(false);
                                }
                              }}
                              className="h-6 gap-1 px-2 text-caption font-semibold"
                            >
                              {creatingParty ? (
                                <LoaderIcon className="size-3 animate-spin" />
                              ) : (
                                <UsersIcon className="size-3" />
                              )}
                              <span>Save Ledger</span>
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

              {parsedResult.items.length > 0 && (
                <div className="space-y-1.5">
                  {parsedResult.items.map((itm, idx) => {
                    const matchedItem = stockItems.find(
                      (s) =>
                        s.id === itm.stockItemId ||
                        s.name.toLowerCase() === itm.description.toLowerCase(),
                    );
                    const total = (
                      Number(itm.quantity || 1) * Number(itm.rate || 0)
                    ).toFixed(2);

                    return (
                      <div
                        key={`${itm.description}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-control border border-border bg-surface px-2.5 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-foreground">
                            {itm.description}
                          </p>
                          <p className="text-caption tabular-nums text-muted-foreground tabular-nums">
                            {itm.quantity} {itm.unit} × {formatInr(itm.rate)} ·
                            GST {itm.gstPercent}%
                            {itm.hsnSac ? ` · HSN ${itm.hsnSac}` : ""}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-semibold tabular-nums text-foreground">
                            {formatInr(total)}
                          </span>
                          {!matchedItem && (
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              disabled={creatingItemIdx === idx}
                              onClick={async () => {
                                setCreatingItemIdx(idx);
                                try {
                                  const res = await quickCreateItemAction({
                                    name: itm.description,
                                    itemType: "stock",
                                    baseUnit: itm.unit || "Nos",
                                    sellingPrice: itm.rate,
                                    gstRate: String(itm.gstPercent ?? 18),
                                  });
                                  if (res.ok && res.data) {
                                    onItemCreated?.({
                                      id: res.data.id,
                                      name: res.data.name,
                                      baseUnit: res.data.baseUnit,
                                      hsnSac: res.data.hsnSac,
                                    });
                                  }
                                } finally {
                                  setCreatingItemIdx(null);
                                }
                              }}
                              className="h-6 gap-1 px-2 text-caption"
                            >
                              {creatingItemIdx === idx ? (
                                <LoaderIcon className="size-3 animate-spin" />
                              ) : (
                                <PlusIcon className="size-3" />
                              )}
                              <span>Catalog</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {parsedResult.anomalies.length > 0 && (
                <div className="space-y-1">
                  {parsedResult.anomalies.map((anom) => (
                    <div
                      key={anom.id}
                      className="flex items-start gap-2 rounded-control border border-warning-border bg-warning-soft p-2 text-caption text-warning-foreground"
                    >
                      <AlertTriangleIcon className="size-3.5 shrink-0 mt-0.5" />
                      <span>{anom.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border pt-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setParsedResult(null)}
              >
                Edit Prompt
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                data-testid="ai-assistant-apply"
                onClick={handleApply}
                className="gap-1.5"
              >
                <CheckIcon className="size-4" />
                <span>Apply to Voucher</span>
              </Button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
