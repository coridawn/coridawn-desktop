"use client";

import * as React from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { CheckIcon, XIcon, ExternalLinkIcon } from "@indisoftpro/ui/components/ui/icons";

export interface DraftConfirmationLineItem {
  description?: string;
  quantity?: string | number;
  rate?: string | number;
}

export interface DraftConfirmationData {
  kind?: string;
  amount?: string | number;
  totalAmount?: string | number;
  party?: string;
  partyName?: string;
  ledgerName?: string;
  voucherId?: string;
  voucherType?: string;
  voucherDate?: string;
  narration?: string;
  name?: string;
  hsnSac?: string;
  igstRate?: string | number;
  standardSellingPrice?: string | number;
  side?: string;
  gstin?: string;
  stateCode?: string;
  items?: DraftConfirmationLineItem[];
  [key: string]: unknown;
}

export interface DraftConfirmationCardProps {
  entity: "voucher" | "item" | "party";
  data: DraftConfirmationData;
  reviewUrl: string;
  actions?: Array<"approve" | "edit" | "discard">;
  className?: string;
}

export function DraftConfirmationCard({
  entity,
  data,
  reviewUrl,
  actions = ["approve", "edit", "discard"],
  className = "",
}: DraftConfirmationCardProps) {
  const router = useRouter();
  const [status, setStatus] = useState<"pending" | "approved" | "discarded">("pending");

  const handleApprove = () => {
    setStatus("approved");
    if (reviewUrl) {
      router.push(reviewUrl);
    }
  };

  const handleDiscard = () => {
    setStatus("discarded");
  };

  if (status === "discarded") {
    return (
      <div className="rounded-xl border border-border/60 bg-muted/30 p-4 text-xs text-muted-foreground flex items-center justify-between">
        <span>Draft {entity} was discarded.</span>
      </div>
    );
  }

  if (status === "approved") {
    return (
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
        <span className="flex items-center gap-2 font-medium">
          <CheckIcon className="size-4 text-emerald-600" />
          Draft confirmed and queued for posting.
        </span>
        <Button size="xs" variant="outline" render={<Link href={reviewUrl} />}>
          View Record
        </Button>
      </div>
    );
  }

  return (
    <div
      data-testid="assistant-draft-confirmation-card"
      className={`rounded-xl border border-border bg-card p-4 shadow-(--p-shadow-100) space-y-3 ${className}`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2.5">
        <div className="flex items-center gap-2">
          <Badge variant="warning-light" className="font-semibold">
            DRAFT (NOT POSTED)
          </Badge>
          <span className="text-xs font-semibold text-foreground capitalize">
            {entity === "voucher" ? `${data.kind || "Sale"} Voucher` : `New ${entity} Master`}
          </span>
        </div>
        {data.amount && (
          <div className="text-sm font-bold text-foreground tabular-nums">
            <Money value={String(data.amount)} tabular />
          </div>
        )}
      </div>

      {entity === "voucher" && (
        <div className="space-y-2 text-xs">
          <div className="grid grid-cols-2 gap-2 text-muted-foreground">
            <div>
              <span className="text-xs block">Customer / Party</span>
              <span className="font-medium text-foreground">{data.party || "Direct Counter"}</span>
            </div>
            {data.voucherId && (
              <div>
                <span className="text-xs block">Voucher Reference</span>
                <span className="tabular-nums text-foreground">{data.voucherId}</span>
              </div>
            )}
          </div>

          {Array.isArray(data.items) && data.items.length > 0 && (
            <div className="rounded-lg border border-border/60 overflow-hidden mt-2">
              <Table className="text-xs">
                <TableHeader className="bg-surface-secondary/50 text-xs text-muted-foreground">
                  <TableRow>
                    <TableHead className="px-2.5 py-1.5 font-medium">Description</TableHead>
                    <TableHead className="px-2.5 py-1.5 font-medium text-right">Qty</TableHead>
                    <TableHead className="px-2.5 py-1.5 font-medium text-right">Rate</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-border/40">
                  {data.items.map((it: DraftConfirmationLineItem, idx: number) => (
                    <TableRow key={idx}>
                      <TableCell className="px-2.5 py-1.5 text-foreground">{it.description}</TableCell>
                      <TableCell className="px-2.5 py-1.5 text-right tabular-nums">{it.quantity}</TableCell>
                      <TableCell className="px-2.5 py-1.5 text-right tabular-nums">
                        <Money value={String(it.rate ?? "0")} tabular />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {entity === "item" && (
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div>
            <span className="text-xs text-muted-foreground block">Item Name</span>
            <span className="font-medium text-foreground">{data.name}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">HSN / SAC</span>
            <span className="tabular-nums text-foreground">{data.hsnSac || "—"}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">GST Rate</span>
            <span className="font-medium text-foreground">{data.igstRate || 18}%</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">Selling Price</span>
            <span className="font-medium text-foreground">
              <Money value={String(data.standardSellingPrice || "0.00")} tabular />
            </span>
          </div>
        </div>
      )}

      {entity === "party" && (
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div>
            <span className="text-xs text-muted-foreground block">Party Name</span>
            <span className="font-medium text-foreground">{data.name}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">Side</span>
            <span className="font-medium text-foreground capitalize">{data.side === "debtor" ? "Customer" : "Supplier"}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">GSTIN</span>
            <span className="tabular-nums text-foreground">{data.gstin || "Unregistered"}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">State Code</span>
            <span className="tabular-nums text-foreground">{data.stateCode || "27"}</span>
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/50">
        {actions.includes("discard") && (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={handleDiscard}
            className="text-muted-foreground hover:text-destructive"
          >
            <XIcon className="size-3.5 mr-1" />
            Discard
          </Button>
        )}
        {actions.includes("edit") && (
          <Button
            size="xs"
            variant="outline"
            render={<Link href={reviewUrl} />}
          >
            <ExternalLinkIcon className="size-3.5 mr-1" />
            Edit in Form
          </Button>
        )}
        {actions.includes("approve") && (
          <Button
            type="button"
            size="xs"
            primaryCta
            onClick={handleApprove}
          >
            <CheckIcon className="size-3.5 mr-1" />
            Approve and Post
          </Button>
        )}
      </div>
    </div>
  );
}
