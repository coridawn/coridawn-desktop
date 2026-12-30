"use client";

import * as React from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@coridawn/ui/components/ui/button";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { sanitizeEntityDisplayLabel } from "@coridawn/ui/components/patterns/entity-cell";
import { Money } from "@coridawn/ui/components/ui/money";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import {
  CheckIcon,
  XIcon,
  ExternalLinkIcon,
} from "@coridawn/ui/components/ui/icons";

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
  const [status, setStatus] = useState<"pending" | "approved" | "discarded">(
    "pending",
  );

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
      <div className="rounded-xl bg-surface-secondary p-3 text-caption text-muted-foreground flex items-center justify-between">
        <span>Draft {entity} was discarded.</span>
      </div>
    );
  }

  if (status === "approved") {
    return (
      <div className="rounded-xl bg-badge-success/40 p-3 text-label text-badge-success-foreground flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-medium">
          <CheckIcon className="size-4 shrink-0 text-badge-success-foreground" />
          Draft confirmed and queued for posting.
        </span>
        <Button
          size="sm"
          variant="secondary"
          className="rounded-full"
          render={<Link href={reviewUrl} />}
        >
          View Record
        </Button>
      </div>
    );
  }

  return (
    <div
      data-testid="assistant-draft-confirmation-card"
      className={`flex flex-col overflow-hidden rounded-xl border border-border bg-card ${className}`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border-subdued bg-surface-subdued/60 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Badge variant="warning-light" className="font-semibold">
            DRAFT
          </Badge>
          <span className="text-xs font-semibold text-foreground capitalize">
            {entity === "voucher"
              ? `${data.kind || "Sale"} Voucher`
              : `New ${entity} Master`}
          </span>
        </div>
        {data.amount && (
          <div className="text-sm font-bold text-foreground tabular-nums">
            <Money value={String(data.amount)} tabular />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 px-3.5 py-3">
        {entity === "voucher" && (
          <div className="space-y-2 text-xs">
            <div className="grid grid-cols-2 gap-2 text-muted-foreground">
              <div>
                <span className="text-xs block">Customer / Party</span>
                <span className="font-medium text-foreground">
                  {data.party || "Direct Counter"}
                </span>
              </div>
              {(data.voucherNumber || data.voucherId) && (
                <div>
                  <span className="text-xs block">Voucher Reference</span>
                  <span className="tabular-nums text-foreground">
                    {sanitizeEntityDisplayLabel(
                      typeof data.voucherNumber === "string"
                        ? data.voucherNumber
                        : typeof data.voucherId === "string"
                          ? data.voucherId
                          : undefined,
                      "Draft Voucher",
                    )}
                  </span>
                </div>
              )}
            </div>

            {Array.isArray(data.items) && data.items.length > 0 && (
              <div className="mt-2">
                <Table borderless className="text-table">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead className="text-right">Rate</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.items.map(
                      (it: DraftConfirmationLineItem, idx: number) => (
                        <TableRow key={idx}>
                          <TableCell className="px-2.5 py-1.5 text-foreground">
                            {it.description}
                          </TableCell>
                          <TableCell className="px-2.5 py-1.5 text-right tabular-nums">
                            {it.quantity}
                          </TableCell>
                          <TableCell className="px-2.5 py-1.5 text-right tabular-nums">
                            <Money value={String(it.rate ?? "0")} tabular />
                          </TableCell>
                        </TableRow>
                      ),
                    )}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        )}

        {entity === "item" && (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-xs text-muted-foreground block">
                Item Name
              </span>
              <span className="font-medium text-foreground">{data.name}</span>
            </div>
            <div>
              <span className="text-xs text-muted-foreground block">
                HSN / SAC
              </span>
              <span className="tabular-nums text-foreground">
                {data.hsnSac || "—"}
              </span>
            </div>
            <div>
              <span className="text-xs text-muted-foreground block">
                GST Rate
              </span>
              <span className="font-medium text-foreground">
                {data.igstRate || 18}%
              </span>
            </div>
            <div>
              <span className="text-xs text-muted-foreground block">
                Selling Price
              </span>
              <span className="font-medium text-foreground">
                <Money
                  value={String(data.standardSellingPrice || "0.00")}
                  tabular
                />
              </span>
            </div>
          </div>
        )}

        {entity === "party" && (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-xs text-muted-foreground block">
                Party Name
              </span>
              <span className="font-medium text-foreground">{data.name}</span>
            </div>
            <div>
              <span className="text-xs text-muted-foreground block">Side</span>
              <span className="font-medium text-foreground capitalize">
                {data.side === "debtor" ? "Customer" : "Supplier"}
              </span>
            </div>
            <div>
              <span className="text-xs text-muted-foreground block">GSTIN</span>
              <span className="tabular-nums text-foreground">
                {data.gstin || "Unregistered"}
              </span>
            </div>
            <div>
              <span className="text-xs text-muted-foreground block">
                State Code
              </span>
              <span className="tabular-nums text-foreground">
                {data.stateCode || "27"}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border-subdued px-3.5 py-2.5">
        {actions.includes("discard") && (
          <Button
            type="button"
            size="sm"
            variant="tertiary"
            onClick={handleDiscard}
            className="rounded-full text-muted-foreground hover:text-destructive"
          >
            <XIcon className="size-3.5 mr-1" />
            Discard
          </Button>
        )}
        {actions.includes("edit") && (
          <Button
            size="sm"
            variant="secondary"
            className="rounded-full"
            render={<Link href={reviewUrl} />}
          >
            <ExternalLinkIcon className="size-3.5 mr-1" />
            Edit in Form
          </Button>
        )}
        {actions.includes("approve") && (
          <Button
            type="button"
            size="sm"
            primaryCta
            className="rounded-full"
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
