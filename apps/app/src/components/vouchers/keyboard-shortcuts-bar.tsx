"use client";

import React from "react";
import { type VoucherType } from "@indisoftpro/kernel";
import { Kbd } from "@indisoftpro/ui/components/ui/kbd";

interface ShortcutsBarProps {
  currentType: VoucherType;
  onSelectType: (type: VoucherType) => void;
  isSingleEntry: boolean;
  onToggleMode: () => void;
}

const PRIMARY_SHORTCUTS: Array<{
  key: string;
  label: string;
  type: VoucherType;
}> = [
  { key: "F4", label: "Contra", type: "contra" },
  { key: "F5", label: "Payment", type: "payment" },
  { key: "F6", label: "Receipt", type: "receipt" },
  { key: "F7", label: "Journal", type: "journal" },
  { key: "F8", label: "Sales", type: "sales" },
  { key: "F9", label: "Purchase", type: "purchase" },
];

export function KeyboardShortcutsBar({
  currentType,
  onSelectType,
  isSingleEntry,
  onToggleMode,
}: ShortcutsBarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground select-none">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-medium text-foreground mr-1">Voucher Types:</span>
        {PRIMARY_SHORTCUTS.map((s) => {
          const isActive = currentType === s.type;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => onSelectType(s.type)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                isActive
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-background hover:bg-accent hover:text-accent-foreground border"
              }`}
            >
              <Kbd
                className={
                  isActive
                    ? "bg-primary-foreground/20 text-primary-foreground"
                    : ""
                }
              >
                {s.key}
              </Kbd>
              <span>{s.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleMode}
          className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2.5 py-1 font-medium hover:bg-accent transition-colors"
          title="Toggle between Single-Entry and Double-Entry mode"
        >
          <Kbd>Ctrl+H</Kbd>
          <span>
            {isSingleEntry ? "Single-Entry Mode" : "Double-Entry Mode"}
          </span>
        </button>

        <div className="hidden lg:flex items-center gap-2 border-l pl-2 text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Kbd>Ctrl+P</Kbd> Preview
          </span>
          <span className="inline-flex items-center gap-1">
            <Kbd>Ctrl+S</Kbd> Draft
          </span>
          <span className="inline-flex items-center gap-1 font-medium text-foreground">
            <Kbd>Alt+A</Kbd> Post
          </span>
        </div>
      </div>
    </div>
  );
}
