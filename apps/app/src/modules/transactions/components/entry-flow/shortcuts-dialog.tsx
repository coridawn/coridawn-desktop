"use client";

import * as React from "react";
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
import { Kbd } from "@indisoftpro/ui/components/ui/kbd";

export interface ShortcutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const SHORTCUT_GROUPS: ReadonlyArray<{
  title: string;
  items: ReadonlyArray<{ keys: string[]; description: string }>;
}> = [
  {
    title: "General & Actions",
    items: [
      { keys: ["Ctrl", "S"], description: "Save draft voucher" },
      {
        keys: ["Ctrl", "Enter"],
        description: "Post voucher to books (double-entry)",
      },
      {
        keys: ["Ctrl", "T"],
        description: "Open templates & entry presets picker",
      },
      {
        keys: ["Ctrl", "E"],
        description: "Expand / collapse all accordion sections",
      },
      { keys: ["?"], description: "Open keyboard shortcuts cheat sheet" },
      { keys: ["Esc"], description: "Close active popover, modal, or dialog" },
    ],
  },
  {
    title: "Line Items & Grid",
    items: [
      { keys: ["Alt", "N"], description: "Add new blank line at end" },
      {
        keys: ["Alt", "Enter"],
        description: "Insert new line below current row",
      },
      { keys: ["Ctrl", "D"], description: "Duplicate focused line item" },
      { keys: ["Ctrl", "Backspace"], description: "Delete focused line item" },
      { keys: ["Alt", "↑ / ↓"], description: "Move focused line up / down" },
      {
        keys: ["↑ / ↓"],
        description: "Navigate between cells in the same column",
      },
      {
        keys: ["Enter"],
        description: "Move to next cell or create line at bottom",
      },
    ],
  },
  {
    title: "AI & Assistance",
    items: [
      { keys: ["Tab"], description: "Accept AI ghost line suggestion" },
      { keys: ["Esc"], description: "Dismiss AI ghost line suggestion" },
    ],
  },
  {
    title: "Dates & Input Formats",
    items: [
      { keys: ["t"], description: "Set date to Today" },
      { keys: ["y"], description: "Set date to Yesterday" },
      { keys: ["+7", "+15", "+30"], description: "Add N days from today" },
      { keys: ["DD/MM/YYYY"], description: "Standard Indian date format" },
    ],
  },
];

export function ShortcutsDialog({ open, onOpenChange }: ShortcutsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <div className="flex items-center justify-between pr-4">
            <DialogTitle>Keyboard Shortcuts</DialogTitle>
            <Badge variant="outline">Studio Fast Keys</Badge>
          </div>
          <DialogDescription>
            Speed up voucher and invoice data entry without leaving the
            keyboard.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-5 p-4 max-h-[65vh] overflow-y-auto">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="flex flex-col gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {group.title}
              </span>
              <div className="divide-y divide-border/50 rounded-lg border border-border/70 bg-card">
                {group.items.map((item, idx) => (
                  <div
                    key={`${item.description}-${idx}`}
                    className="flex items-center justify-between px-3.5 py-2 text-xs"
                  >
                    <span className="text-foreground">{item.description}</span>
                    <div className="flex items-center gap-1">
                      {item.keys.map((k) => (
                        <Kbd key={k}>{k}</Kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
