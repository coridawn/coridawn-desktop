"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Kbd } from "@indisoftpro/ui/components/ui/kbd";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import { StarFilledIcon, StarIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import type { NavIconName } from "@/config/nav-manifest";
import { useOptionalFavorites } from "./favorites-context";

export interface StarToggleProps {
  /** Optional explicit targetKey ("nav:<id>", "report:<slug>", "view:<id>", "record:<kind>:<id>"). Defaults to current page candidate. */
  targetKey?: string;
  label?: string;
  href?: string;
  icon?: NavIconName;
  parentLabel?: string;
  /** Surface styling: "light" for page headers, "dark" for sidebar rows */
  surface?: "light" | "dark";
  className?: string;
}

export function StarToggle({
  targetKey: explicitTargetKey,
  label: explicitLabel,
  href: explicitHref,
  icon: explicitIcon,
  parentLabel: explicitParentLabel,
  surface = "light",
  className,
}: StarToggleProps): React.ReactElement | null {
  const fav = useOptionalFavorites();
  const [popping, setPopping] = React.useState(false);

  if (!fav || !fav.favoritesEnabled) return null;

  const candidate = explicitTargetKey
    ? {
        targetKey: explicitTargetKey,
        label: explicitLabel || "Page",
        href: explicitHref || "/",
        icon: explicitIcon || ("file-text" as NavIconName),
        parentLabel: explicitParentLabel,
      }
    : fav.currentPageCandidate;

  if (!candidate) return null;

  const starred = fav.isStarred(candidate.targetKey);
  const ariaLabel = starred
    ? `Remove ${candidate.label} from Starred`
    : `Add ${candidate.label} to Starred`;

  const showFirstStarNudge =
    surface === "dark" &&
    fav.allFavorites.length === 0 &&
    !fav.preferences.dismissedFirstStarNudge;

  const handleToggle = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setPopping(true);
    window.setTimeout(() => setPopping(false), 160);
    if (showFirstStarNudge) {
      void fav.updatePreferences({ dismissedFirstStarNudge: true });
    }
    void fav.toggleStar({
      targetKey: candidate.targetKey,
      label: candidate.label,
      href: candidate.href,
      icon: candidate.icon,
      parentLabel: candidate.parentLabel,
    });
  };

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="tertiary"
            size="icon"
            aria-label={ariaLabel}
            aria-pressed={starred}
            data-star-toggle={candidate.targetKey}
            onClick={handleToggle}
            onMouseEnter={() => {
              if (showFirstStarNudge) {
                void fav.updatePreferences({ dismissedFirstStarNudge: true });
              }
            }}
            className={cn(
              "size-6 shrink-0 rounded-md transition-[transform,color,background-color,opacity] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
              popping && "scale-110 motion-reduce:scale-100",
              surface === "dark"
                ? starred
                  ? "text-star-active hover:bg-chrome-hover hover:text-star-active-hover"
                  : "text-shell-text-muted hover:bg-chrome-hover hover:text-chrome-fg"
                : starred
                  ? "text-star-active hover:bg-surface-secondary hover:text-star-active-hover"
                  : "text-muted-foreground hover:bg-surface-secondary hover:text-foreground",
              className,
            )}
          />
        }
      >
        {starred ? (
          <StarFilledIcon className="size-3.5" aria-hidden="true" />
        ) : (
          <StarIcon className="size-3.5" aria-hidden="true" />
        )}
      </TooltipTrigger>
      <TooltipPopup
        side={surface === "dark" ? "right" : "bottom"}
        sideOffset={8}
      >
        {showFirstStarNudge ? (
          <span>Star pages you use every day to pin them at the top</span>
        ) : starred ? (
          <span>
            Starred · Click to remove{" "}
            {surface === "light" && <Kbd className="ml-1">Alt+Shift+S</Kbd>}
          </span>
        ) : (
          <span>
            Add to Starred{" "}
            {surface === "light" && <Kbd className="ml-1">Alt+Shift+S</Kbd>}
          </span>
        )}
      </TooltipPopup>
    </Tooltip>
  );
}
