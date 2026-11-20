"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Kbd } from "@indisoftpro/ui/components/ui/kbd";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import { PlusIcon } from "@indisoftpro/ui/components/ui/icons";
import {
  getVisibleCreateActions,
  type CreateActionDef,
  type CreateActionGroup,
} from "@/config/nav-manifest";
import { getNavIcon } from "../nav-icons";

const GROUP_ORDER: readonly CreateActionGroup[] = [
  "Sales",
  "Purchases",
  "Contacts & items",
  "Accounting",
];

export function CreateMenuPopover({
  isRail,
  hideAdvanced,
  onSelect,
}: {
  isRail: boolean;
  hideAdvanced: boolean;
  onSelect?: () => void;
}): React.ReactElement | null {
  const [open, setOpen] = React.useState(false);

  const actions = React.useMemo(
    () => getVisibleCreateActions({ hideAdvanced }),
    [hideAdvanced],
  );

  const grouped = React.useMemo(() => {
    const map = new Map<CreateActionGroup, CreateActionDef[]>();
    for (const grp of GROUP_ORDER) map.set(grp, []);
    for (const act of actions) {
      map.get(act.group)?.push(act);
    }
    return Array.from(map.entries()).filter(([, list]) => list.length > 0);
  }, [actions]);

  if (grouped.length === 0) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {isRail ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="New"
                    data-create-menu-trigger="rail"
                    className="h-7.5 w-8 rounded-nav bg-white/8 text-shell-text transition-colors duration-fast hover:bg-shell-nav-hover-bg hover:text-white"
                  />
                }
              >
                <PlusIcon className="size-4" aria-hidden="true" />
              </PopoverTrigger>
            }
          />
          <TooltipPopup side="right" sideOffset={16}>
            New
          </TooltipPopup>
        </Tooltip>
      ) : (
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              data-create-menu-trigger="expanded"
              className="h-7.5 w-full justify-between rounded-nav bg-white/8 pl-2.5 pr-2 text-sm font-medium text-white transition-colors duration-fast hover:bg-shell-nav-hover-bg"
            />
          }
        >
          <span className="flex items-center gap-2">
            <PlusIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <span>New</span>
          </span>
          <Kbd className="text-shell-text-muted">&gt;</Kbd>
        </PopoverTrigger>
      )}

      <PopoverContent
        side="right"
        align="start"
        sideOffset={14}
        className="w-60 rounded-xl border border-shell-border bg-shell-bg p-1.5 text-shell-text shadow-dialog"
      >
        <div className="flex flex-col gap-2">
          {grouped.map(([groupName, items]) => (
            <div key={groupName} className="flex flex-col gap-0.5">
              <div className="px-2.5 pt-1 pb-0.5 text-xs font-medium text-shell-text-muted select-none">
                {groupName}
              </div>
              {items.map((item) => {
                const Icon = getNavIcon(item.icon);
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => {
                      setOpen(false);
                      onSelect?.();
                    }}
                    className="flex h-8 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-shell-text transition-colors duration-fast hover:bg-shell-nav-hover-bg hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                  >
                    <Icon
                      className="size-4 shrink-0 text-shell-text-muted"
                      aria-hidden={true}
                    />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
