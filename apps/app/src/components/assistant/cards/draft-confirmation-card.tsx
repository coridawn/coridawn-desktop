"use client";

import * as React from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { CheckIcon, XIcon, ExternalLinkIcon } from "@indisoftpro/ui/components/ui/icons";

export interface DraftConfirmationCardProps {
  entity: "voucher" | "item" | "party";
  data: Record<string, any>;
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
      className={`rounded-xl border border-border bg-card p-4 shadow-xs space-y-3 ${className}`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2.5">
        <div className="flex items-center gap-2">
          <Badge size="sm" variant="outline" className="font-semibold text-amber-600 border-amber-300 bg-amber-50 dark:bg-amber-950/30">
            DRAFT (NOT POSTED)
          </Badge>
          <span className="text-xs font-semibold text-foreground capitalize">
            {entity === "voucher" ? `${data.kind || "Sale"} Voucher` : `New ${entity} Master`}
          </span>
        </div>
        {data.amount && (
          <div className="text-sm font-bold text-foreground tabular-nums">
            <Money value={data.amount} tabular />
          </div>
        )}
      </div>

      {entity === "voucher" && (
        <div className="space-y-2 text-xs">
          <div className="grid grid-cols-2 gap-2 text-muted-foreground">
            <div>
              <span className="text-[11px] block">Customer / Party</span>
              <span className="font-medium text-foreground">{data.party || "Direct Counter"}</span>
            </div>
            {data.voucherId && (
              <div>
                <span className="text-[11px] block">Voucher Reference</span>
                <span className="font-mono text-foreground">{data.voucherId}</span>
              </div>
            )}
          </div>

          {Array.isArray(data.items) && data.items.length > 0 && (
            <div className="rounded-lg border border-border/60 overflow-hidden mt-2">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-secondary/50 text-[11px] text-muted-foreground">
                  <tr>
                    <th className="px-2.5 py-1.5 font-medium">Description</th>
                    <th className="px-2.5 py-1.5 font-medium text-right">Qty</th>
                    <th className="px-2.5 py-1.5 font-medium text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {data.items.map((it: any, idx: number) => (
                    <tr key={idx}>
                      <td className="px-2.5 py-1.5 text-foreground">{it.description}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums">{it.quantity}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums">
                        <Money value={it.rate} tabular />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {entity === "item" && (
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div>
            <span className="text-[11px] text-muted-foreground block">Item Name</span>
            <span className="font-medium text-foreground">{data.name}</span>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground block">HSN / SAC</span>
            <span className="font-mono text-foreground">{data.hsnSac || "—"}</span>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground block">GST Rate</span>
            <span className="font-medium text-foreground">{data.igstRate || 18}%</span>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground block">Selling Price</span>
            <span className="font-medium text-foreground">
              <Money value={data.standardSellingPrice || "0.00"} tabular />
            </span>
          </div>
        </div>
      )}

      {entity === "party" && (
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div>
            <span className="text-[11px] text-muted-foreground block">Party Name</span>
            <span className="font-medium text-foreground">{data.name}</span>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground block">Side</span>
            <span className="font-medium text-foreground capitalize">{data.side === "debtor" ? "Customer" : "Supplier"}</span>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground block">GSTIN</span>
            <span className="font-mono text-foreground">{data.gstin || "Unregistered"}</span>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground block">State Code</span>
            <span className="font-mono text-foreground">{data.stateCode || "27"}</span>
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
