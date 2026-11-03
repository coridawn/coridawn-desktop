"use client";

import * as React from "react";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";

interface NotesTabProps {
  notes: string;
  onNotesChange: (val: string) => void;
  createdAt?: string;
  updatedAt?: string;
}

export function NotesTab({
  notes,
  onNotesChange,
  createdAt,
  updatedAt,
}: NotesTabProps) {
  return (
    <div className="space-y-6">
      {/* Internal Notes */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Internal Notes</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Private notes visible only to team members. Never shown to customers or printed on invoices.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="internal-notes" className="text-xs font-medium text-foreground">
            Notes & Comments
          </Label>
          <Textarea
            id="internal-notes"
            value={notes}
            onChange={(e) => onNotesChange(e.target.value)}
            placeholder="Add internal procurement remarks, supplier negotiation notes, or quality standards..."
            rows={5}
            className="text-xs"
          />
        </div>
      </div>

      {/* Audit Trail */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Audit Trail & Modification History</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            System timestamped activity log for accounting compliance and governance.
          </p>
        </div>

        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between py-2 border-b border-border">
            <span className="text-muted-foreground">Creation Timestamp</span>
            <span className="font-mono text-foreground">{createdAt || "New Item (Draft)"}</span>
          </div>

          <div className="flex items-center justify-between py-2 border-b border-border">
            <span className="text-muted-foreground">Last Modified</span>
            <span className="font-mono text-foreground">{updatedAt || "Pending Initial Save"}</span>
          </div>

          <div className="flex items-center justify-between py-2">
            <span className="text-muted-foreground">Audit Status</span>
            <span className="inline-flex items-center rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success">
              Compliant & Verified
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
