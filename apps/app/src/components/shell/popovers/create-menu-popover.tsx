"use client";

import * as React from "react";
import Link from "next/link";
import { ModuleBadgeIcon } from "@coridawn/ui";
import { useCompanyHref } from "@/lib/company-urls";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import { Kbd } from "@coridawn/ui/components/ui/kbd";
import { PlusIcon } from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { QUICK_CREATE_COLUMNS } from "@/config/app-modules";
import { getNavIcon } from "../nav-icons";

const QUICK_CREATE_SHORTCUTS: Record<string, string> = {
  "qc.invoice": "I",
  "qc.bill": "P",
  "qc.journal": "J",
  "qc.party": "C",
};

export function CreateMenuPopover({
  isRail,
  hideAdvanced: _hideAdvanced,
  onSelect,
}: {
  isRail: boolean;
  hideAdvanced?: boolean;
  onSelect?: () => void;
}): React.ReactElement {
  const [open, setOpen] = React.useState(false);
  const hrefFor = useCompanyHref();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {isRail ? (
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="tertiary"
              aria-label="Create new transaction or master"
              data-create-menu-trigger="rail"
              className={cn(
                "group h-auto w-full rounded-none bg-transparent px-0 py-1 text-center transition-colors duration-fast hover:bg-transparent active:bg-transparent data-pressed:bg-transparent data-[popup-open]:bg-transparent focus-visible:outline-none [&>span]:w-full [&>span]:flex-col [&>span]:items-center [&>span]:gap-1",
                open
                  ? "text-sky-container-foreground"
                  : "text-shell-text hover:text-chrome-fg",
              )}
            />
          }
        >
          <span
            data-rail-icon-slot="true"
            className={cn(
              "flex h-9 w-11 items-center justify-center rounded-xl bg-sky-container text-sky-container-foreground transition-[background-color,box-shadow] duration-fast group-hover:bg-sky-container-hover group-hover:shadow-200 group-active:bg-sky-container-hover group-focus-visible:bg-sky-container-hover group-focus-visible:outline-solid group-focus-visible:outline-2 group-focus-visible:outline-ring group-focus-visible:-outline-offset-2",
              open && "bg-sky-container-hover shadow-200",
            )}
          >
            <PlusIcon className="size-5.5 shrink-0" aria-hidden="true" />
          </span>
          <span className="max-w-full whitespace-nowrap text-rail-label font-medium text-chrome-fg">
            New
          </span>
        </PopoverTrigger>
      ) : (
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="secondary"
              data-create-menu-trigger="expanded"
              className="h-9 w-full justify-center gap-2 rounded-xl px-3 text-sm font-semibold"
            />
          }
        >
          <PlusIcon
            className="size-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          <span>Create</span>
        </PopoverTrigger>
      )}

      <PopoverContent
        side={isRail ? "right" : "bottom"}
        align="start"
        sideOffset={isRail ? 10 : 8}
        collisionPadding={16}
        className="w-80 sm:w-164 max-w-none overflow-hidden rounded-2xl bg-surface p-0 text-foreground shadow-dialog"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <span className="text-sm font-semibold text-foreground">Create</span>
          <span className="text-xs text-muted-foreground">
            Vouchers, orders &amp; masters
          </span>
        </div>

        {/* Body */}
        <div className="grid max-h-96 grid-cols-1 gap-4 overflow-y-auto p-3 sm:grid-cols-3 sm:gap-x-5">
          {QUICK_CREATE_COLUMNS.map((col) => (
            <div key={col.id} className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2 px-2 pb-1 text-xs font-semibold text-muted-foreground select-none">
                <ModuleBadgeIcon
                  module={col.module}
                  variant="medallion"
                  surface="none"
                  size="sm"
                />
                <span>{col.heading}</span>
              </div>
              {col.items.map((item) => {
                const Icon = getNavIcon(item.icon);
                const shortcut = QUICK_CREATE_SHORTCUTS[item.id];
                return (
                  <Link
                    key={item.id}
                    href={hrefFor(item.href)}
                    onClick={() => {
                      setOpen(false);
                      onSelect?.();
                    }}
                    className="group flex h-8 shrink-0 items-center justify-between gap-2 rounded-lg px-2 text-sm font-medium text-foreground transition-colors duration-fast hover:bg-muted/60 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-1"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Icon
                        className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
                        aria-hidden={true}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {shortcut && <Kbd className="shrink-0">{shortcut}</Kbd>}
                  </Link>
                );
              })}
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border px-4 py-2 text-xs text-muted-foreground">
          <span>Use keyboard shortcuts for faster entry</span>
          <span className="font-medium text-foreground">Esc to close</span>
        </div>
      </PopoverContent>
    </Popover>
  );
}
