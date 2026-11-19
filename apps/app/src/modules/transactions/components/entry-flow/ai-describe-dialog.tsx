"use client";

import * as React from "react";
import {
  describeToVoucherLinesAction,
  recordAiSuggestionFeedbackAction,
  type ParsedAiVoucherLine,
} from "@/app/(shell)/vouchers/ai-actions";
import type { InventoryMasters } from "@/app/(shell)/vouchers/actions";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { SparklesIcon } from "@indisoftpro/ui/components/ui/icons";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { formatInr } from "./indian-states";
import type { TaxRateOption } from "./types";

export interface AiDescribeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  flowId: string;
  stockItems: InventoryMasters["stockItems"];
  taxRates: TaxRateOption[];
  onInsertLines: (lines: ParsedAiVoucherLine[]) => void;
}

export function AiDescribeDialog({
  open,
  onOpenChange,
  flowId,
  stockItems,
  taxRates,
  onInsertLines,
}: AiDescribeDialogProps) {
  const [prompt, setPrompt] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [parsedLines, setParsedLines] = React.useState<ParsedAiVoucherLine[]>(
    [],
  );
  const [source, setSource] = React.useState<"ai" | "deterministic" | null>(
    null,
  );
  const [feedbackSent, setFeedbackSent] = React.useState<"up" | "down" | null>(
    null,
  );

  const handleParse = async () => {
    if (!prompt.trim()) return;
    setLoading(true);
    setError(null);
    setFeedbackSent(null);

    const res = await describeToVoucherLinesAction({
      prompt: prompt.trim(),
      stockItems,
      taxRates: taxRates.map((t) => ({
        id: t.id,
        label: t.label,
        rate: t.rate,
      })),
    });

    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }

    setParsedLines(res.data.lines);
    setSource(res.data.source);
  };

  const handleFeedback = async (sentiment: "up" | "down") => {
    setFeedbackSent(sentiment);
    await recordAiSuggestionFeedbackAction({
      flowId,
      suggestionKind: "describe_lines",
      sentiment,
      context: { prompt, count: parsedLines.length, source },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <SparklesIcon className="size-4" aria-hidden="true" />
            <span>Describe Items with AI</span>
          </DialogTitle>
          <DialogDescription>
            Type or paste a plain-English description of what was sold or
            purchased. Server-side AI will structure quantities, rates, HSN/SAC,
            and GST slabs for your review before adding them to the sheet.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 p-4">
          <div className="flex flex-col gap-2">
            <Textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. 10 SKF Deep Groove Bearings @ 1450 with 18% GST, 25 mtr Copper Cable @ 620 with 18% GST"
              className="text-xs"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                Matched against {stockItems.length} stock items &amp;{" "}
                {taxRates.length} GST slabs
              </span>
              <Button
                type="button"
                size="sm"
                disabled={loading || prompt.trim().length < 3}
                onClick={handleParse}
              >
                <SparklesIcon className="size-3.5" aria-hidden="true" />
                <span>
                  {loading ? "Parsing lines…" : "Generate draft lines"}
                </span>
              </Button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {error}
            </div>
          )}

          {parsedLines.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant="info-light">
                    {parsedLines.length}{" "}
                    {parsedLines.length === 1 ? "line" : "lines"} ready
                  </Badge>
                  <Badge variant="secondary">
                    {source === "ai" ? "NVIDIA AI Model" : "Smart Rule Parser"}
                  </Badge>
                </div>
                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                  <span>Helpful?</span>
                  <Button
                    type="button"
                    variant={feedbackSent === "up" ? "secondary" : "ghost"}
                    size="xs"
                    onClick={() => handleFeedback("up")}
                  >
                    👍 Yes
                  </Button>
                  <Button
                    type="button"
                    variant={feedbackSent === "down" ? "secondary" : "ghost"}
                    size="xs"
                    onClick={() => handleFeedback("down")}
                  >
                    👎 No
                  </Button>
                </div>
              </div>

              <div className="overflow-hidden rounded-lg border border-border/70">
                <Table className="text-xs">
                  <TableHeader>
                    <TableRow className="bg-muted/30">
                      <TableHead>Description</TableHead>
                      <TableHead className="w-20">HSN</TableHead>
                      <TableHead className="w-20 text-right">Qty</TableHead>
                      <TableHead className="w-20">Unit</TableHead>
                      <TableHead className="w-28 text-right">
                        Rate (₹)
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {parsedLines.map((line, idx) => (
                      <TableRow key={`${line.description}-${idx}`}>
                        <TableCell className="font-medium">
                          {line.description}
                        </TableCell>
                        <TableCell className="tabular-nums text-muted-foreground">
                          {line.hsnSac || "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {line.quantity}
                        </TableCell>
                        <TableCell>{line.unit}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatInr(line.rate)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={parsedLines.length === 0}
            onClick={() => {
              onInsertLines(parsedLines);
              setParsedLines([]);
              setPrompt("");
              onOpenChange(false);
            }}
          >
            Insert {parsedLines.length || ""}{" "}
            {parsedLines.length === 1 ? "line" : "lines"} into sheet
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
