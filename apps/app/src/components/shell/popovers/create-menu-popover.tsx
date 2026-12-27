"use client";

import * as React from "react";
import Link from "next/link";
import { useCompanyHref } from "@/lib/company-urls";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { PlusCircleIcon } from "@coridawn/ui/components/ui/icons";
import {
  getVisibleCreateActions,
  resolveCreateActionIcon,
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
  const hrefFor = useCompanyHref();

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
                    variant="tertiary"
                    size="icon"
                    aria-label="New"
                    data-create-menu-trigger="rail"
                    className="shell-search-pill h-8 w-8 rounded-nav bg-chrome-hover text-shell-text transition-colors duration-fast hover:bg-shell-nav-hover-bg hover:text-chrome-fg"
                  />
                }
              >
                <PlusCircleIcon
                  className="shell-nav-icon size-4.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
              </PopoverTrigger>
            }
          />
          <TooltipPopup side="right" sideOffset={16}>
            Quick Create
          </TooltipPopup>
        </Tooltip>
      ) : (
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="tertiary"
              data-create-menu-trigger="expanded"
              className="shell-search-pill h-8 w-full justify-start gap-2.5 rounded-nav px-2.5 [&>span]:w-full [&>span]:justify-start [&>span]:gap-2.5 text-sm font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg"
            />
          }
        >
          <PlusCircleIcon className="shell-nav-icon size-4.5 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap truncate">Quick Create</span>
        </PopoverTrigger>
      )}

      <PopoverContent
        side="right"
        align="start"
        sideOffset={16}
        collisionPadding={12}
        className="w-60 max-h-96 overflow-y-auto rounded-xl bg-shell-bg p-1.5 text-shell-text shadow-dialog"
      >
        <div className="flex flex-col gap-2">
          {grouped.map(([groupName, items]) => (
            <div key={groupName} className="flex flex-col gap-0.5">
              <div className="px-2.5 pt-1 pb-0.5 text-xs font-medium text-shell-text-muted select-none">
                {groupName}
              </div>
              {items.map((item) => {
                const Icon = getNavIcon(resolveCreateActionIcon(item));
                return (
                  <Link
                    key={item.id}
                    href={hrefFor(item.href)}
                    onClick={() => {
                      setOpen(false);
                      onSelect?.();
                    }}
                    className="flex h-8 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-shell-text transition-colors duration-fast hover:bg-shell-nav-hover-bg hover:text-chrome-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring"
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
