"use client";

import React from "react";
import { type VoucherPreviewResult } from "@indisoftpro/kernel";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@indisoftpro/ui/components/ui/dialog";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  AlertTriangleIcon,
  CheckIcon,
} from "@indisoftpro/ui/components/ui/icons";

interface VoucherPreviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preview: VoucherPreviewResult | null;
  voucherType: string;
  voucherDate: string;
  onConfirmPost: () => void;
  isPosting?: boolean;
}

export function VoucherPreviewModal({
  open,
  onOpenChange,
  preview,
  voucherType,
  voucherDate,
  onConfirmPost,
  isPosting = false,
}: VoucherPreviewModalProps) {
  if (!preview) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle>Accounting Ledger Preview</DialogTitle>
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className="uppercase tabular-nums text-[10px]"
              >
                {voucherType}
              </Badge>
              <span className="text-xs text-muted-foreground">
                {voucherDate}
              </span>
            </div>
          </div>
        </DialogHeader>

        <div className="p-6 pt-2 space-y-4 max-h-[65vh] overflow-y-auto">
          {preview.warnings && preview.warnings.length > 0 && (
            <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-400 space-y-1">
              {preview.warnings.map((w, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <AlertTriangleIcon className="size-4 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-lg border overflow-hidden">
            <Table className="w-full text-xs border-collapse">
              <TableHeader className="bg-muted/60 text-muted-foreground border-b">
                <TableRow>
                  <TableHead className="py-2.5 px-3 text-left font-medium">
                    Ledger Account
                  </TableHead>
                  <TableHead className="py-2.5 px-3 text-right font-medium">
                    Current Bal
                  </TableHead>
                  <TableHead className="py-2.5 px-3 text-right font-medium text-foreground">
                    Debit Delta
                  </TableHead>
                  <TableHead className="py-2.5 px-3 text-right font-medium text-foreground">
                    Credit Delta
                  </TableHead>
                  <TableHead className="py-2.5 px-3 text-right font-medium font-semibold text-foreground">
                    Projected Bal
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y">
                {preview.ledgerEffects?.map((effect, idx) => (
                  <TableRow
                    key={idx}
                    className="hover:bg-muted/30 transition-colors"
                  >
                    <TableCell className="py-2.5 px-3">
                      <div className="font-medium text-foreground">
                        {effect.ledgerName}
                      </div>
                      {effect.billAllocationsCount > 0 && (
                        <span className="text-[10px] text-muted-foreground">
                          {effect.billAllocationsCount} bill allocation(s)
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="py-2.5 px-3 text-right tabular-nums text-muted-foreground">
                      ₹{effect.currentBalance} {effect.currentBalanceType}
                    </TableCell>
                    <TableCell className="py-2.5 px-3 text-right tabular-nums font-medium">
                      {Number(effect.debitDelta) > 0 ? (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          ₹{effect.debitDelta}
                        </span>
                      ) : (
                        <span className="text-muted-foreground/40">—</span>
                      )}
                    </TableCell>
                    <TableCell className="py-2.5 px-3 text-right tabular-nums font-medium">
                      {Number(effect.creditDelta) > 0 ? (
                        <span className="text-blue-600 dark:text-blue-400">
                          ₹{effect.creditDelta}
                        </span>
                      ) : (
                        <span className="text-muted-foreground/40">—</span>
                      )}
                    </TableCell>
                    <TableCell className="py-2.5 px-3 text-right tabular-nums font-bold text-foreground">
                      ₹{effect.projectedBalance} {effect.projectedBalanceType}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter className="bg-muted/40 border-t font-semibold">
                <TableRow>
                  <TableCell className="py-2.5 px-3 text-foreground">
                    Total Entry
                  </TableCell>
                  <TableCell className="py-2.5 px-3"></TableCell>
                  <TableCell className="py-2.5 px-3 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                    ₹{preview.totalDebit}
                  </TableCell>
                  <TableCell className="py-2.5 px-3 text-right tabular-nums text-blue-600 dark:text-blue-400">
                    ₹{preview.totalCredit}
                  </TableCell>
                  <TableCell className="py-2.5 px-3 text-right">
                    {preview.isBalanced ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 font-medium">
                        <CheckIcon className="size-3" /> Balanced
                      </span>
                    ) : (
                      <span className="text-[11px] text-destructive font-medium">
                        Diff: ₹{preview.difference}
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>

          <div className="text-[11px] text-muted-foreground leading-relaxed">
            Posting assigns the next gapless sequential voucher number per CGST
            Rule 46(b) and commits row-level balance updates through the
            accounting kernel.
          </div>
        </div>

        <DialogFooter className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={isPosting}
          >
            Back to Edit
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onConfirmPost}
            disabled={!preview.isBalanced || isPosting}
            className="gap-1.5"
          >
            <CheckIcon className="size-4" />
            <span>{isPosting ? "Posting to Books..." : "Post to Books"}</span>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
