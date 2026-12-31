"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@coridawn/ui/components/ui/menu";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CopyIcon,
  EditIcon,
  ExternalLinkIcon,
  MoreHorizontalIcon,
  StarFilledIcon,
  StarIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import type { NavIconName } from "@/config/nav-manifest";
import { useOptionalFavorites } from "../favorites-context";

export interface SidebarRowMenuProps {
  targetKey: string;
  label: string;
  href: string;
  icon: NavIconName;
  parentLabel?: string;
  isStarredSection?: boolean;
  index?: number;
  total?: number;
  onMove?: (index: number, delta: -1 | 1) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className?: string;
}

export function SidebarRowMenu({
  targetKey,
  label,
  href,
  icon,
  parentLabel,
  isStarredSection = false,
  index = 0,
  total = 1,
  onMove,
  open,
  onOpenChange,
  className,
}: SidebarRowMenuProps): React.ReactElement | null {
  const fav = useOptionalFavorites();
  if (!fav) return null;

  const starred = fav.isStarred(targetKey);

  const handleOpenNewTab = () => {
    onOpenChange(false);
    if (typeof window !== "undefined") {
      window.open(href, "_blank", "noopener,noreferrer");
    }
  };

  const handleCopyLink = async () => {
    onOpenChange(false);
    if (typeof window !== "undefined" && navigator.clipboard) {
      try {
        const url = new URL(href, window.location.origin).toString();
        await navigator.clipboard.writeText(url);
        toastManager.add({
          title: "Link copied to clipboard",
          type: "success",
        });
      } catch {
        // ignore
      }
    }
  };

  return (
    <Menu open={open} onOpenChange={onOpenChange}>
      <Tooltip disabled={open}>
        <MenuTrigger
          render={
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="tertiary"
                  size="icon"
                  aria-label={`More actions for ${label}`}
                  data-row-menu-trigger={targetKey}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  className={cn(
                    "size-5 shrink-0 rounded-md text-shell-text-muted transition-colors duration-fast hover:bg-chrome-hover hover:text-chrome-fg",
                    className,
                  )}
                />
              }
            />
          }
        >
          <MoreHorizontalIcon className="size-3.5" aria-hidden="true" />
        </MenuTrigger>
        <TooltipPopup side="right">More actions</TooltipPopup>
      </Tooltip>

      <MenuPopup side="right" align="start" sideOffset={8} className="w-48">
        {fav.favoritesEnabled && (
          <MenuItem
            onClick={() => {
              onOpenChange(false);
              void fav.toggleStar({
                targetKey,
                label,
                href,
                icon,
                parentLabel,
              });
            }}
          >
            {starred ? (
              <>
                <StarFilledIcon
                  className="size-3.5 text-star-active"
                  aria-hidden="true"
                />
                <span>Remove from Starred</span>
              </>
            ) : (
              <>
                <StarIcon className="size-3.5" aria-hidden="true" />
                <span>Add to Starred</span>
              </>
            )}
          </MenuItem>
        )}

        <MenuItem onClick={handleOpenNewTab}>
          <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
          <span>Open in new tab</span>
        </MenuItem>

        <MenuItem onClick={() => void handleCopyLink()}>
          <CopyIcon className="size-3.5" aria-hidden="true" />
          <span>Copy link</span>
        </MenuItem>

        {isStarredSection && fav.favoritesEnabled && (
          <>
            <MenuSeparator />
            <MenuItem
              onClick={() => {
                onOpenChange(false);
                fav.setStarredManagerOpen(true);
              }}
            >
              <EditIcon className="size-3.5" aria-hidden="true" />
              <span>Rename label…</span>
            </MenuItem>
            {onMove && index > 0 && (
              <MenuItem
                onClick={() => {
                  onOpenChange(false);
                  onMove(index, -1);
                }}
              >
                <ArrowUpIcon className="size-3.5" aria-hidden="true" />
                <span>Move up</span>
              </MenuItem>
            )}
            {onMove && index < total - 1 && (
              <MenuItem
                onClick={() => {
                  onOpenChange(false);
                  onMove(index, 1);
                }}
              >
                <ArrowDownIcon className="size-3.5" aria-hidden="true" />
                <span>Move down</span>
              </MenuItem>
            )}
          </>
        )}
      </MenuPopup>
    </Menu>
  );
}
